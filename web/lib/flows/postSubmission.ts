import {bindPayoutAddress, type BindResult} from "@/lib/identity/creatorSession";
import {checkBrief} from "@/lib/core/brief";
import {observePost, requestPayout, type ObserveResponse} from "@/remotes";
import type {Campaign, PostObservation, RuleCheck} from "@/lib/core/types";

/**
 * 게시물 제출 — 관측부터 지급까지.
 *
 * 이 흐름이 `pages/me/c/[id].tsx` 의 `PostPanel` 안에 115줄짜리 `submit()` 으로
 * 들어 있었다. 돈이 움직이는 경로인데 컴포넌트 안이라 화면 없이는 한 줄도 못 돌렸다 —
 * `test/flow.mts` 가 리듀서만 관통시키던 이유다.
 *
 * ⚠️ **문장을 만들지 않는다.** 결과는 코드로 돌려주고 화면이 옮긴다. 이 파일은
 * 한국어 화면과 영어 화면에서 같이 돌고, 여기서는 어느 쪽인지 알 수 없다
 * (`lib/i18n/format.ts` 와 같은 규칙).
 *
 * ⚠️ **`ok: true` 가 "지급됐다"는 뜻이 아니다.** 관측·작성자·규칙을 통과했다는
 * 뜻이고, 지급이 막힌 건 `payNote` 로 따로 온다. 접수는 받되 지급 실패는 알리는
 * 기존 동작을 그대로 옮긴 것이다 — 온체인이 안 됐다고 화면 접수까지 막지 않는다.
 */

/** 접수는 됐는데 지급이 안 나간 이유 */
export type PayNote =
  /** 광고주 승인이 아직 체인에 없다 (`requirePreApproval`) */
  | {code: "awaitingApproval"}
  /** X 계정이 세션에 안 묶였다 — "이 사람이 올렸다"를 말할 수 없다 */
  | {code: "noXLink"}
  /** 이 광고에서 받을 수 있는 건수를 이미 다 받았다 */
  | {code: "capReached"}
  /** 남은 건수를 확인하지 못했다. 미달이 아니라 보류다 */
  | {code: "capUnknown"}
  /** 서버가 돌려준 것. `apiErrorText` 로 옮긴다 */
  | {code: "apiError"; body: {code?: string; error?: string; reason?: string}};

export type PostOutcome =
  | {
      ok: true;
      observation: PostObservation;
      payTx?: string;
      /** 지급이 막혔으면 그 이유. 접수 자체는 그대로 간다 */
      payNote?: PayNote;
      /** 서명으로 세션에 묶은 수취 주소. 프로필과 다르면 화면이 갱신한다 */
      boundAddress?: string;
    }
  /** 우리 서버에 닿지 못했다. 크리에이터 잘못이 아니니 손으로 접수할 길을 준다 */
  | {ok: false; code: "noServer"}
  /** 그 주소에 글이 없다 */
  | {ok: false; code: "postDeleted"}
  /** 지금은 못 읽는다. 미달성이 아니라 보류다 (RULES.md §3.2) */
  | {ok: false; code: "unreadable"; reason?: string}
  /** 서버가 오류를 냈다. `reason` 은 원문이라 번역할 수 없다 */
  | {ok: false; code: "serverError"; reason: string}
  /** 연결한 계정이 올린 글이 아니다 */
  | {ok: false; code: "authorMismatch"; author: string; mine: string}
  /** 규칙이 깨졌다. 반려가 아니라 고칠 기회를 주는 자리다 */
  | {ok: false; code: "rulesFailed"; checks: RuleCheck[]; author: string}
  /** 대금 받을 지갑을 못 묶었다. 묶기 전에는 지급할 곳이 없어서 여기서 멈춘다 */
  | {ok: false; code: "bindFailed"; bind: Exclude<BindResult, {ok: true}>};

export interface PostSubmissionInput {
  url: string;
  campaign: Campaign;
  /** 로그인한 크리에이터. `xHandle` 이 있으면 작성자를 대조한다 */
  me: {id: string; address?: string; xHandle?: string};
}

/**
 * 주소 하나로 관측 → 작성자 대조 → 규칙 재판정 → 지급까지.
 *
 * 규칙 판정에 초안 검수와 **같은 함수**(`checkBrief`)를 쓴다. 갈라 두면
 * "사전엔 통과였는데 사후엔 실패"가 생긴다.
 */
