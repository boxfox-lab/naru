import {parseAbi, type Address, type Hex} from "viem";
import type {Clients} from "./clients.js";

export const ESCROW_ABI = parseAbi([
  "function pay(uint256 campaignId, uint256 termId, bytes32 ref)",
  "function campaigns(uint256) view returns (address brand, uint64 deadline, uint8 access, bool cancelled, uint8 termCount, address token, uint32 claimGrace, uint32 disputeWindow, address attestor, bytes32 rulesHash, uint128 funded, uint128 released)",
  "function terms(uint256, uint256) view returns (bytes32 schema, bytes32 briefHash, uint128 unitPrice, uint120 maxUnitsPerInfluencer, bool requirePreApproval, uint128 budget, uint128 spent, address verifier, uint64 retentionPeriod)",
  "function usedAttestation(bytes32) view returns (bool)",
  "function VERSION() view returns (string)",
  // 커스텀 에러를 ABI에 포함해야 viem이 revert 사유를 이름으로 디코딩한다
  "error UnitCapReached()",
  "error AttestationReused()",
  "error TermBudgetExhausted()",
  "error Frozen()",
  "error ClaimWindowClosed()",
  "error CampaignCancelled()",
  "error UntrustedAttester()",
  "error WrongSchema()",
  "error ScopeMismatch()",
  "error NotEligible()",
  "error NotAllowlisted()",
  "error UnknownTerm()",
  "error NothingToPay()",
  "error MalformedAttestation()",
  "error AttestationRevoked()",
  "error AttestationExpired()",
  "error AttestationNotFound()",
  "error RecipientMismatch()",
  "error PreApprovalRequired()",
  "error PreApprovalInvalid()",
  "error BriefMismatch()",
]);

/** revert 사유를 시연 중에도 읽을 수 있는 문장으로 바꾼다 */
export const REVERT_HELP: Record<string, string> = {
  UnitCapReached: "이미 이 조건으로 지급받았습니다 (maxUnitsPerInfluencer 상한). 조건당 1회입니다.",
  AttestationReused: "이 어테스테이션은 이미 사용되었습니다 (리플레이 방지).",
  TermBudgetExhausted: "이 Term의 예산이 소진되었습니다. topUp으로 증액할 수 있습니다.",
  Frozen: "이 인플루언서는 지급이 동결되어 있습니다 (분쟁 또는 유지의무 위반).",
  ClaimWindowClosed: "정산 유예기간(deadline + claimGrace)이 끝났습니다.",
  CampaignCancelled: "종료된 캠페인입니다 (미지급분이 이미 반환됨).",
  UntrustedAttester: "이 캠페인이 신뢰하는 어테스터가 아닙니다. ATTESTOR_PRIVATE_KEY를 확인하세요.",
  WrongSchema: "어테스테이션 스키마가 Term의 스키마와 다릅니다. SOCIAL_SCHEMA_UID를 확인하세요.",
  ScopeMismatch: "어테스테이션의 campaignId/termId가 지급 대상과 다릅니다.",
  NotEligible: "참여 자격이 없습니다 (Reputation 모드에서 joinCampaign 필요).",
  NotAllowlisted: "allowlist에 없는 주소입니다.",
  UnknownTerm: "존재하지 않는 termId입니다.",
  NothingToPay: "지급액이 0입니다.",
  MalformedAttestation: "어테스테이션 data가 공통 프리픽스(3워드)보다 짧습니다.",
  AttestationRevoked: "취소된 어테스테이션입니다.",
  AttestationExpired: "만료된 어테스테이션입니다.",
  AttestationNotFound: "EAS에 존재하지 않는 어테스테이션입니다.",
  RecipientMismatch: "수신자가 일치하지 않습니다.",
};

export interface CampaignView {
  brand: Address;
  deadline: bigint;
  access: number;
  cancelled: boolean;
  termCount: number;
  token: Address;
  claimGrace: number;
  disputeWindow: number;
  attestor: Address;
  rulesHash: Hex;
  funded: bigint;
  released: bigint;
}

export async function readCampaign(clients: Clients, campaignId: bigint): Promise<CampaignView> {
  const r = await clients.publicClient.readContract({
    address: clients.cfg.escrow,
    abi: ESCROW_ABI,
    functionName: "campaigns",
    args: [campaignId],
  });
  return {
    brand: r[0],
    deadline: r[1],
    access: r[2],
    cancelled: r[3],
    termCount: r[4],
    token: r[5],
    claimGrace: r[6],
    disputeWindow: r[7],
    attestor: r[8],
    rulesHash: r[9],
    funded: r[10],
    released: r[11],
  };
}

export async function readTerm(clients: Clients, campaignId: bigint, termId: bigint) {
  const r = await clients.publicClient.readContract({
    address: clients.cfg.escrow,
    abi: ESCROW_ABI,
    functionName: "terms",
    args: [campaignId, termId],
  });
  return {
    schema: r[0],
    briefHash: r[1],
    unitPrice: r[2],
    maxUnitsPerInfluencer: r[3],
    requirePreApproval: r[4],
    budget: r[5],
    spent: r[6],
    verifier: r[7],
    retentionPeriod: r[8],
  };
}

/**
 * 지급을 밀어넣는다.
 *
 * `pay()`는 permissionless라 어테스터가 아니어도 호출할 수 있다 (PROTOCOL §8).
 * 백엔드가 대신 호출하므로 **인플루언서는 트랜잭션을 보내지 않는다.**
 */
export async function pay(
  clients: Clients,
  args: {campaignId: bigint; termId: bigint; ref: Hex},
): Promise<Hex> {
  const {walletClient, publicClient, cfg} = clients;

  // 먼저 시뮬레이션해 revert 사유를 사람이 읽을 수 있게 잡는다
  await publicClient.simulateContract({
    account: clients.account,
    address: cfg.escrow,
    abi: ESCROW_ABI,
    functionName: "pay",
    args: [args.campaignId, args.termId, args.ref],
  });

  const txHash = await walletClient.writeContract({
    address: cfg.escrow,
    abi: ESCROW_ABI,
    functionName: "pay",
    args: [args.campaignId, args.termId, args.ref],
  });

  const receipt = await publicClient.waitForTransactionReceipt({hash: txHash});
  if (receipt.status !== "success") throw new Error(`pay 트랜잭션 실패: ${txHash}`);
  return txHash;
}
