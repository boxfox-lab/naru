/**
 * 위저드 단계 목록.
 *
 * 단계는 주소에 있다(`/app/new?step=pay`). `useState` 로 들고 있으면 주소가
 * `/app/new` 에서 멈춰 있어서, 뒤로가기가 단계를 되돌리는 게 아니라 페이지를
 * 통째로 떠난다 — 작성하던 게 다 사라진다.
 *
 * 슬러그를 쓰는 건 `?step=2` 보다 읽히기도 하고, 나중에 순서를 바꿔도 남이 열어 둔
 * 주소가 엉뚱한 화면을 가리키지 않기 때문이다.
 *
 * ⚠️ 슬러그가 곧 사전 키다 (`t.app.newCampaign.steps`).
 */
export const STEPS = [
  {slug: "goal"},
  {slug: "basics"},
  {slug: "target"},
  {slug: "pay"},
  {slug: "kpi"},
  {slug: "brief"},
  {slug: "review"},
] as const;

export type Slug = (typeof STEPS)[number]["slug"];

export const LAST = STEPS.length - 1;

/** 주소의 step 값 → 단계 번호. 모르는 값이면 처음으로 */
export function stepIndex(slug: unknown): number {
  const i = STEPS.findIndex((s) => s.slug === slug);
  return i < 0 ? 0 : i;
}
