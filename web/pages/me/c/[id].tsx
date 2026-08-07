import Link from "next/link";
import {useRouter} from "next/router";
import {useMemo, useState} from "react";
import MeShell from "@/components/me/MeShell";
import StageSteps from "@/components/me/StageSteps";
import OnchainPanel from "@/components/me/OnchainPanel";
import {Button, Card, Input, Meter, Tag, Textarea, cx} from "@/components/ui";
import {bindPayoutAddress, bindReason} from "@/lib/creatorSession";
import {type Dict, useT} from "@/lib/i18n";
import {apiErrorText, gateLabel, ruleNoteText, termCopy} from "@/lib/i18n/format";
import {joinCampaign, observePost, requestPayout} from "@/remotes";
import type {ObserveResponse} from "@/remotes";
import {RULE_TONE} from "@/lib/core/labels";
import {checkBrief, useApp, useMe, useMyCampaign} from "@/lib/core/store";
import {amountText, resolveToken, won} from "@/lib/core/tokens";
import {safeHttpUrl, urlLabel} from "@/lib/core/url";
import type {MyCampaign, MyTermStat} from "@/lib/core/store";
import type {PayToken} from "@/lib/core/tokens";
import type {Campaign, RuleCheck, TermKind} from "@/lib/core/types";

/**
 * 광고 한 건을 크리에이터 눈으로 본 화면.
 *
 * 좌우로 나눈다: **왼쪽은 이 광고가 뭔지, 오른쪽은 지금 내가 할 일**이다.
 * 한 줄로 쌓아 두면 판단 재료(배경·금액·조건)와 행동(초안·주소 넣기)이 섞여서,
 * 참여를 고민하는 사람과 이미 참여한 사람이 같은 스크롤을 훑어야 한다.
 *
 * ⚠️ 모바일에서는 나뉘지 않는다(텔레그램 인앱이 기본이다). 그래서 DOM 순서는
 * 할 일이 먼저고, 넓어질 때만 `lg:order-*`로 왼쪽·오른쪽을 뒤집는다.
 * 순서를 바꾸면 폭 380px에서 할 일이 스크롤 아래로 밀린다.
 *
 * 스키마 문자열·가스·서명은 쓰지 않는다. 그걸 몰라도 돈은 들어온다. 예외는
 * `OnchainPanel` 하나 — 남이 검증할 수 있다는 게 이 서비스의 주장이라 그 근거는
 * 크리에이터에게도 열어 두되, 접어서 맨 아래에 둔다.
 */

/**
 * 무엇을 기준으로 정산되는지 — 데이터 소스를 사람 말로 옮긴다.
 *
 * `세요`(세다)를 쓰면 안 된다. `-세요` 존댓말 명령형으로 읽혀서
 * "주문 수로 세라"는 지시문이 된다. 무엇을 재는지 명사로 끝낸다.
 *
 * 같은 이유로 주어를 지우면 안 된다. `올리신 게시물을 직접 확인해요`는
 * 누가 확인하는지가 없어서 "네가 확인해라"로 읽힌다 — 세는 쪽은 NARU다.
 */

const TONE: Record<string, "good" | "bad" | "mock" | "neutral"> = {
  open: "neutral",
  joined: "mock",
  review: "neutral",
  rejected: "bad",
  approved: "mock",
  ready: "mock",
  posted: "neutral",
  earning: "good",
  done: "neutral",
};

/**
 * `무엇을 하면 얼마` — 한 줄.
 *
 * 항목 목록·금액 카드를 다 읽어야 알 수 있던 것을 문장 하나로 옮긴다.
 * 지어내지 않는다: 플랫폼은 참여 조건, 건수는 1인 상한, 금액은 단가 그대로다.
 *
 * `goalId`로 만들면 안 된다 — 체인 캠페인에서 실제로 엉뚱한 값(Web3 광고에 `뷰티`)이
 * 들어가 있었다. 여기 쓰는 값은 전부 체인에서 읽히는 것들이다.
 */
function whatToDo(t: Dict, c: Campaign, token: PayToken): string {
  const platform = c.eligibility.platform || "SNS";
  const post = c.terms.find((t) => t.kind === "post");
  if (post) {
    return t.me.campaign.whatToDo(
      platform,
      post.perPerson,
      termCopy(t, post.kind).unitLabel,
      amountText(post.unitPrice, token),
    );
  }
  /* 게시 항목이 없는 광고도 있다(유지·전환만). 그때는 첫 항목의 단가를 말한다 */
  const first = c.terms[0];
  if (!first) return "";
  const copy = termCopy(t, first.kind);
  return t.me.campaign.rate(copy.label, copy.unitLabel, amountText(first.unitPrice, token));
}

