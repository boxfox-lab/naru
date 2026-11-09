import type {BriefRule} from "./types";

/**
 * 초안 칸을 처음 채울 값 (`/me/c/[id]` 의 `DraftPanel`).
 *
 * 예전에는 어떤 캠페인이든 뷰티 예시("비건 인증 · 민감한 피부")로 채웠다. NARU 미션
 * 캠페인에서도 그 문장이 그대로 들어가 크리에이터가 그대로 X 에 올렸다 (2026-11-05,
 * 두 명). 예시는 그 예시가 맞는 캠페인에서만 쓰고, 나머지는 **캠페인이 실제로 요구하는
 * 값**(코드 · 태그할 핸들)만 넣는다 — 지어낸 후기를 남의 계정에 올리게 하지 않는다.
 *
 * 판정은 `rule.check` 로만 가른다. `rule.id` 는 캠페인마다 뜻이 다르다 (types.ts).
 * 문장을 만들지 않는다 — 뷰티 예시는 사전(`t.me.campaign.draft.seed`)이 옮긴다.
 */
export type DraftSeed = {kind: "beauty"} | {kind: "plain"; text: string};

export function draftSeed(rules: BriefRule[], discountCode: string): DraftSeed {
  /* 뷰티 예시는 비건 표기 규칙이 있는 캠페인의 것이다. 거기선 광고 표기를 일부러 빼 둬서 검수가 잡게 한다 */
  if (rules.some((r) => r.check === "vegan_mention")) return {kind: "beauty"};

  const lines: string[] = [];
  const code = discountCode.trim();
  /* 코드는 앞 세 줄 안이어야 하므로 첫 줄에 둔다 */
  if (code && rules.some((r) => r.check === "code_in_head")) lines.push(code);

  /* 명단 전부가 아니라 규칙마다 필요한 만큼만(min). 누구를 태그할지는 크리에이터가 고친다 */
  const tags = rules
    .filter((r) => r.check === "mentions_any")
    .flatMap((r) => (r.params?.handles ?? []).filter((h) => h.trim()).slice(0, Math.max(1, r.params?.min ?? 1)));
  const unique = tags.filter((h, i) => tags.findIndex((x) => x.toLowerCase() === h.toLowerCase()) === i);
  if (unique.length) lines.push(unique.join(" "));

  return {kind: "plain", text: lines.join("\n")};
}
