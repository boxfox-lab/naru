import {encodeAbiParameters, parseAbi, parseEventLogs, type Address, type Hex} from "viem";
import {EAS_ADDRESS} from "../config.js";
import type {Clients} from "./clients.js";

const EAS_ABI = parseAbi([
  "struct AttestationRequestData { address recipient; uint64 expirationTime; bool revocable; bytes32 refUID; bytes data; uint256 value; }",
  "struct AttestationRequest { bytes32 schema; AttestationRequestData data; }",
  "function attest(AttestationRequest request) payable returns (bytes32)",
  "function revoke((bytes32 schema,(bytes32 uid,uint256 value) data) request) payable",
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
]);

/**
 * NaruSocialProof 페이로드 (RULES.md §8).
 *
 * 앞 3워드(campaignId, termId, units)가 PROTOCOL §3.1 공통 프리픽스다.
 * 컨트랙트는 이 3워드만 읽고, 나머지는 전부 감사·재현용이다.
 */
export interface SocialProofPayload {
  campaignId: bigint;
  termId: bigint;
  units: bigint;
  snapshotHash: Hex;
  conditionHash: Hex;
  observedValue: bigint;
  sourceKind: number;
  postIdHash: Hex;
  observedAt: bigint;
}

export function encodeSocialProof(p: SocialProofPayload): Hex {
  return encodeAbiParameters(
    [
      {type: "uint256"}, // campaignId  ┐
      {type: "uint256"}, // termId      ├ 공통 프리픽스 — 순서 고정
      {type: "uint256"}, // units       ┘
      {type: "bytes32"}, // snapshotHash
      {type: "bytes32"}, // conditionHash
      {type: "uint256"}, // observedValue
      {type: "uint8"}, //   sourceKind
      {type: "bytes32"}, // postIdHash
      {type: "uint64"}, //  observedAt
    ],
    [
      p.campaignId,
      p.termId,
      p.units,
      p.snapshotHash,
      p.conditionHash,
      p.observedValue,
      p.sourceKind,
      p.postIdHash,
      p.observedAt,
    ],
  );
}

/**
 * ContentPreApproval 페이로드 (PROTOCOL.md §5.4).
 *
 * ⚠️ `briefHash`가 **첫 워드**여야 한다. 컨트랙트의 `_verifyPreApproval`이
 * `data[0] == Term.briefHash`만 확인하므로, 순서가 바뀌면 사전승인이 통과하지 않는다.
 */
export interface PreApprovalPayload {
  briefHash: Hex;
  draftHash: Hex;
  influencer: Address;
  approvedAt: bigint;
  /** 결정적 규칙 통과 비트맵 */
  checksPassed: number;
  briefUri: Hex;
}

export function encodePreApproval(p: PreApprovalPayload): Hex {
  return encodeAbiParameters(
    [
      {type: "bytes32"}, // briefHash   ← 컨트랙트가 읽는 유일한 워드
      {type: "bytes32"}, // draftHash
      {type: "address"}, // influencer
      {type: "uint64"}, //  approvedAt
      {type: "uint32"}, //  checksPassed
      {type: "bytes32"}, // briefUri
    ],
    [p.briefHash, p.draftHash, p.influencer, p.approvedAt, p.checksPassed, p.briefUri],
  );
}

/**
 * 어테스테이션을 발급한다.
 *
 * UID는 블록 타임스탬프에 의존하므로 시뮬레이션 결과를 믿을 수 없다.
 * 영수증의 `Attested` 이벤트에서 실제 UID를 읽는다.
 */
export async function attest(
  clients: Clients,
  args: {schemaUid: Hex; recipient: Address; data: Hex; refUID?: Hex},
): Promise<{uid: Hex; txHash: Hex}> {
  const {walletClient, publicClient} = clients;

  const txHash = await walletClient.writeContract({
    address: EAS_ADDRESS,
    abi: EAS_ABI,
    functionName: "attest",
    args: [
      {
        schema: args.schemaUid,
        data: {
          recipient: args.recipient,
          expirationTime: 0n,
          revocable: true,
          refUID: args.refUID ?? ("0x" + "00".repeat(32)as Hex),
          data: args.data,
          value: 0n,
        },
      },
    ],
  });

  const receipt = await publicClient.waitForTransactionReceipt({hash: txHash});
  if (receipt.status !== "success") throw new Error(`attest 트랜잭션 실패: ${txHash}`);

  const logs = parseEventLogs({abi: EAS_ABI, eventName: "Attested", logs: receipt.logs});
  const uid = logs[0]?.args.uid;
  if (!uid) throw new Error("Attested 이벤트에서 UID를 찾지 못했습니다");

  return {uid, txHash};
}
