import type {Campaign} from "./types";

/**
 * 캠페인이 끝나는 시각(ms). 체인의 마감이 있으면 그것 — 마감을 늘리면(v2 `extendDeadline`) 개설 + 기간과 달라진다.
 */
export function campaignEnd(c: Pick<Campaign, "createdAt" | "deadlineDays" | "deadlineAt">): number {
  return c.deadlineAt ?? c.createdAt + c.deadlineDays * 86_400_000;
}

/**
 * 관리 대시보드의 시즌 합계 (SCREENS-PROJECT.md §2.2).
 *
 * 전부 체인 값(`budget` · `spent` · 마감)에서 나온다. 하루 평균은 날짜별 적립을 묶은 게 아니라
 * **지금까지 적립 ÷ 지난 날 수**다 — 적립 이벤트에 시각이 없어(블록 번호뿐) 날짜로 묶으려면 블록마다
 * 시각을 다시 읽어야 한다. 소진 예상은 그 속도가 마감까지 이어진다고 보는 한 줄짜리 셈이라, 화면도
 * "이 속도면" 이라고만 말한다.
 */

const DAY = 86_400_000;

export interface TermStats {
  termId: number;
  done: number;
  cap: number;
  left: number;
  /** 남은 예산이 예산의 10% 밑 — 할 일 띠에 올린다 (§1 원칙 3) */
  low: boolean;
}

export interface SeasonStats {
  budget: number;
  spent: number;
  left: number;
  /** 하루 평균 적립. 시작한 날은 하루로 센다 */
  perDay: number;
  /** 이 속도면 마감 때 남을 돈 */
  leftAtEnd: number;
  /** 마감까지 예상 적립(지금까지 + 남은 날 × 하루 평균, 예산을 넘지 않는다) */
  projected: number;
  daysLeft: number;
  active: boolean;
  end: number;
  terms: TermStats[];
}

export const LOW_BUDGET = 0.1;

export function seasonStats(c: Campaign, now = Date.now()): SeasonStats {
  const end = campaignEnd(c);
  const budget = c.terms.reduce((s, t) => s + t.budget, 0);
  const spent = c.terms.reduce((s, t) => s + Math.min(t.spent, t.budget), 0);
  const elapsed = Math.max(1, Math.ceil((Math.min(now, end) - c.createdAt) / DAY));
  const daysLeft = Math.max(0, Math.ceil((end - now) / DAY));
  const perDay = spent / elapsed;
  const projected = Math.min(budget, spent + perDay * daysLeft);
  const terms = c.terms.map((t, termId) => {
    const left = Math.max(0, t.budget - t.spent);
    return {
      termId,
      done: t.unitPrice > 0 ? Math.round(t.spent / t.unitPrice) : 0,
      cap: t.unitPrice > 0 ? Math.round(t.budget / t.unitPrice) : 0,
      left,
      low: t.budget > 0 && left < t.budget * LOW_BUDGET,
    };
  });
  return {
    budget,
    spent,
    left: budget - spent,
    perDay,
    leftAtEnd: budget - projected,
    projected,
    daysLeft,
    active: c.status === "active" && now < end,
    end,
    terms,
  };
}
