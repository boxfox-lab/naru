// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {CampaignEscrowV2} from "../contracts/CampaignEscrowV2.sol";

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

/**
 * @notice 에스크로 v2 (적립과 받기 · ESCROW-V2.md) 를 프록시 뒤에 배포하고 스키마 둘을 등록한다.
 *
 *   PRIVATE_KEY=<배포 키> V2_OWNER=<v2 소유자 주소> ATTESTOR=<우리 어테스터 주소> \
 *   forge script script/DeployV2.s.sol:DeployV2 --rpc-url giwa_sepolia --broadcast --verify --verifier blockscout
 *
 * 순서:
 *  1. 구현 · 프록시 (소유자 = 배포자 — 설정을 한 번에 끝내려고)
 *  2. 참여 · 적립 스키마 등록 — **리졸버 = 프록시**, 철회 불가. 리졸버는 영원히 고정된다
 *  3. 처리 종류 표 · 사전승인 스키마(v2 모양 — 캠페인 · 항목에 묶인다) · 믿는 어테스터
 *  4. 소유권을 V2_OWNER 로 넘긴다 (테스트넷: 새로 만든 키 · 메인넷: 멀티시그 + 타임락)
 *
 * ⚠️ v1 `setPaused(true)` 는 여기서 하지 않는다. 웹 · 도구가 v2 로 옮긴 뒤에 한다 — 먼저 하면 광고주 화면의 예치가 막힌다.
 */
contract DeployV2 is Script {
    address constant EAS = 0x4200000000000000000000000000000000000021;
    ISchemaRegistry constant REGISTRY = ISchemaRegistry(0x4200000000000000000000000000000000000020);

    string constant JOIN_DEF =
        "uint256 campaignId,uint32 score,bytes32 category,uint32 categoryCount,uint64 followers,bytes32 platform";
    string constant PREAPPROVAL_DEF = "uint256 campaignId,uint256 termId,bytes32 briefHash,bytes32 draftHash";
    string constant PERF_DEF =
        "uint256 campaignId,uint256 termId,uint256 units,bytes32 workId,bytes32 snapshotHash,bytes32 conditionHash,uint256 observedValue,uint8 sourceKind,uint64 observedAt";

    function run() external returns (address proxy) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address owner = vm.envAddress("V2_OWNER");
        address attestor = vm.envAddress("ATTESTOR");

        vm.startBroadcast(pk);
        CampaignEscrowV2 impl = new CampaignEscrowV2();
        proxy = address(new ERC1967Proxy(address(impl), abi.encodeCall(CampaignEscrowV2.initialize, (EAS, deployer))));
        CampaignEscrowV2 escrow = CampaignEscrowV2(proxy);

        bytes32 joinSchema = REGISTRY.register(JOIN_DEF, proxy, false);
        bytes32 perfSchema = REGISTRY.register(PERF_DEF, proxy, false);
        escrow.setSchemaKind(joinSchema, CampaignEscrowV2.SchemaKind.Join);
        escrow.setSchemaKind(perfSchema, CampaignEscrowV2.SchemaKind.Perf);
        /* 사전승인은 리졸버 없이, 철회 가능하게 — 광고주가 승인을 거둘 수 있어야 한다 */
        /* 리졸버가 없으면 uid 가 정의만으로 정해진다 — 누가 먼저 등록했으면 그걸 쓴다 (등록은 되돌려진다) */
        bytes32 preApproval = keccak256(abi.encodePacked(PREAPPROVAL_DEF, address(0), true));
        if (REGISTRY.getSchema(preApproval).uid != preApproval) REGISTRY.register(PREAPPROVAL_DEF, address(0), true);
        escrow.setPreApprovalSchema(preApproval);
        escrow.setTrustedAttestor(attestor, true);
        if (owner != deployer) escrow.transferOwnership(owner);
        vm.stopBroadcast();

        console.log("CampaignEscrowV2 proxy :", proxy);
        console.log("implementation         :", address(impl));
        console.log("owner                  :", owner);
        console.log("JOIN_V2_SCHEMA_UID     :", vm.toString(joinSchema));
        console.log("PERF_V2_SCHEMA_UID     :", vm.toString(perfSchema));
        console.log("PREAPPROVAL_V2_UID     :", vm.toString(preApproval));
        console.log("trusted attestor       :", attestor);
        console.log("first campaign id      :", escrow.nextCampaignId());
        console.log("start block            :", block.number);
    }
}
