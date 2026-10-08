// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {CampaignEscrowV2} from "../contracts/CampaignEscrowV2.sol";
import {MockERC20} from "./mocks/Mocks.sol";

struct AttestationRequestData {
    address recipient;
    uint64 expirationTime;
    bool revocable;
    bytes32 refUID;
    bytes data;
    uint256 value;
}

struct AttestationRequest {
    bytes32 schema;
    AttestationRequestData data;
}

struct RevocationRequestData {
    bytes32 uid;
    uint256 value;
}

struct RevocationRequest {
    bytes32 schema;
    RevocationRequestData data;
}

interface IRealEAS {
    function attest(AttestationRequest calldata request) external payable returns (bytes32);
    function multiAttest(MultiAttestationRequest[] calldata requests) external payable returns (bytes32[] memory);
    function revoke(RevocationRequest calldata request) external payable;
    function version() external view returns (string memory);
}

struct MultiAttestationRequest {
    bytes32 schema;
    AttestationRequestData[] data;
}

interface ISchemaRegistry {
    function register(string calldata schema, address resolver, bool revocable) external returns (bytes32);
}

/**
 * @notice GIWA 의 실제 EAS 프리디플로이로 리졸버 동작을 확인한다 (ESCROW-V2.md E1r).
 * @dev 실행: forge test --match-contract GiwaEscrowV2 --fork-url https://sepolia-rpc.giwa.io
 *      목업(ResolverEAS)이 흉내 낸 가정 — 리졸버 호출 · 되돌림 전파 · 철회 불가 · 발급자 — 이 실제와 같은지 본다.
 */
contract GiwaEscrowV2Test is Test {
    IRealEAS constant EAS = IRealEAS(0x4200000000000000000000000000000000000021);
    ISchemaRegistry constant REGISTRY = ISchemaRegistry(0x4200000000000000000000000000000000000020);

    CampaignEscrowV2 escrow;
    MockERC20 token;
    bytes32 joinSchema;
    bytes32 perfSchema;
    uint256 cid;
    address owner = address(0xA11CE);
    address brand = address(0xB0B);
    address attestor = address(0xA77);
    address alice = address(0xA1);

    modifier onlyGiwa() {
        if (block.chainid != 91342) return;
        _;
    }

    function setUp() public {
        if (block.chainid != 91342) return;
        CampaignEscrowV2 impl = new CampaignEscrowV2();
        escrow = CampaignEscrowV2(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(CampaignEscrowV2.initialize, (address(EAS), owner))))
        );
        /* 정의에 프록시 주소를 넣어 테스트마다 새 스키마가 되게 한다 (같은 정의 · 리졸버면 이미 등록됨) */
        joinSchema = REGISTRY.register(
            "uint256 campaignId,uint32 score,bytes32 category,uint32 categoryCount,uint64 followers,bytes32 platform",
            address(escrow),
            false
        );
        perfSchema = REGISTRY.register(
            "uint256 campaignId,uint256 termId,uint256 units,bytes32 workId,bytes32 snapshotHash,bytes32 conditionHash,uint256 observedValue,uint8 sourceKind,uint64 observedAt",
            address(escrow),
            false
        );
        vm.startPrank(owner);
        escrow.setSchemaKind(joinSchema, CampaignEscrowV2.SchemaKind.Join);
        escrow.setSchemaKind(perfSchema, CampaignEscrowV2.SchemaKind.Perf);
        escrow.setTrustedAttestor(attestor, true);
        vm.stopPrank();

        token = new MockERC20();
        token.mint(brand, 1_000_000);
        vm.startPrank(brand);
        token.approve(address(escrow), type(uint256).max);
        CampaignEscrowV2.Term[] memory t = new CampaignEscrowV2.Term[](1);
        t[0] = CampaignEscrowV2.Term(0, 500, 0, false, 10_000, 0, 0);
        cid = escrow.createCampaign(
            address(token),
            attestor,
            0,
            uint64(block.timestamp + 28 days),
            14 days,
            3 days,
            CampaignEscrowV2.Access.Reputation,
            CampaignEscrowV2.Eligibility(0, 0, 10, 0, 0),
            t,
            new address[](0)
        );
        vm.stopPrank();
    }

    function _req(bytes32 schema, address to, bool revocable, bytes memory data)
        internal
        pure
        returns (AttestationRequest memory)
    {
        return AttestationRequest(schema, AttestationRequestData(to, 0, revocable, 0, data, 0));
    }

    function _join() internal {
        vm.prank(attestor);
        EAS.attest(_req(joinSchema, alice, false, abi.encode(cid, uint32(0), bytes32(0), uint32(0), uint64(50), bytes32(0))));
    }

    function _perf(bytes32 work) internal view returns (bytes memory) {
        return abi.encode(cid, uint256(0), uint256(1), work, bytes32(0), bytes32(0), uint256(0), uint8(1), uint64(0));
    }

    function test_RealEasVersion() public onlyGiwa {
        emit log_string(EAS.version());
    }

    function test_RealEasCallsResolverAndAccrues() public onlyGiwa {
        _join();
        assertTrue(escrow.joined(cid, alice));
        vm.prank(attestor);
        EAS.attest(_req(perfSchema, alice, false, _perf("w1")));
        assertEq(escrow.claimable(alice, address(token)), 500);
        vm.prank(alice);
        escrow.claim(address(token), alice);
        assertEq(token.balanceOf(alice), 500);
    }

    function test_RealEasPropagatesResolverRevert() public onlyGiwa {
        _join();
        vm.prank(attestor);
        EAS.attest(_req(perfSchema, alice, false, _perf("w1")));
        vm.prank(attestor);
        vm.expectRevert(); // 같은 일 → 리졸버 되돌림 → 발급도 되돌려진다
        EAS.attest(_req(perfSchema, alice, false, _perf("w1")));
        assertEq(escrow.claimable(alice, address(token)), 500);
    }

    function test_RealEasRejectsForeignAttester() public onlyGiwa {
        _join();
        vm.prank(address(0xBAD));
        vm.expectRevert();
        EAS.attest(_req(perfSchema, alice, false, _perf("w2")));
        assertEq(escrow.claimable(alice, address(token)), 0);
    }

    function test_RealEasRefusesRevocableOnIrrevocableSchema() public onlyGiwa {
        _join();
        vm.prank(attestor);
        vm.expectRevert();
        EAS.attest(_req(perfSchema, alice, true, _perf("w3")));
    }

    function test_RealEasRefusesRevoke() public onlyGiwa {
        _join();
        vm.prank(attestor);
        bytes32 uid = EAS.attest(_req(perfSchema, alice, false, _perf("w4")));
        vm.prank(attestor);
        vm.expectRevert();
        EAS.revoke(RevocationRequest(perfSchema, RevocationRequestData(uid, 0)));
    }

    function test_RealEasMultiAttestGoesThroughResolver() public onlyGiwa {
        _join();
        AttestationRequestData[] memory d = new AttestationRequestData[](2);
        d[0] = AttestationRequestData(alice, 0, false, 0, _perf("m1"), 0);
        d[1] = AttestationRequestData(alice, 0, false, 0, _perf("m2"), 0);
        MultiAttestationRequest[] memory reqs = new MultiAttestationRequest[](1);
        reqs[0] = MultiAttestationRequest(perfSchema, d);
        vm.prank(attestor);
        EAS.multiAttest(reqs);
        assertEq(escrow.claimable(alice, address(token)), 1_000);
    }
}
