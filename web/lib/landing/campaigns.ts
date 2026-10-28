import {campaignEnd} from "@/lib/core/seasonStats";
import type {Campaign} from "@/lib/core/types";

/**
 * 랜딩이 보여주는 모집 광고 — **체인에서 읽어 온 것뿐이다.**
 *
 * ⚠️ 예전에는 여기에 캠페인 12건이 손으로 적혀 있었다. 첫 화면의
 * `₩15,430,000 · 12건 · 101명`이 그 합계였고, 어느 것도 실재하지 않았다.
 * 전부 지웠다 (2026-08-05). 지금 이 파일에 남은 건 체인에서 온 `Campaign[]`을
 * 랜딩이 쓰기 좋게 추리는 함수뿐이다 — 숫자를 만들어 내지 않는다 (UX.md §8.1).
 *
 * 목록의 출처는 `/api/campaigns`(→ `listChainCampaigns`)이고, 앱 상태에
 * `fromChain`으로 들어와 있다 (`lib/core/store.ts`).
 */

/** 랜딩에 세울 광고: 예치가 끝났고, 아직 열려 있고, 사람이 읽을 제목이 있는 것 */
export function openCampaigns(all: Campaign[]): Campaign[] {
  return all
    .filter((c) => c.fromChain && c.status === "active" && c.funded > 0 && !c.metaMissing)
    /* 어테스터가 우리가 아니면 성과를 채워도 지급을 못 부른다 — 헛일을 권하지 않는다 */
    .filter((c) => !c.foreignAttestor)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** 이 목록에 실제로 예치돼 있는 금액 */
export function totalLocked(list: Campaign[]): number {
  return list.reduce((sum, c) => sum + c.funded, 0);
}

/**
 * 남은 자리 합계.
 *
 * 참여 인원(`joined`)은 체인의 `Joined` 로그를 센 값이다. 못 셌으면 `undefined`라
 * 그 캠페인은 빼고 센다 — 0으로 치면 자리가 다 남은 것처럼 보인다.
 */
export function totalSeats(list: Campaign[]): number {
  return list.reduce((sum, c) => sum + seatsLeft(c), 0);
}

export function seatsLeft(c: Campaign): number {
  if (c.joined === undefined) return 0;
  return Math.max(0, c.seats - c.joined);
}

/** 마감까지 남은 일수 — 체인의 마감에서 잰다 (없으면 개설일 + 모집 기간) */
export function daysLeft(c: Campaign): number {
  return Math.max(0, Math.ceil((campaignEnd(c) - Date.now()) / 86_400_000));
}

/** 화면에 세울 분야 칩 — 실제로 올라와 있는 분야만 만든다 */
export function categoriesOf(list: Campaign[]): string[] {
  const seen: string[] = [];
  for (const c of list) {
    const v = c.eligibility.category;
    if (v && !seen.includes(v)) seen.push(v);
  }
  return seen;
}
