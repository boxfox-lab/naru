import type {Access, BriefRule} from "@/lib/core/types";

/*
 * 캠페인 설정을 사람 말로 옮기는 표.
 *
 * 같은 값을 만드는 화면(`/app/new`)·상세(`/app/c/[id]`)·예치(`/app/c/[id]/fund`)가
 * 각자 들고 있었다. 한 군데서 "금지"를 "제외"로 고치면 나머지 두 화면과 말이
 * 달라지는데, 셋 다 같은 캠페인을 설명하는 자리라 그게 곧 버그다.
 */

export const ACCESS_LABEL: Record<Access, string> = {
  open: "전체 공개",
  reputation: "조건 타게팅",
  allowlist: "직접 지명",
};

export const RULE_LABEL: Record<BriefRule["kind"], string> = {
  must: "필수",
  forbid: "금지",
  tone: "톤",
  retain: "유지",
};

/** 규칙 태그 색 — 지켜야 하는 것과 하면 안 되는 것을 색으로 가른다 */
export const RULE_TONE: Record<BriefRule["kind"], "good" | "bad" | "neutral"> = {
  must: "good",
  forbid: "bad",
  tone: "neutral",
  retain: "neutral",
};
