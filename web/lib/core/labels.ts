import type {BriefRule} from "@/lib/core/types";

/*
 * 캠페인 설정의 **색**만 여기 남았다.
 *
 * 이름(`전체 공개`·`필수`…)은 사전으로 옮겼다 (`t.common.access`·`t.common.rule`).
 * 화면마다 각자 들고 있으면 한 군데서 "금지"를 "제외"로 고쳤을 때 나머지와 말이
 * 달라지는데, 그건 사전 하나로 모으면 애초에 생기지 않는다.
 */

/** 규칙 태그 색 — 지켜야 하는 것과 하면 안 되는 것을 색으로 가른다 */
export const RULE_TONE: Record<BriefRule["kind"], "good" | "bad" | "neutral"> = {
  must: "good",
  forbid: "bad",
  tone: "neutral",
  retain: "neutral",
};
