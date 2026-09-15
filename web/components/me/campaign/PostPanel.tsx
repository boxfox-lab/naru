import Link from "next/link";
import {useEffect, useState} from "react";
import {Button, Card, Input} from "@/components/ui";
import CheckRow from "./CheckRow";
import {usePostSubmission} from "@/hooks/usePostSubmission";
import {bindReason} from "@/lib/identity/creatorSession";
import type {PostOutcome} from "@/lib/flows/postSubmission";
import {PLATFORM_CHOICES} from "@/lib/observe/catalog";
import type {Campaign, RuleCheck} from "@/lib/core/types";
import {type Dict, useT} from "@/lib/i18n";
import {readSession} from "@/remotes";
import {apiErrorText, platformName} from "@/lib/i18n/format";

/**
 * 이 광고가 요구하는 매체.
 *
 * `eligibility.platform` 은 **온체인 표기**다 (`X`·`NaverBlog`·`Telegram`…).
 * 비어 있으면 매체를 안 건 광고라서 붙어 있는 매체 아무거나 받는다 — 서버가
 * 주소의 호스트로 고른다 (`routePostUrl`).
 *
 * ⚠️ 관측기를 여기서 들여오면 클라이언트 번들에 전부 딸려 온다. 그래서 데이터만
 * 있는 `catalog` 를 본다 (어댑터와 갈리면 `test/observe.mts` 가 잡는다).
 */
function wantedPlatform(onchain: string) {
  const want = onchain.trim().toLowerCase();
  if (!want) return null;
  return PLATFORM_CHOICES.find((c) => c.onchain.toLowerCase() === want) ?? null;
}

/** 관측 결과. 통과면 바로 정산되므로 여기 남아 있는 건 실패·보류뿐이다 */
type PanelResult =
  | {kind: "error"; message: string}
  | {kind: "failed"; checks: RuleCheck[]; author: string}
  | {kind: "pending"; reason: string};

/**
 * 검수를 통과했다. 올리고 주소만 넣으면 된다.
 *
 * 주소를 넣으면 서버가 그 게시물을 실제로 읽고 규칙을 다시 돌린다 (`/api/observe`).
 * 통과하면 광고주를 기다리지 않고 그 자리에서 게시 대금이 들어온다.
 *
 * ⚠️ **붙어 있는 매체는 `catalog` 가 정본이다.** 여기에 `X` 를 박아 두면 새로
 * 붙인 매체가 크리에이터 화면에서 도달 자체가 안 된다 — 관측도 지급도 안 부르고
 * 브라우저 저장소에만 접수돼서, 일은 했는데 대금이 안 나가는 상태로 남는다.
 * 목록에 없는 매체는 예전처럼 광고주가 눈으로 확인한다 (UX.md §8.1).
 */
/**
 * 흐름의 결과 코드를 이 화면의 문장으로 옮긴다.
 *
 * `lib/flows/postSubmission.ts` 는 코드만 돌려준다 — 서버·도메인은 읽는 사람의
 * 언어를 모른다. 옮기는 건 화면 몫이고, 그게 여기다.
 */
export function toResult(t: Dict, outcome: PostOutcome): PanelResult | null {
  const P = t.me.campaign.post;
  if (outcome.ok) {
    if (!outcome.payNote) return null;
    const n = outcome.payNote;
    /* 남은 건수를 못 읽은 건 미달이 아니다. 보류로 띄우고 접수할 길을 준다 */
    if (n.code === "capUnknown") return {kind: "pending", reason: P.capUnknown};
    return {
      kind: "error",
      message:
        n.code === "awaitingApproval"
          ? P.awaitingApproval
          : n.code === "noAccountLink"
            ? P.noAccountLink
            : n.code === "platformMismatch"
              ? P.platformMismatch
              : n.code === "capReached"
                ? P.capReached
                : apiErrorText(t, n.body, P.cannotCheck),
    };
  }
  switch (outcome.code) {
    /* 우리 서버에 닿지 못한 것이다. 크리에이터 잘못이 아니니 접수할 길을 준다 */
    case "noServer":
      return {kind: "pending", reason: P.noServer};
    case "unreadable":
      return {kind: "pending", reason: outcome.reason ?? P.cannotCheck};
    case "postDeleted":
      return {kind: "error", message: P.noPost};
    /*
     * 코드가 있으면 코드가 이긴다 — 주소 파싱 실패(`short_link` 등)가 여기로 온다.
     * `reason` 은 코드가 없을 때의 영어 원문이다 (`apiErrorText`).
     */
    case "serverError":
      return {
        kind: "error",
        message: apiErrorText(t, {code: outcome.serverCode, reason: outcome.reason}, P.cannotCheck),
      };
    case "authorMismatch":
      return {
        kind: "error",
        message: outcome.mine
          ? P.authorMismatch(outcome.author, outcome.mine)
          : P.authorNotMine(outcome.author),
      };
    /* 계정은 맞는데 전달한 글이다 — 서버만 아는 판정이라 여기서 문장을 고른다 */
    case "notAuthored":
      return {kind: "error", message: P.notAuthored};
    case "bindFailed":
      return {kind: "error", message: bindReason(t, outcome.bind)};
    case "rulesFailed":
      return {kind: "failed", checks: outcome.checks, author: outcome.author};
  }
}

