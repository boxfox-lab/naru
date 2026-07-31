// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {CampaignEscrow} from "../contracts/CampaignEscrow.sol";
import {MockKRW} from "../contracts/MockKRW.sol";

interface ISchemaRegistry {
    function register(string calldata schema, address resolver, bool revocable) external returns (bytes32);

    struct SchemaRecord {
        bytes32 uid;
        address resolver;
        bool revocable;
        string schema;
    }

    function getSchema(bytes32 uid) external view returns (SchemaRecord memory);
}

/**
 * @notice 시연용 일괄 배포 — Mock KRW + 에스크로 프록시 + EAS 스키마 등록.
 *
 * 실행:
 *   PRIVATE_KEY=0x… forge script script/DeployDemo.s.sol:DeployDemo \
 *     --rpc-url giwa_sepolia --broadcast --verify --verifier blockscout
 *
 * 출력된 주소를 그대로:
 *   web/.env.local   → NEXT_PUBLIC_ESCROW_ADDRESS / NEXT_PUBLIC_TOKEN_ADDRESS
 *   attestor/.env    → ESCROW_ADDRESS / SOCIAL_SCHEMA_UID
 *
 * ⚠️ MockKRW는 누구나 mint할 수 있다. 테스트넷 전용이다.
 */
contract DeployDemo is Script {
    // GIWA Sepolia (chainId 91342)
    address constant EAS = 0x4200000000000000000000000000000000000021;
    address constant SCHEMA_REGISTRY = 0x4200000000000000000000000000000000000020;
    address constant DOJANG_SCROLL = 0xd5077b67dcb56caC8b270C7788FC3E6ee03F17B9;
    bytes32 constant UPBIT_ATTESTER_ID = 0xd99b42e778498aa3c9c1f6a012359130252780511687a35982e8e52735453034;

    /// @dev PROTOCOL §3.1 공통 프리픽스(앞 3워드) + RULES.md §8 감사 필드.
    ///      이 문자열이 바뀌면 스키마 UID가 바뀐다 — attestor와 반드시 동일해야 한다.
    string constant SOCIAL_SCHEMA_DEF = "uint256 campaignId,uint256 termId,uint256 units,bytes32 snapshotHash,"
        "bytes32 conditionHash,uint256 observedValue,uint8 sourceKind,bytes32 postIdHash,uint64 observedAt";

    /// @dev PROTOCOL §5.4. briefHash가 **첫 워드**여야 `_verifyPreApproval`이 통과한다.
    string constant PREAPPROVAL_SCHEMA_DEF =
        "bytes32 briefHash,bytes32 draftHash,address influencer,uint64 approvedAt,uint32 checksPassed,bytes32 briefUri";

    /// @dev UID는 결정적이다. 이미 있으면 그대로 쓰고, 없을 때만 등록한다
    function _ensureSchema(string memory def, string memory label) private returns (bytes32 uid) {
        uid = keccak256(abi.encodePacked(def, address(0), true));
        if (ISchemaRegistry(SCHEMA_REGISTRY).getSchema(uid).uid == uid) {
            console.log(string.concat(label, ": already registered (reusing)"));
            return uid;
        }
        uid = ISchemaRegistry(SCHEMA_REGISTRY).register(def, address(0), true);
        console.log(string.concat(label, ": registered"));
    }

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address owner = vm.envOr("ESCROW_OWNER", deployer);

        vm.startBroadcast(pk);

        MockKRW token = new MockKRW();

        CampaignEscrow impl = new CampaignEscrow();
        address proxy = address(
            new ERC1967Proxy(
                address(impl), abi.encodeCall(CampaignEscrow.initialize, (EAS, DOJANG_SCROLL, UPBIT_ATTESTER_ID, owner))
            )
        );

        // 스키마 등록은 permissionless다 (GIWA-INFRA.md §7.1에서 실측 검증).
        //
        // try/catch로 처리하면 안 된다. 실패한 register도 broadcast 대상으로 기록돼
        // forge 시뮬레이션이 AlreadyExists()에서 통째로 중단된다. 등록 여부를 먼저
        // 조회하고 없을 때만 부른다 — 재배포가 몇 번이든 안전하다.
        bytes32 schemaUid = _ensureSchema(SOCIAL_SCHEMA_DEF, "NaruSocialProof schema  ");
        bytes32 preApprovalUid = _ensureSchema(PREAPPROVAL_SCHEMA_DEF, "ContentPreApproval      ");

        // 사전승인 검증에 쓸 스키마를 컨트랙트에 알린다.
        // owner만 호출 가능하므로 배포자가 owner일 때만 자동 설정된다.
        if (owner == deployer) {
            CampaignEscrow(proxy).setPreApprovalSchema(preApprovalUid);
        } else {
            console.log("NOTE: owner must call setPreApprovalSchema(bytes32) manually");
        }

        // 데모 편의: 배포자에게 넉넉히 발행해 캠페인 예치에 바로 쓴다
        token.mint(deployer, 1_000_000_000 ether);

        vm.stopBroadcast();

        console.log("");
        console.log("=== .env ===");
        console.log("NEXT_PUBLIC_TOKEN_ADDRESS =", address(token));
        console.log("NEXT_PUBLIC_ESCROW_ADDRESS=", proxy);
        console.log("SOCIAL_SCHEMA_UID         =", vm.toString(schemaUid));
        console.log("PREAPPROVAL_SCHEMA_UID    =", vm.toString(preApprovalUid));
        console.log("");
        console.log("implementation            :", address(impl));
        console.log("owner                     :", owner);
        if (owner == deployer) {
            console.log("WARNING: owner is an EOA. Use a multisig or timelock before mainnet.");
        }
    }
}
