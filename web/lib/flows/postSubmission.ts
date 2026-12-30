import {bindPayoutAddress, type BindResult} from "@/lib/identity/creatorSession";
import {checkBrief} from "@/lib/core/brief";
import {firstPostTermId} from "@/lib/core/mission";
import {isRetiredTerm} from "@/lib/chain";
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
  /**
   * 이 광고가 요구하는 매체의 계정이 지갑에 안 묶였다 — "이 사람이 올렸다"를
   * 말할 수 없다. X 라고 단정하지 않는다: 요구 매체는 네이버 블로그일 수도 있다
   */
  | {code: "noAccountLink"}
  /** 낸 주소의 매체가 이 광고가 요구하는 매체와 다르다 */
  | {code: "platformMismatch"}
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
  /**
   * 서버가 오류를 냈다.
   *
   * ⚠️ **`serverCode` 를 같이 들고 간다.** 주소 파싱 실패는 여기로 오는데
   * (`short_link`·`unsupported_host`·`bad_post_url`), 코드를 버리면 화면이
   * `reason` 에 담긴 영어 한 줄(`could not read that link`)을 한국어 화면에
   * 그대로 띄운다. 사전에 문장이 있어도 도달하지 못한다.
   * `reason` 은 코드가 없을 때의 원문이다.
   */
  | {ok: false; code: "serverError"; serverCode?: string; reason: string}
  /**
   * 연결한 계정이 올린 글이 아니다.
   *
   * `mine` 은 화면이 아는 경우에만 있다 — 화면은 X 핸들 하나만 알고, 다른
   * 매체는 서버가 체인의 신원 기록으로 대조한다 (`/api/payout`).
   */
  | {ok: false; code: "authorMismatch"; author: string; mine?: string}
  /**
   * 작성자는 맞는데 **직접 쓴 글이 아니다** (텔레그램에서 남의 글을 전달한 것).
   *
   * ⚠️ `authorMismatch` 와 같이 접수까지 막는다. 전에는 `payNote` 만 달고
   * `ok: true` 로 흘려보냈는데, 그러면 리듀서가 `verified: true` 를 보고 게시 항목을
   * 그 자리에서 정산한다 (`reducer.ts` `payTerm`) — 체인에서는 한 푼도 안 나갔는데
   * 화면에는 잔고와 정산 내역이 늘어난다. 원본 글 하나를 여러 채널이 각자 전달하면
   * 각자 그 상태가 된다.
   */
  | {ok: false; code: "notAuthored"}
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
    return {
      ok: false,
      code: "serverError",
      serverCode: data.code,
      reason: data.reason ?? data.error ?? "",
    };
  }
  if (data.status === "deleted") return {ok: false, code: "postDeleted"};
  if (data.status !== "ok") {
    return {ok: false, code: "unreadable", reason: "reason" in data ? data.reason : undefined};
  }

  const o = data.observation;

  /*
   * 연결한 계정이 올린 글인가.
   *
   * ⚠️ **화면이 아는 건 X 핸들뿐이라 X 글만 여기서 본다.** 매체가 늘면서 다른
   * 매체의 글을 이 자리에서 X 핸들과 비교하면 정상적인 제출이 통째로 막힌다
   * (텔레그램 글을 낸 사람이 X 도 인증해 뒀으면 반드시 어긋난다).
   *
   * 진짜 대조는 서버가 한다 — 체인의 신원 기록에서 그 매체의 계정을 읽고 불변
   * 식별자로 맞춰 본다 (`pages/api/payout.ts`). 여기 것은 크리에이터가 주소를
   * 잘못 붙여 넣었을 때 빨리 알려 주는 용도다.
   */
  const isX = !o.platform || o.platform === "x";
  if (isX && me.xHandle && o.authorHandle.toLowerCase() !== me.xHandle.toLowerCase()) {
    return {ok: false, code: "authorMismatch", author: o.authorHandle, mine: me.xHandle};
  }

  const checks = checkBrief(o.restored, campaign);
  if (checks.some((c) => c.state === "fail")) {
    return {ok: false, code: "rulesFailed", checks, author: o.authorHandle};
  }

  const observation: PostObservation = {
    platform: o.platform,
    postId: o.postId,
    authorHandle: o.authorHandle,
    authorId: o.authorId,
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
  const postTermId = firstPostTermId(campaign.terms, (i) => campaign.onchainId !== undefined && isRetiredTerm(campaign.onchainId, i));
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
    /*
     * 이 지갑에 묶인 계정이 올린 글이 아니다.
     *
     * ⚠️ **접수까지 막는다.** 위 화면 대조(`isX`)는 X 글만 보므로, 텔레그램·네이버·
     * TikTok·Farcaster 에서는 남의 글이 여기까지 온다. 흘려보내면 남의 글이
     * `verified: true` 로 접수되고 화면은 아무 말도 안 한다 — 돈은 안 나갔는데
     * 크리에이터는 접수됐다고 읽는다.
     */
    else if (paid.status === "author_mismatch") {
      return {ok: false, code: "authorMismatch", author: paid.author};
    } else if (paid.status === "failed" || paid.status === "error" || paid.status === "rejected") {
      payNote = {code: "apiError", body: paid};
    } else if (paid.status === "awaiting_approval") payNote = {code: "awaitingApproval"};
    else if (paid.status === "no_account_link") payNote = {code: "noAccountLink"};
    /*
     * 작성자는 맞는데 직접 쓴 글이 아니다 (텔레그램에서 남의 글을 전달한 경우).
     *
     * ⚠️ **접수까지 막는다** — 바로 위 `author_mismatch` 와 같은 이유다. 흘려보내면
     * 남의 글이 `verified: true` 로 접수되고, 리듀서가 그걸 보고 게시 항목을 그
     * 자리에서 정산한다 (`reducer.ts` `payTerm`). 체인에서는 안 나간 돈이 화면에서만
     * 잔고·정산 내역으로 남는다.
     */
    else if (paid.status === "not_authored") {
      return {ok: false, code: "notAuthored"};
    }
    /* 인증 기록을 못 읽었다. "인증이 없다" 로 안내하면 이미 한 일을 다시 하란 말이 된다 */
    else if (paid.status === "identity_unreadable") payNote = {code: "apiError", body: paid};
    /*
     * 낸 주소의 매체가 이 광고가 요구하는 매체와 다르다. 서버는 관측도 하기 전에
     * 여기서 끝낸다 — 흘려보내면 돈은 안 왔는데 화면은 접수됐다고만 말한다.
     */
    else if (paid.status === "platform_mismatch") payNote = {code: "platformMismatch"};
    /* 조건으로 걸린 값을 확인하지 못했다. 참여와 같은 잣대다 */
    else if (paid.status === "unverifiable") payNote = {code: "apiError", body: paid};
    else if (paid.status === "cap_reached") payNote = {code: "capReached"};
    /*
     * 서버가 규칙을 다시 판정해 떨어뜨렸다. 화면이 통과시킨 것과 갈렸다는 뜻이라
     * (서버는 자기가 관측한 본문으로 판정한다) 반드시 알려야 한다.
     */
    else if (paid.status === "rules_failed") payNote = {code: "apiError", body: paid};
    /* 요청사항을 체인에서 못 읽었거나(`no_brief`) 고정된 해시와 달랐다 */
    else if (paid.status === "no_brief" || paid.status === "brief_mismatch" || paid.status === "wrong_template") {
      payNote = {code: "apiError", body: paid};
    }
    /* 서버가 다시 읽었을 때는 글이 없었다 */
    else if (paid.status === "deleted") payNote = {code: "apiError", body: paid};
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
