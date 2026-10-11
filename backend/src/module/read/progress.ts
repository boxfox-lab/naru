/**
 * 한 사람의 미션 진행 — 참여 여부 · 항목별 받은 건수 · 토큰별 받을 잔고 (`GET /v1/progress`).
 *
 * web 의 진행 조회(`/api/mission/status`)가 페이지를 열 때마다 사람 하나에 RPC 를 10번 넘게 냈다
 * (캠페인마다 참여 1 · 항목마다 받은 건수 1 · 토큰마다 잔고 1). 바이럴로 몰리면 GIWA 쿼터(24초 162건)를
 * 이 조회 혼자 다 먹는다. 같은 값을 색인된 이벤트에서 **컨트랙트와 같은 규칙으로** 다시 센다:
 *
 * - 받은 건수 = Σ ⌊적립액 ÷ 단가⌋ (단가 0 이면 적립액 그대로) — v2 `_onAccrue` 의 `paidUnits` 와 같다. v1 `Paid` 도 같은 식이다
 * - 받을 잔고 = 그 토큰 캠페인들의 적립 합 − 그 토큰의 받기 합 — v2 `claimable[who][token]` 과 같다
 *
 * DB 를 모르는 순수 함수다 — 테스트가 직접 부른다.
 */

export interface ProgressCampaign {
  campaignId: number;
  token: string;
  /** 항목 번호 → 단가 (최소 단위 10진 문자열) */
  unitPrices: string[];
}

export interface ProgressInput {
  campaignIds: number[];
  /** 요청한 캠페인 + 잔고를 셀 토큰의 다른 캠페인까지 */
  campaigns: ProgressCampaign[];
  joined: number[];
  /** v2 적립 · v1 지급 — 이 사람 것만 */
  earned: {campaignId: number; termId: number; amountRaw: string; v2: boolean}[];
  claims: {token: string; amountRaw: string}[];
}

export interface Progress {
  joined: Record<number, boolean>;
  units: Record<number, Record<number, number>>;
  /** 요청한 v2 캠페인의 토큰별 받을 잔고 (최소 단위 10진 문자열) */
  claimable: {token: string; raw: string}[];
}

const V2_FIRST_ID = 1_000_000;

export function computeProgress(input: ProgressInput): Progress {
  const byId = new Map(input.campaigns.map((c) => [c.campaignId, c]));
  const joined = new Set(input.joined);
  const out: Progress = {joined: {}, units: {}, claimable: []};

  for (const id of input.campaignIds) {
    out.joined[id] = joined.has(id);
    const terms = byId.get(id)?.unitPrices ?? [];
    out.units[id] = Object.fromEntries(terms.map((_, i) => [i, 0]));
  }

  const want = new Set(input.campaignIds);
  const accruedByToken = new Map<string, bigint>();
  for (const e of input.earned) {
    const c = byId.get(e.campaignId);
    const amount = BigInt(e.amountRaw);
    if (e.v2 && c) accruedByToken.set(c.token, (accruedByToken.get(c.token) ?? 0n) + amount);
    if (!want.has(e.campaignId) || !c) continue;
    const price = BigInt(c.unitPrices[e.termId] ?? "0");
    const units = price === 0n ? amount : amount / price;
    out.units[e.campaignId][e.termId] = (out.units[e.campaignId][e.termId] ?? 0) + Number(units);
  }

  const tokens = new Set(input.campaignIds.filter((id) => id >= V2_FIRST_ID).map((id) => byId.get(id)?.token).filter((t): t is string => !!t));
  for (const token of tokens) {
    const claimed = input.claims.filter((c) => c.token === token).reduce((s, c) => s + BigInt(c.amountRaw), 0n);
    const left = (accruedByToken.get(token) ?? 0n) - claimed;
    out.claimable.push({token, raw: (left > 0n ? left : 0n).toString()});
  }
  return out;
}