/** 초안 초기값 — 일부러 광고 표기를 빼 뒀다. 검수가 이걸 잡아낸다 */
function seedDraft(t: Dict, c: Campaign) {
  const d = t.me.campaign.draft;
  return d.seed(c.discountCode || d.seedCode, c.product || d.seedProduct);
}

/*
 * 아이콘만으로는 상태가 안 읽힌다. ✓ 와 ✕ 는 색이 빠지면 구분이 안 되고,
 * 색맹이거나 화면이 밝으면 목록 전체가 그냥 회색 줄로 보인다. 말로도 적는다.
 */
function CheckRow({check}: {check: RuleCheck}) {
  const t = useT();
  const icon = check.state === "pass" ? "✓" : check.state === "fail" ? "✕" : "◷";
  const tone =
    check.state === "pass" ? "text-tide" : check.state === "fail" ? "text-alert" : "text-dim";
  return (
    <li className="flex gap-2.5 text-[12px] leading-relaxed">
      <span className={cx("mt-px shrink-0 font-bold", tone)}>{icon}</span>
      <span className={check.state === "fail" ? "text-fg" : "text-muted"}>
        {check.text}
        <span className={cx("ml-1", tone)}>({t.me.campaign.checkState[check.state]})</span>
        {check.note ? <span className="ml-1 text-dim">· {ruleNoteText(t, check.note)}</span> : null}
      </span>
    </li>
  );
}

/* ─────────────────────── 지금 할 일 ─────────────────────── */

/** 초안을 쓰고 검수받는 곳. 처음 쓸 때와 되돌아왔을 때 같은 화면을 쓴다 */
function DraftPanel({row}: {row: MyCampaign}) {
  const t = useT();
  const D = t.me.campaign.draft;
  const {dispatch} = useApp();
  const c = row.campaign;
  const [draft, setDraft] = useState(() => row.submission?.body ?? seedDraft(t, c));

  const checks = useMemo(() => checkBrief(draft, c), [draft, c]);
  const failing = checks.filter((x) => x.state === "fail").length;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[14px] font-bold text-fg">{D.title}</span>
        {/*
          `자동 검수 통과`로 쓰지 않는다. 여기서 도는 건 기계 검사뿐이고 광고주 승인이
          남아 있다. 통과했다고 쓰면 이 버튼 다음에 오는 대기 화면이 배신으로 읽힌다.
        */}
        <Tag tone={failing ? "bad" : "good"}>
          {failing ? D.toFix(failing) : D.rulesPass}
        </Tag>
      </div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
        {D.lead}
      </p>

      {row.submission?.rejectReason ? (
        <div className="mt-4 rounded-xl border border-alert/30 bg-alert/6 p-3.5 text-[12px] leading-relaxed text-alert">
          {row.submission.rejectReason}
        </div>
      ) : null}

      <Textarea
        rows={9}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="mt-4 text-[13px]"
      />

      <ul className="mt-4 space-y-2 border-t border-line pt-4">
        {checks.map((x) => (
          <CheckRow key={x.ruleId} check={x} />
        ))}
      </ul>

      <Button
        size="lg"
        className="mt-5 w-full"
        disabled={failing > 0}
        onClick={() => dispatch({type: "SUBMIT_DRAFT", campaignId: c.id, body: draft})}
      >
        {failing > 0 ? D.fixFirst(failing) : D.submit}
      </Button>
    </Card>
  );
}

/** 어디에 올리는 광고인지에 맞춰 예시 주소를 바꾼다 */
const PLACEHOLDER: Record<string, string> = {
  Instagram: "https://instagram.com/p/…",
  TikTok: "https://tiktok.com/@…",
  X: "https://x.com/…",
  YouTube: "https://youtube.com/watch?v=…",
};

/**
 * 검수를 통과했다. 올리고 주소만 넣으면 된다.
 *
 * 주소를 넣으면 서버가 그 게시물을 실제로 읽고 규칙을 다시 돌린다 (`/api/observe`).
 * 통과하면 광고주를 기다리지 않고 그 자리에서 게시 대금이 들어온다.
 *
 * X만 읽을 수 있다. 다른 플랫폼은 아직 관측 경로가 없어서 예전처럼 광고주가
 * 눈으로 확인한다 — 못 하는 걸 하는 척하지 않는다 (UX.md §8.1).
 */
