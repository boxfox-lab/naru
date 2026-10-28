import {parseAbi, parseAbiItem} from "viem";

/**
 * 색인에 필요한 만큼만. `web/lib/chain/onchain.ts` 의 ABI 에서 **이벤트만** 떼 왔다 —
 * 색인기는 아무 트랜잭션도 보내지 않으므로 쓰기 함수는 들고 있지 않는다.
 */
export const ESCROW_EVENTS_ABI = parseAbi([
  "event CampaignCreated(uint256 indexed campaignId, address indexed brand, address token, uint256 funded, bytes32 rulesHash)",
  "event Joined(uint256 indexed campaignId, address indexed influencer)",
  "event Paid(uint256 indexed campaignId, uint256 indexed termId, address indexed influencer, uint256 amount)",
]);

/**
 * 에스크로 v2 (`contracts/CampaignEscrowV2.sol`). 색인하는 셋만 든다 — `parseEventLogs`
 * 는 ABI 에 없는 이벤트를 조용히 건너뛰므로 나머지(`CampaignCreated` · `Allowlisted` ·
 * 동결 · 환불 …)가 같은 응답에 섞여 와도 된다.
 *
 * ⚠️ v1 `Joined` 와 시그니처가 같다. 그래서 같은 `membership` 표에 넣을 수 있다.
 */
export const ESCROW_V2_EVENTS_ABI = parseAbi([
  "event Joined(uint256 indexed campaignId, address indexed influencer)",
  "event Accrued(uint256 indexed campaignId, uint256 indexed termId, address indexed influencer, uint256 amount, bytes32 uid)",
  "event Claimed(address indexed who, address indexed token, address to, uint256 amount)",
  /* 2.1.0 (2026-10-28) — 마감 늘리기. 원래 마감(첫 `from`)으로 개설 시점을 되찾는다 (`DeadlineExtension`) */
  "event DeadlineExtended(uint256 indexed campaignId, uint64 from, uint64 to)",
]);

export const EAS_ABI = parseAbi([
  "struct Attestation { bytes32 uid; bytes32 schema; uint64 time; uint64 expirationTime; uint64 revocationTime; bytes32 refUID; address recipient; address attester; bool revocable; bytes data; }",
  "function getAttestation(bytes32 uid) view returns (Attestation)",
]);

/*
 * ⚠️ `getLogs` 에 넘기려면 이벤트 하나만 떼어 놓아야 한다. `parseAbi` 는 struct 줄을
 * 삼켜서 색인이 밀린다 (web 에서 겪은 것).
 *
 * `uid` 는 indexed 가 아니다 — 토픽으로 거를 수 없고 data 에서 읽는다.
 */
export const ATTESTED_EVENT = parseAbiItem(
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
);

export const REVOKED_EVENT = parseAbiItem(
  "event Revoked(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
);

/*
 * 캠페인 **상태** 읽기 (`CampaignStateService`). 이벤트가 아니라 컨트랙트 상태라 로그로는 못 만든다 —
 * 틱마다 Multicall3 로 통째로 찍는다. 함수 모양은 `web/lib/chain/onchain.ts` 의 ABI 와 같다.
 */
export const ESCROW_STATE_ABI = parseAbi([
  "function nextCampaignId() view returns (uint256)",
  "function campaigns(uint256) view returns (address brand, uint64 deadline, uint8 access, bool cancelled, uint8 termCount, address token, uint32 claimGrace, uint32 disputeWindow, address attestor, bytes32 rulesHash, uint128 funded, uint128 released)",
  "function terms(uint256, uint256) view returns (bytes32 schema, bytes32 briefHash, uint128 unitPrice, uint120 maxUnitsPerInfluencer, bool requirePreApproval, uint128 budget, uint128 spent, address verifier, uint64 retentionPeriod)",
  "function eligibility(uint256) view returns (uint32 minScore, uint32 minCategoryCount, uint64 minFollowers, uint64 maxAge, bytes32 category, bytes32 platform)",
]);

export const ESCROW_V2_STATE_ABI = parseAbi([
  "struct Campaign { address brand; uint64 deadline; uint8 access; bool cancelled; uint8 termCount; address token; uint32 claimGrace; uint32 disputeWindow; address attestor; bytes32 rulesHash; uint128 funded; uint128 accrued; uint128 refunded; }",
  "struct Term { bytes32 briefHash; uint128 unitPrice; uint120 maxUnitsPerInfluencer; bool requirePreApproval; uint128 budget; uint128 spent; uint64 retentionPeriod; }",
  "struct Eligibility { uint32 minScore; uint32 minCategoryCount; uint64 minFollowers; bytes32 category; bytes32 platform; }",
  "function nextCampaignId() view returns (uint256)",
  "function campaigns(uint256) view returns (Campaign)",
  "function terms(uint256, uint256) view returns (Term)",
  "function eligibility(uint256) view returns (Eligibility)",
]);
