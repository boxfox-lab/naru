import Link from "next/link";
import {useState} from "react";
import {Button, Card, Input} from "@/components/ui";
import CheckRow from "./CheckRow";
import {usePostSubmission} from "@/hooks/usePostSubmission";
import {bindReason} from "@/lib/identity/creatorSession";
import type {PostOutcome} from "@/lib/flows/postSubmission";
import {useMe} from "@/lib/core/store";
import type {Campaign, RuleCheck} from "@/lib/core/types";
import {type Dict, useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";

/** 어디에 올리는 광고인지에 맞춰 예시 주소를 바꾼다 */
const PLACEHOLDER: Record<string, string> = {
  Instagram: "https://instagram.com/p/…",
  TikTok: "https://tiktok.com/@…",
  X: "https://x.com/…",
  YouTube: "https://youtube.com/watch?v=…",
};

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
 * X만 읽을 수 있다. 다른 플랫폼은 아직 관측 경로가 없어서 예전처럼 광고주가
 * 눈으로 확인한다 — 못 하는 걸 하는 척하지 않는다 (UX.md §8.1).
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
          : n.code === "noXLink"
            ? P.noXLink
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
    case "serverError":
      return {kind: "error", message: outcome.reason};
    case "authorMismatch":
      return {kind: "error", message: P.authorMismatch(outcome.author, outcome.mine)};
    case "bindFailed":
      return {kind: "error", message: bindReason(t, outcome.bind)};
    case "rulesFailed":
      return {kind: "failed", checks: outcome.checks, author: outcome.author};
  }
}

export default function PostPanel({campaign, reviewed}: {campaign: Campaign; reviewed: boolean}) {
  const t = useT();
  const P = t.me.campaign.post;
  const {me} = useMe();
  const {busy, submit, submitUnobserved} = usePostSubmission(campaign);
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<PanelResult | null>(null);

  const platform = campaign.eligibility.platform;
  const observable = platform === "X";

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
      {observable && !me?.xHandle ? (
        <div className="mt-4 rounded-lg border border-lantern/30 bg-lantern/6 p-3">
          <div className="text-[12px] font-semibold text-fg">{P.needXTitle}</div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            {P.needXBody}
          </p>
          <Link href="/me/profile" className="mt-2 inline-block text-[12px] text-tide underline-offset-2 hover:underline">
            {P.needXLink}
          </Link>
        </div>
      ) : null}

      <Input
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setResult(null);
        }}
        placeholder={PLACEHOLDER[platform] ?? "https://…"}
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