export async function runPostSubmission(input: PostSubmissionInput): Promise<PostOutcome> {
  const {campaign, me} = input;
  const url = input.url.trim();

  let data: ObserveResponse;
  try {
    data = await observePost(url);
  } catch {
    /* `remotes` 가 예외를 삼키므로 여기까지 오는 일은 드물다. 그래도 막아 둔다 */
    return {ok: false, code: "noServer"};
  }

  if (data.status === "error") {
    /* 우리 서버에 못 닿은 것과 서버가 오류를 낸 것은 다른 상태다 (`remotes`) */
    if (data.code === "unreachable") return {ok: false, code: "noServer"};
    return {ok: false, code: "serverError", reason: data.reason ?? data.error ?? ""};
  }
  if (data.status === "deleted") return {ok: false, code: "postDeleted"};
  if (data.status !== "ok") {
    return {ok: false, code: "unreadable", reason: "reason" in data ? data.reason : undefined};
  }

  const o = data.observation;

  /*
   * 연결한 계정이 올린 글인가.
   * 이게 없으면 남의 글 주소를 넣어도 규칙만 맞으면 통과한다.
   */
  if (me.xHandle && o.authorHandle.toLowerCase() !== me.xHandle.toLowerCase()) {
    return {ok: false, code: "authorMismatch", author: o.authorHandle, mine: me.xHandle};
  }

  const checks = checkBrief(o.restored, campaign);
  if (checks.some((c) => c.state === "fail")) {
    return {ok: false, code: "rulesFailed", checks, author: o.authorHandle};
  }

  const observation: PostObservation = {
    postId: o.postId,
    authorHandle: o.authorHandle,
    text: o.restored,
    createdAt: o.createdAt,
    metrics: o.metrics,
    snapshotHash: o.snapshotHash,
    fetchedAt: o.fetchedAt,
    checks,
    verified: true,
  };

  /* 온체인 캠페인이 아니면 화면 접수로 끝난다 */
  if (campaign.onchainId == null) return {ok: true, observation};

  /*
   * 게시료 항목이 **없는 광고가 있다** (2026-08-07).
   *
   * 목표 여섯 중 셋이 그렇다 — `sales`(전환만) · `onchain_users`(레퍼럴·TVL) ·
   * `trading_volume`(거래량·TVL) (`lib/core/presets.ts` `GOALS`). 그 광고에서도
   * 크리에이터는 글을 올린다(할인코드·레퍼럴 링크가 거기 실린다). 다만 **글 자체에
   * 붙은 단가가 없다** — 돈은 전환이 확인될 때 따로 나간다.
   *
   * 전에는 `findIndex` 가 돌려준 **-1을 그대로 termId 로 보냈다.** 서버는 숫자인지만
   * 보고 통과시키고, `BigInt(-1)` 이 uint256 으로 안 들어가 체인 호출이 터졌다.
   * 크리에이터에게는 번역도 안 되는 원문 오류가 떴다 — 사실은 아무 문제 없이
   * 접수된 상황이다. 지급을 부르지 않고 접수만 한다.
   */
  const postTermId = campaign.terms.findIndex((term) => term.kind === "post");
  if (postTermId < 0) return {ok: true, observation};

  /*
   * 받을 주소와 X 계정은 본문으로 보내지 않는다 — 서버가 세션에서 꺼낸다.
   * 보내면 아무 주소나 적어서 남의 성과를 가로챌 수 있다 (`/api/payout`).
   * 주소를 세션에 묶는 서명만 여기서 미리 해 둔다.
   */
  const bound = await bindPayoutAddress(me.id);
  if (!bound.ok) return {ok: false, code: "bindFailed", bind: bound};

  let payTx: string | undefined;
  let payNote: PayNote | undefined;
  try {
    /* 자격 값은 보내지 않는다 — 서버가 직접 읽는다 (`lib/server/qualification.ts`) */
    const paid = await requestPayout({
      url,
      campaignId: campaign.onchainId,
      termId: postTermId,
      units: 1,
    });
    if (paid.status === "paid") payTx = paid.payTx;
    else if (paid.status === "failed" || paid.status === "error") {
      payNote = {code: "apiError", body: paid};
    } else if (paid.status === "awaiting_approval") payNote = {code: "awaitingApproval"};
    else if (paid.status === "no_x_link") payNote = {code: "noXLink"};
    else if (paid.status === "cap_reached") payNote = {code: "capReached"};
    /*
     * 남은 건수를 못 읽었다. 서버가 지급을 안 부른 것이라 알려야 한다 —
     * 여기서 흘려보내면 돈은 안 왔는데 화면은 아무 말도 안 하는 상태가 된다.
     */
    else if (paid.status === "unavailable") payNote = {code: "capUnknown"};
  } catch {
    /* 온체인이 안 됐다고 화면 접수까지 막지 않는다 */
  }

  return {ok: true, observation, payTx, payNote, boundAddress: bound.address};
}
