import type {AppState} from "./types";

/**
 * 빈 상태.
 *
 * 예전에는 여기에 지어낸 인플루언서 60명이 들어 있었다 (`lib/core/seed.ts`).
 * 광고를 만들 때 "조건에 맞는 크리에이터 41명" 같은 숫자가 그 명단에서 나왔고,
 * 둘러보기는 그 위에 진행 중인 캠페인 9건을 얹어 실제로 돌아가는 서비스처럼
 * 보이게 했다. 전부 지웠다 (2026-08-05) — 화면에 뜨는 값은 체인이나 사용자가
 * 만든 것이어야 한다 (UX.md §8.1).
 *
 * 캠페인 목록은 비어서 시작해 `/api/campaigns`가 체인에서 읽어 채운다.
 */
export function initialState(): AppState {
  return {
    brand: null,
    campaigns: [],
    influencers: [],
    session: null,
    sessionEmail: null,
    participations: [],
    submissions: [],
    payouts: [],
    conversions: {},
    balances: {},
    draft: null,
    lastCreatedId: null,
  };
}