function PostPanel({campaign, reviewed}: {campaign: Campaign; reviewed: boolean}) {
  const t = useT();
  const P = t.me.campaign.post;
  const {dispatch} = useApp();
  const {me} = useMe();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  /** 관측 결과. 통과면 바로 정산되므로 여기 남아 있는 건 실패·보류뿐이다 */
  const [result, setResult] = useState<
    | null
    | {kind: "error"; message: string}
    | {kind: "failed"; checks: RuleCheck[]; author: string}
    | {kind: "pending"; reason: string}
  >(null);

  const platform = campaign.eligibility.platform;
  const observable = platform === "X";

  /** 관측 없이 넣는다. 광고주가 눈으로 확인하는 예전 경로다 */
  const submitPlain = () => dispatch({type: "SUBMIT_POST", campaignId: campaign.id, url: url.trim()});

  const submit = async () => {
    if (!observable) return submitPlain();

    setBusy(true);
    setResult(null);
    let data: ObserveResponse;
    try {
      data = await observePost(url.trim());
    } catch {
      /* 우리 서버에 닿지 못한 것이다. 크리에이터 잘못이 아니니 접수는 받는다 */
      setBusy(false);
      setResult({kind: "pending", reason: P.noServer});
      return;
    }
    setBusy(false);

    if (data.status === "error") return setResult({kind: "error", message: data.error});
    if (data.status === "deleted") {
      return setResult({kind: "error", message: P.noPost});
    }
    if (data.status !== "ok") {
      return setResult({
        kind: "pending",
        reason: "reason" in data ? (data.reason ?? P.cannotCheck) : P.cannotCheck,
      });
    }

    const o = data.observation;

    /*
     * 연결한 계정이 올린 글인가.
     * 이게 없으면 남의 글 주소를 넣어도 규칙만 맞으면 통과한다.
     */
    if (me?.xHandle && o.authorHandle.toLowerCase() !== me.xHandle.toLowerCase()) {
      return setResult({
        kind: "error",
        message: P.authorMismatch(o.authorHandle, me.xHandle),
      });
    }

    /* 초안 검수에 쓴 그 함수를 게시본에 다시 돌린다. 사전·사후가 같아야 말이 맞는다 */
    const checks = checkBrief(o.restored, campaign);
    const verified = checks.every((c) => c.state !== "fail");

    if (!verified) return setResult({kind: "failed", checks, author: o.authorHandle});

    /*
     * 온체인 캠페인이면 진짜로 지급한다.
     * 서버가 주소를 다시 관측하고, 어테스테이션을 발급하고, `pay()`를 부른다.
     * 크리에이터는 서명하지 않는다 — 지갑을 모르는 채로 돈을 받는 게 §6 철칙이다.
     * 실패해도 화면 정산은 그대로 간다. 이유는 광고주 화면에 남는다.
     */
    let payTx: string | undefined;
    if (campaign.onchainId != null && me) {
      /*
       * 받을 주소와 X 계정은 본문으로 보내지 않는다 — 서버가 세션에서 꺼낸다.
       * 보내면 아무 주소나 적어서 남의 성과를 가로챌 수 있다 (`/api/payout`).
       * 주소를 세션에 묶는 서명만 여기서 미리 해 둔다.
       */
      const bound = await bindPayoutAddress(me.id);
      if (!bound.ok) {
        setResult({kind: "error", message: bindReason(t, bound)});
        return;
      }
      if (me.address !== bound.address) {
        dispatch({type: "SET_CREATOR_ADDRESS", address: bound.address});
      }
      setBusy(true);
      try {
        /* 자격 값은 보내지 않는다 — 서버가 직접 읽는다 (`lib/server/qualification.ts`) */
        const paid = await requestPayout({
          url: url.trim(),
          campaignId: campaign.onchainId,
          termId: campaign.terms.findIndex((t) => t.kind === "post"),
          units: 1,
        });
        if (paid.status === "paid") payTx = paid.payTx;
        else if (paid.status === "failed" || paid.status === "error") {
          setResult({kind: "error", message: apiErrorText(t, paid, P.cannotCheck)});
        }
        else if (paid.status === "awaiting_approval") {
          setResult({
            kind: "error",
            message: P.awaitingApproval,
          });
        } else if (paid.status === "no_x_link") {
          setResult({
            kind: "error",
            message: P.noXLink,
          });
        }
      } catch {
        /* 온체인이 안 됐다고 화면 정산까지 막지 않는다 */
      }
      setBusy(false);
    }

    dispatch({
      type: "SUBMIT_POST",
      campaignId: campaign.id,
      url: url.trim(),
      payTx,
      observation: {
        postId: o.postId,
        authorHandle: o.authorHandle,
        text: o.restored,
        createdAt: o.createdAt,
        metrics: o.metrics,
        snapshotHash: o.snapshotHash,
        fetchedAt: o.fetchedAt,
        checks,
        verified: true,
      },
    });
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

      <Button size="lg" className="mt-3 w-full" disabled={!url.trim() || busy} onClick={submit}>
        {busy ? P.checking : observable ? P.verifyAndPay : P.sendUrl}
      </Button>
    </Card>
  );
}

