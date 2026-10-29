/**
 * 순위의 시간 · 순서 계산 — 체인 읽기와 떼어 둔 순수 함수 (`test/ranking.mts`).
 *
 * 주간 순위는 적립의 **블록 번호**로 거른다. 색인기에 블록 시각을 따로 저장하지 않는다:
 * GIWA Sepolia 는 OP Stack 이라 블록이 정확히 1초에 하나다. 2026-10-29 실측 — 블록 1 이
 * 1753345117, 블록 39,902,500 이 1793247616 으로 차이가 정확히 블록 수와 같다.
 * 그래서 `시각 = GENESIS + 블록` 이고, 주 시작 시각에서 주 시작 블록이 바로 나온다.
 * ⚠️ 하드포크로 블록 간격이 바뀌면 이 식이 어긋난다 — 그때는 색인기에 시각을 저장한다.
 */

/** GIWA Sepolia 블록 0 의 시각(초) */
export const GIWA_GENESIS_TS = 1_753_345_116;
/** 블록 하나의 길이(초) */
export const GIWA_BLOCK_SECONDS = 1;

const KST_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;

/** 이번 주 시작 — 한국 시간 월요일 0시 (ms, UTC 기준 시각) */
export function weekStartMs(nowMs: number): number {
  const kst = nowMs + KST_MS;
  const midnight = kst - (((kst % DAY_MS) + DAY_MS) % DAY_MS);
  /* 1970-01-01 은 목요일이다. getUTCDay 로 요일을 구하고 월요일까지 되돌린다 */
  const dow = new Date(midnight).getUTCDay();
  const sinceMonday = (dow + 6) % 7;
  return midnight - sinceMonday * DAY_MS - KST_MS;
}

/** 이 시각(ms) 이후 처음 나온 블록 */
export function firstBlockAtOrAfter(ms: number): number {
  return Math.max(0, Math.ceil((Math.ceil(ms / 1000) - GIWA_GENESIS_TS) / GIWA_BLOCK_SECONDS));
}

/** 이번 주(한국 시간 월요일 0시부터)에 들어가는 첫 블록 */
export function weekStartBlock(nowMs: number): number {
  return firstBlockAtOrAfter(weekStartMs(nowMs));
}

export interface OrderedEvent {
  influencer: string;
  blockNumber: bigint;
  /** 같은 블록 안의 순서. 모르면(옛 RPC 경로) 받은 순서를 쓴다 */
  logIndex?: number;
}

/**
 * 주소별 참여 번호 — 첫 적립 순서. 1 부터.
 *
 * (블록, 로그 순서) 로 정렬한다. 같은 위치면 받은 순서를 지킨다(안정 정렬). 지급(v1)과 적립(v2)은
 * 다른 컨트랙트라 같은 블록에서 순서를 가를 근거가 없다 — 받은 순서대로 둔다.
 */
export function memberNumbers(events: readonly OrderedEvent[]): Map<string, number> {
  const sorted = events
    .map((e, i) => ({e, i}))
    .sort((a, b) => {
      if (a.e.blockNumber !== b.e.blockNumber) return a.e.blockNumber < b.e.blockNumber ? -1 : 1;
      const la = a.e.logIndex ?? -1;
      const lb = b.e.logIndex ?? -1;
      return la !== lb ? la - lb : a.i - b.i;
    });
  const out = new Map<string, number>();
  for (const {e} of sorted) {
    const who = e.influencer.toLowerCase();
    if (!out.has(who)) out.set(who, out.size + 1);
  }
  return out;
}

export interface Standing {
  /** 1부터. 표에 없으면 null */
  rank: number | null;
  amount: number;
  /** 바로 위 순위까지 남은 양. 1위거나 순위가 없으면 null */
  gap: number | null;
}

/**
 * 많이 받은 순으로 정렬된 표에서 이 사람의 자리. 동점은 같은 순위이고, "한 계단 위" 는
 * 나보다 **많이** 받은 가장 가까운 사람까지다 (리뷰 L7).
 */
export function standingIn(rows: readonly {address: string; amount: number}[], address: string): Standing {
  const me = address.toLowerCase();
  const i = rows.findIndex((r) => r.address === me);
  const amount = i < 0 ? 0 : rows[i].amount;
  const above = i > 0 ? rows.slice(0, i).findLast((r) => r.amount > amount) : undefined;
  return {
    rank: i < 0 ? null : rows.findIndex((r) => r.amount === amount) + 1,
    amount,
    gap: above ? above.amount - amount : null,
  };
}
