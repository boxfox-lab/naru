// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {CampaignEscrow, Attestation, IEAS} from "../contracts/CampaignEscrow.sol";
import {MockERC20} from "./mocks/Mocks.sol";

/// @notice EAS SchemaRegistry 최소 인터페이스
struct SchemaRecord {
    bytes32 uid;
    address resolver;
    bool revocable;
    string schema;
}

interface ISchemaRegistry {
    function register(string calldata schema, address resolver, bool revocable) external returns (bytes32);
    function getSchema(bytes32 uid) external view returns (SchemaRecord memory);
}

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

interface IEASWrite {
    function attest(AttestationRequest calldata request) external payable returns (bytes32);
    function version() external view returns (string memory);
}

/**
 * @notice ⭐ "EAS를 우리가 정말 범용으로 쓸 수 있는가"를 실체인에서 증명한다.
 *
 * 실행: forge test --match-contract GiwaEasPermissionless \
 *         --fork-url https://sepolia-rpc.giwa.io -vv
 *
 * 검증 대상 — 전부 가정이 아니라 실측이어야 한다:
 *   1. 아무 주소나 스키마를 등록할 수 있는가 (permissionless)
 *   2. 아무 주소나 어테스테이션을 발급할 수 있는가
 *   3. 발급된 어테스테이션이 우리 Attestation 구조체로 정확히 디코딩되는가
 *   4. 그 어테스테이션으로 CampaignEscrow.pay()가 실제로 지급하는가
 *
 * 4번이 통과하면 "Naru는 GIWA의 허가 없이, EAS 표준만으로 동작한다"가 증명된다.
 */