export default function PostPanel({campaign, reviewed}: {campaign: Campaign; reviewed: boolean}) {
  const t = useT();
  const P = t.me.campaign.post;
  const {busy, submit, submitUnobserved} = usePostSubmission(campaign);
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<PanelResult | null>(null);

  const onchainPlatform = (campaign.eligibility.platform ?? "").trim();
  const wanted = wantedPlatform(onchainPlatform);
  /* 매체를 안 건 광고는 어느 매체로 올려도 된다 — 서버가 주소의 호스트로 고른다 */
  const observable = !onchainPlatform || wanted !== null;

  /*
   * 이 매체의 계정이 지갑에 묶여 있는가. `me` 는 X 핸들만 알아서 여기서 못 본다 —
   * 정본은 체인이고 세션이 그걸 매체별로 눕혀서 준다 (`/api/session`).
   * `null` 은 "아직 모른다" 다. 모르는 동안 안내를 띄우면 이미 인증한 사람에게
   * 인증하라고 말하게 된다.
   *
   * ⚠️ **서버가 못 읽었을 때도 `null` 이다.** `links` 가 빈 배열로 오지만 그건
   * "없다" 가 아니라 "모른다" 이고(`linksUnreadable`), 빈 배열로 받으면 RPC 가
   * 흔들린 그 순간에 이미 인증한 사람이 "계정을 먼저 연결해 주세요" 를 받는다.
   */
  const [linked, setLinked] = useState<string[] | null>(null);
  useEffect(() => {
    let alive = true;
    readSession().then((s) => {
      if (!alive) return;
      if (s?.linksUnreadable) return;
      setLinked((s?.links ?? []).map((l) => l.platform.toLowerCase()));
    });
    return () => {
      alive = false;
    };
  }, []);
  const needsLink = observable && wanted !== null && linked !== null && !linked.includes(wanted.platform);

  /** 관측 없이 넣는다. 광고주가 눈으로 확인하는 예전 경로다 */
  const submitPlain = () => submitUnobserved(url);

  const onSubmit = async () => {
    if (!observable) return submitPlain();
    setResult(null);
    const outcome = await submit(url);
    if (outcome) setResult(toResult(t, outcome));
  };

  return (
    <Card className="border border-tide/25 p-5">
      <div className="text-[14px] font-bold text-tide">
        {reviewed ? P.reviewedTitle : P.directTitle}
      </div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
        {reviewed ? P.reviewedBody : P.directBody}
        {observable ? P.observable : null}
      </p>
      {/* 계정을 안 묶으면 "이 사람이 올렸다"를 말할 수 없다. 한 번만 하면 된다 */}
      {needsLink && wanted ? (
        <div className="mt-4 rounded-lg border border-lantern/30 bg-lantern/6 p-3">
          <div className="text-[12px] font-semibold text-fg">
            {P.needAccountTitle(platformName(t, wanted.platform))}
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            {P.needAccountBody}
          </p>
          <Link href="/me/profile" className="mt-2 inline-block text-[12px] text-tide underline-offset-2 hover:underline">
            {P.needAccountLink}
          </Link>
        </div>
      ) : null}

      <Input
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setResult(null);
        }}
        placeholder={wanted?.example ?? "https://…"}
        className="mt-4"
        inputMode="url"
      />

      {result?.kind === "error" ? (
        <p className="mt-3 text-[12px] text-alert">{result.message}</p>
      ) : null}

      {/* 규칙이 깨졌다. 무엇이 깨졌는지 보여주고 고칠 기회를 준다 — 반려가 아니다 */}
      {result?.kind === "failed" ? (
        <div className="mt-3 rounded-lg border border-alert/30 bg-alert/6 p-3">
          <div className="text-[12px] font-semibold text-alert">
            {P.mismatch}
          </div>
          <ul className="mt-2 space-y-1.5">
            {result.checks
              .filter((c) => c.state === "fail")
              .map((c) => (
                <CheckRow key={c.ruleId} check={c} />
              ))}
          </ul>
          <p className="mt-2 text-[11px] text-dim">
            {P.mismatchHint(result.author)}
          </p>
        </div>
      ) : null}

      {/* 관측 실패는 미달성이 아니다. 접수는 받고 광고주가 눈으로 확인한다 */}
      {result?.kind === "pending" ? (
        <div className="mt-3 rounded-lg border border-line bg-ink/40 p-3">
          <div className="text-[12px] text-fg">{P.unreadTitle}</div>
          <p className="mt-1 text-[11px] leading-relaxed text-dim">
            {result.reason}
            {P.unreadBody}
          </p>
          <Button size="sm" variant="outline" className="mt-2 w-full" onClick={submitPlain}>
            {P.submitPlain}
          </Button>
        </div>
      ) : null}

      <Button size="lg" className="mt-3 w-full" disabled={!url.trim() || busy} onClick={onSubmit}>
        {busy ? P.checking : observable ? P.verifyAndPay : P.sendUrl}
      </Button>
    </Card>
  );
}
