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