contract GiwaEasPermissionlessTest is Test {
    address constant EAS = 0x4200000000000000000000000000000000000021;
    address constant SCHEMA_REGISTRY = 0x4200000000000000000000000000000000000020;
    bytes32 constant DOJANG_ATTESTER_ID = 0xd99b42e778498aa3c9c1f6a012359130252780511687a35982e8e52735453034;

    /// @dev PROTOCOL §3.1 공통 프리픽스 + RULES.md §8 필드
    string constant SOCIAL_SCHEMA_DEF = "uint256 campaignId,uint256 termId,uint256 units,bytes32 snapshotHash,"
        "bytes32 conditionHash,uint256 observedValue,uint8 sourceKind,bytes32 postIdHash,uint64 observedAt";

    CampaignEscrow escrow;
    MockERC20 token;

    // GIWA와 아무 관계 없는 임의 주소들 — 허가받지 않았음을 강조
    address randomDev = address(0xDEADBEEF01);
    address brand = address(0xB0B);
    address kol = address(0xA1);
    address owner = address(0xA11CE);

    modifier onlyGiwa() {
        if (block.chainid != 91342) return;
        _;
    }

    function setUp() public {
        if (block.chainid != 91342) return;

        CampaignEscrow impl = new CampaignEscrow();
        escrow = CampaignEscrow(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeCall(
                        CampaignEscrow.initialize,
                        (EAS, address(0xd5077b67dcb56caC8b270C7788FC3E6ee03F17B9), DOJANG_ATTESTER_ID, owner)
                    )
                )
            )
        );

        token = new MockERC20();
        token.mint(brand, 100_000_000 ether);
        vm.prank(brand);
        token.approve(address(escrow), type(uint256).max);
    }

    /*//////////////////////////////////////////////////////////////
                          1. 스키마 등록이 열려 있는가
    //////////////////////////////////////////////////////////////*/

    /// @notice 아무 주소나 스키마를 등록할 수 있어야 한다 — 허가·화이트리스트가 없어야 한다
    function test_SchemaRegistrationIsPermissionless() public onlyGiwa {
        vm.prank(randomDev); // GIWA와 아무 관계 없는 주소
        bytes32 uid = ISchemaRegistry(SCHEMA_REGISTRY).register(SOCIAL_SCHEMA_DEF, address(0), true);

        assertTrue(uid != bytes32(0), "schema registration returned zero uid");

        SchemaRecord memory rec = ISchemaRegistry(SCHEMA_REGISTRY).getSchema(uid);
        assertEq(rec.uid, uid, "schema not persisted");
        assertEq(rec.schema, SOCIAL_SCHEMA_DEF, "schema definition mismatch");
        assertEq(rec.resolver, address(0), "resolver should be none");
        assertTrue(rec.revocable, "should be revocable");
    }

    /// @notice 같은 스키마를 두 번 등록하면 실패한다 (UID = 정의의 해시라 결정적)
    function test_SchemaUidIsDeterministic() public onlyGiwa {
        vm.prank(randomDev);
        bytes32 uid = ISchemaRegistry(SCHEMA_REGISTRY).register(SOCIAL_SCHEMA_DEF, address(0), true);

        // 다른 주소가 같은 정의를 등록하려 하면 이미 존재하므로 revert
        vm.prank(address(0xCAFE));
        vm.expectRevert();
        ISchemaRegistry(SCHEMA_REGISTRY).register(SOCIAL_SCHEMA_DEF, address(0), true);

        // UID는 등록자와 무관하게 정의로 결정된다 → 스키마는 소유물이 아니라 공용 타입이다
        assertEq(ISchemaRegistry(SCHEMA_REGISTRY).getSchema(uid).schema, SOCIAL_SCHEMA_DEF);

        // 배포 스크립트가 재배포 시 UID를 오프라인으로 재계산한다. 그 공식이 맞는지 확인한다
        assertEq(uid, keccak256(abi.encodePacked(SOCIAL_SCHEMA_DEF, address(0), true)), "UID formula");
    }

    /*//////////////////////////////////////////////////////////////
                          2·3. 발급과 디코딩
    //////////////////////////////////////////////////////////////*/

    /// @notice 아무 주소나 어테스테이션을 발급할 수 있고, 우리 구조체로 정확히 읽힌다
    function test_AttestIsPermissionlessAndDecodes() public onlyGiwa {
        vm.prank(randomDev);
        bytes32 schemaUid = ISchemaRegistry(SCHEMA_REGISTRY).register(SOCIAL_SCHEMA_DEF, address(0), true);

        bytes memory data = abi.encode(
            uint256(7), // campaignId
            uint256(1), // termId
            uint256(1), // units
            keccak256("raw"), // snapshotHash
            keccak256("cond:repost.gte.100"),
            uint256(137), // observedValue
            uint8(1), // sourceKind = syndication
            keccak256("postId"),
            uint64(block.timestamp)
        );

        vm.prank(randomDev); // 우리가 곧 attestor다. 누구의 승인도 없다
        bytes32 uid = IEASWrite(EAS)
            .attest(
                AttestationRequest({
                schema: schemaUid,
                data: AttestationRequestData({
                recipient: kol, expirationTime: 0, revocable: true, refUID: bytes32(0), data: data, value: 0
            })
            })
            );
        assertTrue(uid != bytes32(0), "attest failed");

        // 우리 컨트랙트가 쓰는 Attestation 구조체로 읽힌다
        Attestation memory a = IEAS(EAS).getAttestation(uid);
        assertEq(a.uid, uid);
        assertEq(a.schema, schemaUid, "schema field");
        assertEq(a.attester, randomDev, "attester field");
        assertEq(a.recipient, kol, "recipient field");
        assertEq(a.revocationTime, 0);
        assertEq(a.data.length, data.length, "data roundtrip");

        // 컨트랙트가 assembly로 읽는 앞 3워드가 맞는지
        bytes memory d = a.data;
        uint256 cid;
        uint256 tid;
        uint256 units;
        assembly {
            cid := mload(add(d, 0x20))
            tid := mload(add(d, 0x40))
            units := mload(add(d, 0x60))
        }
        assertEq(cid, 7, "prefix word 0");
        assertEq(tid, 1, "prefix word 1");
        assertEq(units, 1, "prefix word 2");
    }

    /*//////////////////////////////////////////////////////////////
                    4. 실제 EAS 어테스테이션으로 지급까지
    //////////////////////////////////////////////////////////////*/

    /**
     * @notice ⭐ 목업이 아닌 **GIWA 실체인 EAS**로 전체 흐름을 돈다.
     *         스키마 등록 → 캠페인 생성·예치 → attest → pay → KOL 지갑 입금.
     */
    function test_EndToEnd_RealEas_ConditionalPayout() public onlyGiwa {
        // 1) 임의 주소가 스키마를 등록한다
        vm.prank(randomDev);
        bytes32 schemaUid = ISchemaRegistry(SCHEMA_REGISTRY).register(SOCIAL_SCHEMA_DEF, address(0), true);

        // 2) 브랜드가 "리포스트 100개 달성 시 30만" 조건형 캠페인을 만든다
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = CampaignEscrow.Term({
            schema: schemaUid,
            briefHash: keccak256("cond:repost.gte.100"),
            unitPrice: 300_000 ether,
            maxUnitsPerInfluencer: 1,
            requirePreApproval: false,
            budget: 3_000_000 ether,
            spent: 0,
            verifier: address(0),
            retentionPeriod: 0
        });
        address[] memory none = new address[](0);

        vm.prank(brand);
        uint256 id = escrow.createCampaign(
            address(token),
            randomDev, // attestor = 우리 백엔드 키
            keccak256("rules.json@v1"),
            uint64(block.timestamp) + 30 days,
            14 days,
            3 days,
            CampaignEscrow.Access.Open,
            CampaignEscrow.Eligibility(0, 0, 0, 0, bytes32(0), bytes32(0)),
            ts,
            none
        );
        assertEq(token.balanceOf(address(escrow)), 3_000_000 ether, "escrow funded");

        // 3) 어테스터가 리포스트 137개를 관측하고 조건 충족을 발급한다
        vm.prank(randomDev);
        bytes32 uid = IEASWrite(EAS)
            .attest(
                AttestationRequest({
                schema: schemaUid,
                data: AttestationRequestData({
                recipient: kol,
                expirationTime: 0,
                revocable: true,
                refUID: bytes32(0),
                data: abi.encode(
                    id,
                    uint256(0),
                    uint256(1),
                    keccak256("raw"),
                    keccak256("cond:repost.gte.100"),
                    uint256(137),
                    uint8(1),
                    keccak256("postId"),
                    uint64(block.timestamp)
                ),
                value: 0
            })
            })
            );

        // 4) 누구나 pay()를 호출할 수 있다 (permissionless) — KOL은 트랜잭션을 보내지 않는다
        vm.prank(address(0xBEEF));
        escrow.pay(id, 0, uid);

        assertEq(token.balanceOf(kol), 300_000 ether, "KOL paid from real EAS attestation");
        assertTrue(escrow.usedAttestation(uid), "replay guard set");
    }

    /// @notice 신뢰 경계 확인 — 캠페인이 지정하지 않은 어테스터의 발급은 거부된다
    function test_UntrustedAttesterRejected_RealEas() public onlyGiwa {
        vm.prank(randomDev);
        bytes32 schemaUid = ISchemaRegistry(SCHEMA_REGISTRY).register(SOCIAL_SCHEMA_DEF, address(0), true);

        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = CampaignEscrow.Term({
            schema: schemaUid,
            briefHash: bytes32(0),
            unitPrice: 300_000 ether,
            maxUnitsPerInfluencer: 1,
            requirePreApproval: false,
            budget: 3_000_000 ether,
            spent: 0,
            verifier: address(0),
            retentionPeriod: 0
        });
        address[] memory none = new address[](0);

        vm.prank(brand);
        uint256 id = escrow.createCampaign(
            address(token),
            randomDev, // 이 캠페인이 신뢰하는 어테스터
            keccak256("rules"),
            uint64(block.timestamp) + 30 days,
            14 days,
            3 days,
            CampaignEscrow.Access.Open,
            CampaignEscrow.Eligibility(0, 0, 0, 0, bytes32(0), bytes32(0)),
            ts,
            none
        );

        // EAS는 permissionless라 공격자도 "발급"은 할 수 있다 — 이게 핵심이다
        address attacker = address(0xBAD);
        vm.prank(attacker);
        bytes32 forged = IEASWrite(EAS)
            .attest(
                AttestationRequest({
                schema: schemaUid,
                data: AttestationRequestData({
                recipient: attacker,
                expirationTime: 0,
                revocable: true,
                refUID: bytes32(0),
                data: abi.encode(
                    id, uint256(0), uint256(1), bytes32(0), bytes32(0), uint256(999), uint8(1), bytes32(0), uint64(0)
                ),
                value: 0
            })
            })
            );
        assertTrue(forged != bytes32(0), "EAS lets anyone attest - by design");

        // 그러나 캠페인이 지정한 어테스터가 아니므로 지급되지 않는다
        vm.expectRevert(CampaignEscrow.UntrustedAttester.selector);
        escrow.pay(id, 0, forged);
        assertEq(token.balanceOf(attacker), 0, "forged attestation pays nothing");
    }
}
