import type {Campaign, MissionTemplateId} from "./types";

/**
 * 적립 내역 (MISSION-GAPS.md A11 · 피그마 N4) — 체인 적립 이벤트에서 만든다. 기기를 바꿔도 같다.
 *
 * 전에는 `/me/earnings` 가 브라우저 저장소(`state.payouts`)를 읽어 다른 기기에선 비었다.
 * 계정 전체 · 토큰별이다 — 받기가 토큰 단위라(`claimBySig(token)`) 한 프로젝트 몫만 받을 수 없다.
 *
 * '받음' 은 이벤트끼리 짝이 없어 **순서로 맞춘다**: 토큰마다 받은 합계만큼 오래된 적립부터 받음으로 본다.
 * 받기는 그 토큰 잔고를 통째로 옮기므로(`_claim`) 오래된 것부터 나갔다고 보는 게 맞다. v1 지급은 처음부터 지갑으로 갔다.
 */

export interface EarnedEvent {
  campaignId: number;
  termId: number;
  amountRaw: string;
  blockNumber: string;
  txHash: string;
  v2: boolean;
}

export interface ClaimEvent {
  token: string;
  amountRaw: string;
}

export interface EarningRow {
  key: string;
  campaignId: number;
  termId: number;
  /** 캠페인 제목 — 체인에 실린 값이라 번역하지 않는다. 메타가 없으면 빈 문자열 */
  title: string;
  /** 미션이면 템플릿. 옛 캠페인 항목이면 null */
  template: MissionTemplateId | null;
  /** 기준이 게시 유지인 초대 — '친구 유지 보너스' */
  keepReferral: boolean;
  token: string;
  symbol: string;
  decimals: number;
  amountRaw: bigint;
  blockNumber: number;
  txHash: string;
  status: "received" | "waiting";
}

export interface TokenTotal {
  token: string;
  symbol: string;
  decimals: number;
  earnedRaw: bigint;
  receivedRaw: bigint;
  waitingRaw: bigint;
}

export function buildEarnings(earned: EarnedEvent[], claims: ClaimEvent[], campaigns: Campaign[]): {rows: EarningRow[]; tokens: TokenTotal[]} {
  const byId = new Map(campaigns.map((c) => [c.onchainId, c]));
  const claimed = new Map<string, bigint>();
  for (const c of claims) claimed.set(c.token.toLowerCase(), (claimed.get(c.token.toLowerCase()) ?? 0n) + BigInt(c.amountRaw));

  const oldestFirst = [...earned].sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber));
  const rows: EarningRow[] = [];
  for (const e of oldestFirst) {
    const c = byId.get(e.campaignId);
    /* 토큰을 모르면(메타 없는 캠페인) 금액 단위를 못 정한다 — 빼지 않고 18자리로 둔다 */
    const token = (c?.chainToken ?? c?.tokenAddress ?? "").toLowerCase();
    const amountRaw = BigInt(e.amountRaw);
    let status: EarningRow["status"] = "received";
    if (e.v2) {
      const left = claimed.get(token) ?? 0n;
      if (left >= amountRaw) claimed.set(token, left - amountRaw);
      else status = "waiting";
    }
    const term = c?.terms[e.termId];
    const m = term?.mission;
    rows.push({
      key: `${e.txHash}:${e.campaignId}:${e.termId}:${rows.length}`,
      campaignId: e.campaignId,
      termId: e.termId,
      title: c?.title ?? "",
      template: m?.template ?? null,
      keepReferral: m?.template === "referral" && c?.terms[m.params.source as number]?.mission?.template === "keep_post",
      token,
      symbol: c?.token ?? "",
      decimals: c?.tokenDecimals ?? 18,
      amountRaw,
      blockNumber: Number(e.blockNumber),
      txHash: e.txHash,
      status,
    });
  }

  const totals = new Map<string, TokenTotal>();
  for (const r of rows) {
    const t = totals.get(r.token) ?? {token: r.token, symbol: r.symbol, decimals: r.decimals, earnedRaw: 0n, receivedRaw: 0n, waitingRaw: 0n};
    t.earnedRaw += r.amountRaw;
    if (r.status === "received") t.receivedRaw += r.amountRaw;
    else t.waitingRaw += r.amountRaw;
    totals.set(r.token, t);
  }
  return {rows: rows.reverse(), tokens: [...totals.values()].sort((a, b) => (b.earnedRaw > a.earnedRaw ? 1 : -1))};
}
