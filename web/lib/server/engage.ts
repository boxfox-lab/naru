import type {EngageTarget, PostContext} from "@/lib/core/brief";
import type {BriefRule} from "@/lib/core/types";
import {observeXPost} from "@/lib/observe/x";
import type {ObserveResult} from "@/lib/observe/types";

/**
 * `engages_author` 판정에 쓸 대상 글 — 인용한 글 · 답글 대상 글의 작성자와 작성 시각 (MISSIONS.md §개편 · 2026-10-29).
 *
 * 제출 글의 관측(syndication `tweet-result`)에는 대상 글 **id** 만 확실히 있다. 인용 카드의 작성자 칸은 응답에 따라
 * 빠지기도 하고, 답글 대상의 작성 시각은 아예 없다. 그래서 대상 글을 **한 번 더 관측**해서 작성자 id · 시각을 얻는다.
 * 규칙이 없는 미션은 부르지 않는다 — 글 하나에 요청이 늘어난다.
 *
 * - 대상이 없다(인용도 답글도 아니다) → 그 칸은 null → 판정에서 탈락
 * - 대상이 지워졌다 → null → 탈락 (확인할 수 없는 걸 통과시키지 않는다)
 * - 관측이 안 된다(429 · 빈 응답) → `unavailable` — 미달이 아니라 "다시 눌러 주세요" 다 (`engage_unverifiable`)
 */
export async function resolveEngage(
  rules: BriefRule[],
  ids: {quoted?: string | null; replyTo?: string | null},
  observe: (id: string) => Promise<ObserveResult> = observeXPost,
): Promise<{status: "ok"; engage: NonNullable<PostContext["engage"]>} | {status: "unavailable"} | {status: "none"}> {
  const rule = rules.find((r) => r.check === "engages_author");
  if (!rule) return {status: "none"};
  const kinds = rule.params?.kinds ?? [];
  const engage: NonNullable<PostContext["engage"]> = {};
  for (const kind of kinds) {
    const id = kind === "quote" ? ids.quoted : ids.replyTo;
    if (!id) {
      engage[kind] = null;
      continue;
    }
    const seen = await observe(id);
    if (seen.status === "unavailable") return {status: "unavailable"};
    engage[kind] = seen.status === "ok" ? ({authorId: seen.observation.authorId, createdAt: seen.observation.createdAt} satisfies EngageTarget) : null;
  }
  return {status: "ok", engage};
}