/**
 * 이 **캠페인**에 대한 설명 — 왜 이 광고를 하고, 어떤 분을 찾나.
 *
 * ⚠️ 광고주 소개(`BrandCard`)와 한 카드에 담지 않는다. 뭐 하는 회사인지와 이번
 * 광고로 뭘 하려는지는 다른 이야기다. 섞어 놓으면 회사 소개를 캠페인 설명으로
 * 읽고, 이번에만 해당하는 요구를 회사 성격으로 읽는다.
 *
 * ⚠️ **판정 기준이 아니라고 못 박는다.** 대금은 `rules`로만 판정되는데(§8.1),
 * 이 글이 조건처럼 읽히면 지킬 수 없는 것을 지키라는 광고가 된다.
 *
 * 적지 않은 광고주도 많다(온체인 캠페인 대부분이 그렇다). 그때는 카드를 그리지
 * 않는다 — "배경 없음" 카드로 자리를 채우지 않는다.
 */
function CampaignAboutCard({campaign: c}: {campaign: Campaign}) {
  const A = useT().me.campaign.about;
  const why = c.why?.trim();
  const wanted = c.wanted?.trim();
  if (!why && !wanted) return null;

  return (
    <Card className="p-5">
      <div className="text-[14px] font-bold text-fg">{A.title}</div>
      <p className="mt-1 text-[11px] leading-relaxed text-dim">
        {A.lead}
      </p>
      <dl className="mt-4 space-y-4">
        {why ? (
          <div>
            <dt className="text-[12px] font-semibold text-muted">{A.why}</dt>
            {/* 줄바꿈을 그대로 살린다. 광고주는 여러 줄로 적는다 */}
            <dd className="mt-1 text-[13px] leading-relaxed whitespace-pre-line text-fg">{why}</dd>
          </div>
        ) : null}
        {wanted ? (
          <div>
            <dt className="text-[12px] font-semibold text-muted">{A.wanted}</dt>
            <dd className="mt-1 text-[13px] leading-relaxed whitespace-pre-line text-fg">
              {wanted}
            </dd>
          </div>
        ) : null}
      </dl>
    </Card>
  );
}

/**
 * **광고주**가 어떤 곳인지 — 캠페인이 아니라 회사 이야기다.
 *
 * 전에는 이 한 줄이 캠페인 제목 바로 위에 얹혀 있어서 캠페인 설명으로 읽혔다.
 * 회사 소개는 이번 광고와 상관없이 계속 같은 값이라, 캠페인 이야기와 섞이면
 * 둘 다 흐려진다.
 *
 * 이름은 여기 다시 적는다 — 머리글에도 있지만, 카드만 떼어 봐도 누구 이야기인지
 * 알 수 있어야 한다.
 */
