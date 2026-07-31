// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {CampaignEscrow, Attestation, IEAS, IDojangScroll} from "../contracts/CampaignEscrow.sol";
import {MockERC20} from "./mocks/Mocks.sol";

/**
 * @notice GIWA Sepolia 실체인 연동 검증 (fork test)
 * @dev 실행: forge test --match-contract GiwaIntegration --fork-url https://sepolia-rpc.giwa.io
 *
 * 목적: 목업이 아니라 **실제 배포된 EAS·DojangScroll**에 대해
 *       인터페이스·주소·구조체 필드 순서가 맞는지 확인한다.
 */
contract GiwaIntegrationTest is Test {
    // GIWA Sepolia (chainId 91342)
    address constant EAS = 0x4200000000000000000000000000000000000021;
    address constant SCHEMA_REGISTRY = 0x4200000000000000000000000000000000000020;
    address constant DOJANG_SCROLL = 0xd5077b67dcb56caC8b270C7788FC3E6ee03F17B9;
    bytes32 constant UPBIT_ATTESTER_ID = 0xd99b42e778498aa3c9c1f6a012359130252780511687a35982e8e52735453034;

    CampaignEscrow escrow;
    MockERC20 token;

    address owner = address(0xA11CE);
    address brand = address(0xB0B);

    modifier onlyGiwa() {
        if (block.chainid != 91342) return; // fork 아닐 때는 스킵
        _;
    }

    function setUp() public {
        if (block.chainid != 91342) return;
        CampaignEscrow impl = new CampaignEscrow();
        escrow = CampaignEscrow(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeCall(CampaignEscrow.initialize, (EAS, DOJANG_SCROLL, UPBIT_ATTESTER_ID, owner))
                )
            )
        );
        token = new MockERC20();
        token.mint(brand, 1_000_000 ether);
        vm.prank(brand);
        token.approve(address(escrow), type(uint256).max);
    }

    /// @notice attesterId가 문서의 keccak256("dojang.dojangattesterids.upbitkorea")와 일치하는지
    function test_AttesterIdMatchesDocs() public pure {
        assertEq(keccak256("dojang.dojangattesterids.upbitkorea"), UPBIT_ATTESTER_ID);
    }

    /// @notice 세 컨트랙트가 실제로 배포되어 있는지
    function test_ContractsDeployed() public view onlyGiwa {
        assertGt(EAS.code.length, 0, "EAS not deployed");
        assertGt(SCHEMA_REGISTRY.code.length, 0, "SchemaRegistry not deployed");
        assertGt(DOJANG_SCROLL.code.length, 0, "DojangScroll not deployed");
    }

    /// @notice EAS가 SchemaRegistry와 올바르게 연결되어 있는지
    function test_EASWiring() public view onlyGiwa {
        (bool ok, bytes memory ret) = EAS.staticcall(abi.encodeWithSignature("getSchemaRegistry()"));
        assertTrue(ok, "getSchemaRegistry failed");
        assertEq(abi.decode(ret, (address)), SCHEMA_REGISTRY);
    }

    /// @notice ⭐ Attestation 구조체 필드 순서가 실제 EAS와 일치하는지
    ///         (순서가 틀리면 디코딩이 조용히 깨져 잘못된 지급이 발생한다)
    function test_AttestationStructLayout() public view onlyGiwa {
        Attestation memory a = IEAS(EAS).getAttestation(bytes32(0));
        assertEq(a.uid, bytes32(0));
        assertEq(a.schema, bytes32(0));
        assertEq(a.time, 0);
        assertEq(a.recipient, address(0));
        assertEq(a.attester, address(0));
        assertEq(a.revocable, false);
        assertEq(a.data.length, 0);
    }

    /// @notice DojangScroll.isVerified 인터페이스가 맞는지 (미검증 주소 → false, revert 아님)
    function test_DojangIsVerified() public view onlyGiwa {
        bool v = IDojangScroll(DOJANG_SCROLL).isVerified(address(0xdEaD), UPBIT_ATTESTER_ID);
        assertFalse(v, "unverified address should be false");
    }

    /// @notice requireVerifiedBrand가 실제 Dojang을 통해 동작하는지
    function test_BrandGatingAgainstRealDojang() public onlyGiwa {
        vm.prank(owner);
        escrow.setRequireVerifiedBrand(true);

        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = CampaignEscrow.Term({
            schema: keccak256("POST"),
            briefHash: bytes32(0),
            unitPrice: 1 ether,
            maxUnitsPerInfluencer: 1,
            requirePreApproval: false,
            budget: 10 ether,
            spent: 0,
            verifier: address(0),
            retentionPeriod: 0
        });
        address[] memory none = new address[](0);

        // 실제 Dojang에서 미검증 주소이므로 차단되어야 한다
        vm.prank(brand);
        vm.expectRevert(CampaignEscrow.BrandNotVerified.selector);
        escrow.createCampaign(
            address(token),
            address(this),
            keccak256("rules"),
            uint64(block.timestamp) + 30 days,
            14 days,
            3 days,
            CampaignEscrow.Access.Open,
            CampaignEscrow.Eligibility(0, 0, 0, 0, bytes32(0), bytes32(0)),
            ts,
            none
        );
    }

    /// @notice 게이팅을 끄면 실제 체인에서도 캠페인 생성이 정상 동작하는지
    function test_CreateCampaignOnGiwa() public onlyGiwa {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = CampaignEscrow.Term({
            schema: keccak256("POST"),
            briefHash: bytes32(0),
            unitPrice: 1 ether,
            maxUnitsPerInfluencer: 1,
            requirePreApproval: false,
            budget: 10 ether,
            spent: 0,
            verifier: address(0),
            retentionPeriod: 0
        });
        address[] memory none = new address[](0);

        vm.prank(brand);
        uint256 id = escrow.createCampaign(
            address(token),
            address(this),
            keccak256("rules"),
            uint64(block.timestamp) + 30 days,
            14 days,
            3 days,
            CampaignEscrow.Access.Open,
            CampaignEscrow.Eligibility(0, 0, 0, 0, bytes32(0), bytes32(0)),
            ts,
            none
        );

        assertEq(id, 0);
        assertEq(token.balanceOf(address(escrow)), 10 ether);
    }
}
