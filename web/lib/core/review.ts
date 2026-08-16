import type {Campaign} from "./types";

/**
 * 검수를 누가 하는가 — 한 곳에서 정한다.
 *
 * 이 판단은 리듀서(초안을 어떤 상태로 넣을지)와 셀렉터(어느 화면을 띄울지)가 모두
 * 쓴다. 각자 계산하게 두면 두 곳이 갈릴 수 있고, 갈리는 순간 초안은 `승인됨` 인데
 * 화면은 승인을 기다리는(또는 그 반대의) 상태가 된다. 그래서 여기 하나만 둔다.
 *
 * ⚠️ 문장을 만들지 않는다. 불리언만 돌려주고 라벨은 화면이 붙인다.
 */

/**
 * 이 광고가 초안 단계를 거치는가.
 *
 * 게시료 항목이 있는 광고 — 즉 크리에이터가 **원고를 쓰는** 광고만 해당한다.
 * 전환·유지만 걸린 광고에는 검수할 원고가 없다.
 */
export function hasDraftStage(campaign: Campaign): boolean {
  return campaign.terms.some((t) => t.kind === "post");
}

/**
 * 그 검수를 **광고주가** 하는가.
 *
 * ⚠️ **컨트랙트가 정한다.** `requirePreApproval` 이 켜진 항목만 승인 어테스테이션
 * 없이 `pay()` 가 막힌다. 안 켜진 광고에서 광고주 승인을 기다리게 하면, 컨트랙트가
 * 요구하지 않는 관문을 앱이 새로 만드는 것이 된다 — 우리가 없앴다고 말하는 그 관문이다.
 *
 * `false` 라고 검수가 없는 건 아니다. 규칙 자동 검수가 곧 승인이고, 그건 기다림 없이
 * 그 자리에서 끝난다. 초안 단계 자체를 건너뛰면 규칙 판정을 처음 마주치는 곳이
 * **이미 올린 게시물**이 되는데, 그건 되돌릴 수 없는 자리다.
 */
export function brandApprovesDraft(campaign: Campaign): boolean {
  return campaign.terms.some((t) => t.kind === "post" && t.requirePreApproval);
}