function BrandCard({campaign: c}: {campaign: Campaign}) {
  const B = useT().me.campaign.brand;
  const about = c.about?.trim();
  /* 광고주가 적은 주소다. 검사를 통과한 것만 링크가 된다 (`lib/core/url.ts`) */
  const site = safeHttpUrl(c.site);

  return (
    <Card className="p-5">
      <div className="text-[11px] text-dim">{B.label}</div>
      <div className="mt-0.5 text-[15px] font-bold text-fg">{c.brand}</div>
      {about ? (
        <p className="mt-2 text-[13px] leading-relaxed whitespace-pre-line text-muted">{about}</p>
      ) : (
        /* 소개를 안 적은 광고주도 많다. 빈 카드로 두지 않고 그 사실을 적는다 */
        <p className="mt-2 text-[12px] leading-relaxed text-dim">
          {B.noAbout}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line pt-3.5 text-[12px]">
        {site ? (
          <a
            href={site}
            target="_blank"
            rel="noreferrer noopener"
            className="text-tide underline-offset-2 hover:underline"
          >
            {urlLabel(site)} ↗
          </a>
        ) : null}
        <Link
          href={`/me/find?brand=${encodeURIComponent(c.brand)}`}
          className="text-muted hover:text-tide"
        >
          {B.others}
        </Link>
      </div>
    </Card>
  );
}

function WaitPanel({title, body}: {title: string; body: string}) {
  return (
    <Card className="p-5">
      <div className="text-[14px] font-bold text-fg">{title}</div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{body}</p>
    </Card>
  );
}

function JoinPanel({row}: {row: MyCampaign}) {
  const t = useT();
  const J = t.me.campaign.join;
  const {dispatch} = useApp();
  const {me} = useMe();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const ok = row.eligibility.ok;
  const c = row.campaign;

  /*
   * 참여를 누르면 그 자리에서 체인에 올린다.
   *
   * 전에는 지급할 때가 되어서야 `joinCampaign`이 나갔다. 그래서 광고주가
   * "지금 몇 명이 잡았나"를 체인에서 볼 수 없었다 (TODO §2.3).
   *
   * 온체인 등록이 실패해도 화면 참여는 시킨다. 게시물을 낼 때 서버가 한 번 더
   * 시도하므로 막히지 않는다 — 대신 왜 안 됐는지는 적어 준다.
   */
  const join = async () => {
    if (!me) return;
    setBusy(true);
    setNote(null);

    if (c.onchainId != null) {
      /* 대금 받을 지갑이 없으면 참여를 체인에 기록할 수 없다. 이유를 적고 멈춘다 */
      const bound = await bindPayoutAddress(me.id);
      if (!bound.ok) {
        setBusy(false);
        setNote(bindReason(t, bound));
        return;
      }
      if (me.address !== bound.address) {
        dispatch({type: "SET_CREATOR_ADDRESS", address: bound.address});
      }
      try {
        /* 자격 값은 보내지 않는다 — 서버가 직접 읽는다 (`lib/server/qualification.ts`) */
        const body = await joinCampaign(c.onchainId);
        /*
         * 조건으로 걸린 값을 확인할 수단이 없으면 서버가 서명을 거절한다.
         * 확인하지 않은 값을 확인했다고 선언하지 않기 때문이다 — 참여도 여기서 멈춘다.
         * 화면 참여만 시켜 두면 나중에 지급에서 막혀 헛일이 된다.
         */
        if (body.status === "unverifiable") {
          setBusy(false);
          /* 항목 이름은 서버가 아니라 여기서 붙인다 — 서버는 읽는 언어를 모른다 */
          setNote(
            body.code === "unverifiable_other"
              ? t.errors.unverifiable_other(body.fields.map((f) => gateLabel(t, f)).join(" · "))
              : apiErrorText(t, body),
          );
          return;
        }
        if (body.status === "failed") setNote(apiErrorText(t, body));
      } catch {
        /* 서버에 못 붙어도 화면 참여는 시킨다 */
      }
    }

    setBusy(false);
    dispatch({type: "JOIN", campaignId: c.id});
  };

  return (
    <Card className="p-5">
      <div className="text-[14px] font-bold text-fg">{J.title}</div>
      <ul className="mt-3 space-y-2.5">
        {row.eligibility.checks.map((x) => (
          <li key={x.label} className="flex items-center justify-between gap-3 text-[12px]">
            <span className="text-muted">{x.label}</span>
            <span className={cx("tnum flex items-center gap-1.5", x.ok ? "text-tide" : "text-alert")}>
              {x.value} <span className="font-bold">{x.ok ? "✓" : "✕"}</span>
            </span>
          </li>
        ))}
      </ul>
      {note ? (
        <p className="mt-4 rounded-lg border border-lantern/30 bg-lantern/6 p-3 text-[11px] leading-relaxed text-muted">
          {note}
        </p>
      ) : null}
      <Button size="lg" className="mt-5 w-full" disabled={!ok || busy} onClick={join}>
        {!ok ? J.blocked : busy ? J.busy : J.cta}
      </Button>
    </Card>
  );
}

function Action({row}: {row: MyCampaign}) {
  const C = useT().me.campaign;
  if (!row.joined) return <JoinPanel row={row} />;

  switch (row.stage) {
    case "joined":
    case "rejected":
      return <DraftPanel row={row} />;
    case "review":
      return (
        <WaitPanel
          title={C.waitReview.title}
          body={C.waitReview.body}
        />
      );
    case "approved":
    case "ready":
      /* `ready` 는 검수를 안 거는 광고다. 같은 칸을 쓰고 머리글만 다르다 */
      return <PostPanel campaign={row.campaign} reviewed={row.stage === "approved"} />;
    case "posted":
      return (
        <WaitPanel
          title={C.waitPosted.title}
          /* 주소는 페이지 맨 아래 `올린 게시물` 카드가 이미 보여준다. 여기서 또 적지 않는다 */
          body={C.waitPosted.body}
        />
      );
    default:
      return null;
  }
}

/* ─────────────────────── 지급 항목 ─────────────────────── */

function TermRow({stat, token}: {stat: MyTermStat; token: PayToken}) {
  const t = useT();
  const C = t.me.campaign;
  const {term} = stat;
  const copy = termCopy(t, term.kind);
  const poolLeft = Math.max(0, term.budget - term.spent);

  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-fg">{copy.label}</span>
        <span className="tnum text-[13px] font-semibold text-fg">
          {/* 목록·홈과 같은 표기로 맞춘다. `/건`은 단위 기호처럼 보인다 */}
          <span className="text-[11px] font-normal text-dim">{C.terms.perUnit(copy.unitLabel)}</span>
          {amountText(term.unitPrice, token)}
        </span>
      </div>

      {/* 유지 항목은 남은 날짜가 전부다 */}
      {stat.retention ? (
        <>
          <div className="mt-2">
            <Meter value={stat.retention.passed} max={stat.retention.needed} />
          </div>
          <p className="mt-2 text-[11px] text-dim">
            {stat.myUnits > 0
              ? C.terms.received(amountText(stat.myAmount, token))
              : stat.retention.passed > 0
                ? C.terms.retentionProgress(
                    stat.retention.needed,
                    stat.retention.passed,
                    stat.retention.needed - stat.retention.passed,
                  )
                : C.terms.retentionStart(stat.retention.needed)}
          </p>
        </>
      ) : stat.fixed ? (
        <p className="mt-2 text-[11px] text-dim">
          {stat.myUnits > 0 ? (
            <span className="font-semibold text-tide">
              {C.terms.received(amountText(stat.myAmount, token))}
            </span>
          ) : (
            C.terms.fixedPending
          )}
        </p>
      ) : (
        <>
          <div className="mt-2">
            <Meter value={term.spent} max={term.budget} />
          </div>
          <p className="mt-2 text-[11px] text-dim">
            {stat.myUnits > 0 ? (
              <>
                <span className="font-semibold text-tide">
                  {C.terms.confirmed(
                    stat.myUnits,
                    copy.unitLabel,
                    amountText(stat.myAmount, token),
                  )}
                </span>
                <span> · </span>
              </>
            ) : null}
            {C.terms.poolLeft(amountText(poolLeft, token))}
          </p>
        </>
      )}

      <p className="mt-1.5 text-[11px] text-dim">{C.how[term.kind]}</p>
    </div>
  );
}

/* ─────────────────────── 페이지 ─────────────────────── */

export default function MyCampaignPage() {
  const t = useT();
  const C = t.me.campaign;
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";
  const {ready, chainLoaded} = useApp();
  const {me} = useMe();
  const row = useMyCampaign(id);

  /* router.query는 첫 페인트에 비어 있다. 그때 "없는 광고"를 띄우면 안 된다 */
  if (!ready || !router.isReady) return <MeShell>{null}</MeShell>;
  /*
   * 체인 캠페인 주소로 바로 들어온 경우(랜딩에서 광고를 누르고 로그인한 사람이
   * 그렇다) 목록이 도착하기 전까지는 "없는 광고"가 아니라 아직 모르는 것이다.
   */
  if (!row && !chainLoaded && id.startsWith("chain_")) return <MeShell>{null}</MeShell>;

  if (!row) {
    return (
      <MeShell title={C.notFound} back={{href: "/me", label: C.backJoined}}>
        <Card className="p-8 text-center text-[13px] text-muted">{C.notFoundBody}</Card>
      </MeShell>
    );
  }

  const c = row.campaign;
  /* 컨트랙트가 세는 단위. 원화는 예치 시점 기준값으로 환산한 표시다 */
  const token = resolveToken(c.token, c.tokenRate);

  /*
   * 돌아갈 곳은 들어온 곳에 맞춘다.
   * 참여 전이면 `/me`에 이 광고가 없어서, "내가 참여중인 광고"로 보내면 빈손으로 돌아간다.
   */
  const back = row.joined
    ? {href: "/me", label: C.backJoined}
    : {href: "/me/find", label: C.backFind};

  return (
    <MeShell back={back}>
      {/*
        머리글은 **캠페인**만 말한다: 누구의 광고인지 · 제목 · 무엇을 하면 얼마.

        광고주 소개는 아래 `BrandCard`로 내렸다. 여기 한 줄로 얹어 두면 캠페인 제목
        바로 위에 붙어서 캠페인 설명으로 읽힌다 — 회사 소개와 이번 광고 이야기는
        다른 것이다. 이름만 남긴다 (누구 광고인지는 제목보다 먼저 알아야 한다).
      */}
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-[15px] font-bold text-fg">{c.brand}</span>
        {c.product && c.product !== c.brand ? (
          <span className="text-[12px] text-dim">{c.product}</span>
        ) : null}
        <Tag tone={TONE[row.stage]}>{row.stageLabel}</Tag>
      </div>

      <h1 className="mt-1.5 text-[22px] leading-snug font-bold tracking-tight">{c.title}</h1>

      {/*
        무엇을 하면 얼마인지 한 줄. 이 화면에서 제일 먼저 읽혀야 하는 문장이다.
        전에는 금액 카드에 숫자 넷과 단계 막대가 먼저 오고, 정작 할 일은
        스크롤 아래에 있었다.
      */}
      <p className="mt-2 text-[14px] leading-relaxed text-fg">
        {whatToDo(t, c, token)}
        {/*
          성과분에 단가가 없었다. `1,000,000 안에서 더`는 그 예산이 크다는 것만 알려주고
          내가 한 건 만들면 얼마인지는 안 알려준다. 결정에 쓰이는 숫자는 단가다.
        */}
        {row.pool > 0 ? (
          <span className="text-muted">
            {" · "}
            {row.terms
              .filter((t) => !t.fixed)
              .map((x) => {
                const copy = termCopy(t, x.term.kind);
                return C.rate(copy.label, copy.unitLabel, amountText(x.term.unitPrice, token));
              })
              .join(" · ")}{" "}
            {C.poolLeft(amountText(row.pool, token))}
          </span>
        ) : null}
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-dim">
        <li>{c.eligibility.platform}</li>
        {c.eligibility.category ? <li>{c.eligibility.category}</li> : null}
        {c.eligibility.minFollowers > 0 ? (
          <li>{C.minFollowers(c.eligibility.minFollowers.toLocaleString("en-US"))}</li>
        ) : null}
        <li>
          {C.seats(c.seats, row.peers)}
        </li>
      </ul>

      {/*
        왼쪽 = 이 광고가 뭔지, 오른쪽 = 지금 할 일. 넓은 화면은 항상 이 배치다.

        모바일에서는 한 줄로 쌓이므로 순서를 참여 여부로 가른다:
        - 참여 전 → 설명이 먼저. 아직 무슨 광고인지 모르는 사람에게 `참여하기`를
          먼저 들이밀면 판단할 재료 없이 버튼만 보게 된다. 광고주 소개를 머리글에서
          카드로 내렸기 때문에 더 그렇다
        - 참여 후 → 할 일이 먼저. 설명은 이미 읽었고 지금 궁금한 건 내 차례다

        `items-start` — 두 열 높이가 다르다. 안 주면 짧은 쪽 카드가 늘어난다.
      */}
      <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">
        <div className={cx("space-y-4 lg:order-2", row.joined ? "order-1" : "order-2")}>
          <Action row={row} />

          {/* 올린 게시물 — 내 행동의 결과라 할 일 옆에 둔다 */}
          {row.submission?.postUrl ? (
            <a
              href={row.submission.postUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-5 py-4 transition-colors hover:border-fg/25"
            >
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-fg">{C.postedTitle}</div>
                <div className="truncate text-[11px] text-dim">{row.submission.postUrl}</div>
              </div>
              <span className="shrink-0 text-[12px] text-dim">{C.open}</span>
            </a>
          ) : null}
        </div>

        <div className={cx("space-y-4 lg:order-1", row.joined ? "order-2" : "order-1")}>
          {/* 이 광고 이야기 → 광고주 이야기. 페이지의 주인공이 캠페인이라 그 순서다 */}
          <CampaignAboutCard campaign={c} />
          <BrandCard campaign={c} />

          {/* 내 상태와 내 대금 */}
          <Card className="p-5">
            {/*
              참여 전에는 내 실적이 없다. 받은 금액 자리에 0을 두 개 세우지 않는다.

              ⚠️ 22px은 셸이 5xl(1024px)이라 들어가는 크기다. 3xl일 때는 열이
              356px밖에 안 돼서 `1,272,000 KRWx`가 두 줄로 접혔다 — 금액이 두 줄이면
              금액으로 안 읽힌다. 셸 폭을 줄이면 여기도 같이 줄여야 한다.
            */}
            <div className="grid grid-cols-2 gap-4">
              {row.joined ? (
                <div>
                  <div className="text-[11px] text-dim">{C.earned}</div>
                  <div className="tnum mt-0.5 text-[22px] font-bold text-tide">
                    {amountText(row.earned, token)}
                  </div>
                </div>
              ) : (
                <div>
                  {/* 이건 내 몫이 아니라 여럿이 나눠 갖는 예산이다. 라벨에서 그걸 말한다 */}
                  <div className="text-[11px] text-dim">{C.pool}</div>
                  <div className="tnum mt-0.5 text-[22px] font-bold text-fg">
                    {amountText(row.pool, token)}
                  </div>
                </div>
              )}
              <div>
                <div className="text-[11px] text-dim">
                  {row.joined ? C.guaranteedJoined : C.guaranteedOpen}
                </div>
                <div
                  className={cx(
                    "tnum mt-0.5 text-[22px] font-bold",
                    row.joined ? "text-fg" : "text-tide",
                  )}
                >
                  {amountText(row.guaranteed, token)}
                </div>
              </div>
            </div>

            <div className="mt-5 border-t border-line pt-4">
              <StageSteps stage={row.stage} hasReview={row.hasReview} />
            </div>

            {/* 모집 인원은 헤더 줄에 이미 있다. 여기서는 남은 기간만 말한다 */}
            <div className="mt-4 text-[11px] text-dim">
              {c.status === "closed"
                ? C.closed
                : row.daysLeft > 0
                  ? C.dday(row.daysLeft)
                  : C.recruitClosed}
            </div>
          </Card>

          {/* 지급 항목 */}
          <Card className="divide-y divide-line">
            <div className="px-5 py-3.5">
              <div className="text-[14px] font-bold text-fg">{C.terms.title}</div>
              {/* §8.1.1 — 조건에 쓰는 동사는 `고정되다`다. 돈이 아니라 해시다 */}
              <p className="mt-1 text-[11px] leading-relaxed text-dim">
                {C.terms.lead}
              </p>
            </div>
            {row.terms.map((t) => (
              <TermRow key={t.term.id} stat={t} token={token} />
            ))}
          </Card>
        </div>
      </div>

      {/*
        콘텐츠 작성 규칙 — 좌우 아래에 전체 폭으로 깐다.
        판단(왼쪽)에도 행동(오른쪽)에도 걸리는 내용이라 한쪽에 넣으면 다른 쪽에서 놓친다.
      */}
      <Card className="mt-4 p-5">
        <div className="text-[14px] font-bold text-fg">{C.rules.title}</div>
        {/*
          "모두 지켜야 승인된다"로만 쓰면 이 목록이 조건표가 되고, 우리가 파는 보증이
          사라진다. 목록 밖의 이유로는 못 자른다는 게 이 제품의 약속이다. 둘 다 적는다.
        */}
        <p className="mt-1 text-[11px] leading-relaxed text-dim">
          {C.rules.lead}
        </p>
        {/* 넓은 화면에서 한 줄에 하나씩 쌓으면 오른쪽이 통째로 빈다 */}
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {c.rules.map((r) => (
            <li key={r.id} className="flex items-start gap-2.5 text-[12px] leading-relaxed">
              {/* 라벨·색은 `lib/core/labels.ts` 한 곳에서 정한다. 여기서 또 쓰면 광고주 화면과 갈린다 */}
              <Tag tone={RULE_TONE[r.kind]}>{t.common.rule[r.kind]}</Tag>
              <span className="text-muted">{r.text}</span>
            </li>
          ))}
        </ul>
      </Card>

      {/*
        체인에서 읽은 숫자 — 맨 아래에 접어 둔다.
        검증 근거라 지우지 않지만, 참여를 결정하는 데 쓰이지 않으므로 할 일을 밀어내면 안 된다.
      */}
      <OnchainPanel campaign={c} me={me} />
    </MeShell>
  );
}
