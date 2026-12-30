import Link from "next/link";
import {createContext, useContext, useEffect, useRef, useState} from "react";
import {cx} from "@/components/ui";
import {isV2} from "@/lib/chain";
import {chainAddressUrl, evmChain} from "@/lib/chain/evmChains";
import {ensureWalletProvider} from "@/lib/chain/walletConnect";
import {chainText, localText, missionGuide, type PartnerMissionGuide} from "@/lib/core/partnerPages";
import {dailyKey, draftTextIndex, draftTexts, enforcedRules, engageTarget, missionTitle, missionWindow, replyTarget, tweetDraft} from "@/lib/core/mission";
import {campaignEnd} from "@/lib/core/seasonStats";
import {submissionMessage, type SubmissionRow} from "@/lib/core/submission";
import {formatUnits, resolveToken} from "@/lib/core/tokens";
import type {Mission} from "@/lib/core/types";
import {useLocale, useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {safeHttpUrl} from "@/lib/utils/url";
import {
  claimFarcasterMission,
  claimDailyMission,
  claimConnectMission, claimDelegatedMission,
  claimHoldMission,
  claimQuizMission,
  claimTelegram,
  claimTxMission,
  joinCampaign,
  linkTelegram,
  readMissionSubmissions,
  requestPayout,
  submitMissionWork,
  type MissionStatusResponse,
} from "@/remotes";
import {Glyph, MissionIcon} from "./MissionIcon";
import {daysUntil, kstClosesLabel, missionKey, missionState, seasonLabel, slotsLeft, type MissionRef, type MissionState} from "./missionState";
import {LoginButton} from "./ProjectSide";
import {TelegramLogin, telegramLoginReady} from "./TelegramLogin";
import {useRouter} from "next/router";
import {NaruMark} from "@/components/NaruMark";

/**
 * 미션 모달 — 카드를 누르면 뜬다 (`?m=<캠페인>-<항목>` · SCREENS-MISSION.md §1 · 피그마 `📱 미션 상세 v2`).
 * 데스크톱은 가운데 모달, 모바일은 아래에서 올라오는 시트다. 내용 순서는 같다.
 *
 * 골격: 머리(아이콘 · 프로젝트 · 이름) → 보상 · 칩 → [막힌 이유 띠] → 템플릿별 본문 → 아래 버튼.
 * 막힌 이유(로그인 전 · 시즌 참여 전 · 소진)가 있으면 본문은 그대로 보이고 아래 버튼만 그 이유의 버튼으로 바뀐다 —
 * 무엇을 하게 될지 먼저 보여 주려고.
 *
 * 브라우저에 남기는 건 **편의**뿐이다: 제출한 글 주소(게시 유지 보너스 때 다시 안 붙여 넣게).
 * 판정 근거가 아니다 — 서버가 체인으로 다시 본다.
 */

export interface Viewer {
  status: MissionStatusResponse | null;
  /** 지갑 세션의 X 핸들 (체인 신원). 없으면 초대 링크를 못 만든다 */
  xHandle: string | null;
  /** 초대 링크로 들어왔으면 그 사람 핸들 */
  inviter: string | null;
  slug: string;
  projectName: string;
  /** 행동 직후 다시 읽기. 방금 한 항목을 알려 주면 그 항목만 체인에서 다시 읽는다 (나머지는 색인기) */
  refresh: (focus?: {campaignId: number; termId?: number}) => void;
  /** 다른 미션 모달로 (null 이면 닫기) */
  open: (key: string | null) => void;
}

const postKey = (campaignId: number, termId: number) => `naru:post:${campaignId}:${termId}`;
const store = {
  get(key: string): string {
    try {
      return localStorage.getItem(key) ?? "";
    } catch {
      return "";
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* 사생활 보호 모드 — 편의를 못 줄 뿐이다 */
    }
  },
};

/** 초대 링크. 핸들이 곧 초대 기록의 근거라(피초대자 글의 @태그) 링크에도 핸들을 쓴다 */
const inviteLink = (viewer: Viewer) => `${typeof window === "undefined" ? "" : window.location.origin}/${viewer.slug}?ref=${viewer.xHandle}`;

/** 금액을 숫자 · 단위로 나눈다 — 큰 숫자 옆에 단위를 작게 붙인다 */
export function splitAmount(krw: number, ref: MissionRef) {
  const token = resolveToken(ref.campaign.token, ref.campaign.tokenRate);
  const text = formatUnits(krw, token);
  const unit = ` ${token.symbol}`;
  return text.endsWith(unit) ? {num: text.slice(0, -unit.length), unit: token.symbol} : {num: text, unit: ""};
}

/* ───────────────────────────── 막힌 이유 ───────────────────────────── */

/** 아래 버튼 자리 — 막힌 이유가 있으면 그 버튼이 대신 선다. 입력칸도 잠근다 */
const GateCtx = createContext<{gate: React.ReactNode | null}>({gate: null});

function Foot({children}: {children: React.ReactNode}) {
  const {gate} = useContext(GateCtx);
  return <div className="sticky bottom-0 mt-6 flex items-center gap-3 border-t border-line-soft bg-surface px-6 py-4 sm:px-7">{gate ?? children}</div>;
}

const useLocked = () => useContext(GateCtx).gate !== null;

/* ───────────────────────────── 조각 ───────────────────────────── */

const PRIMARY = "inline-flex h-12 grow items-center justify-center gap-2 rounded-full bg-acc px-7 text-[15px] font-bold text-white transition-colors hover:bg-acc-deep disabled:bg-surface-2 disabled:text-dim";
const SOFT = "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-surface-2 px-6 text-[14px] font-bold text-fg transition-colors hover:bg-fg/10 disabled:opacity-40";
const GHOST = "inline-flex h-12 items-center justify-center gap-1.5 px-3 text-[14px] font-bold text-fg hover:text-acc-deep";

function Chip({tone = "neutral", dot, children}: {tone?: "neutral" | "good" | "warn" | "info" | "bad"; dot?: boolean; children: React.ReactNode}) {
  const color = {
    neutral: "bg-surface-2 text-muted",
    good: "bg-tide/10 text-tide",
    warn: "bg-acc-weak text-acc-deep",
    info: "bg-[#e6eefe] text-[#2f5fd0]",
    bad: "bg-alert/10 text-alert",
  }[tone];
  return (
    <span className={cx("inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-bold whitespace-nowrap", color)}>
      {dot ? <span className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

function Section({title, hint, children}: {title: string; hint?: React.ReactNode; children: React.ReactNode}) {
  return (
    <section className="mt-7 px-6 sm:px-7">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-bold text-fg">{title}</h3>
        {hint ? <span className="text-[12px] text-dim">{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** 접는 섹션 — 기준처럼 한 번 보면 되는 정보. 머리를 누르면 펼친다 (2026-11-01: 미션 창에 정보가 많다) */
function Fold({title, hint, open = false, children}: {title: string; hint?: React.ReactNode; open?: boolean; children: React.ReactNode}) {
  return (
    <details className="group mt-7 px-6 sm:px-7" open={open}>
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <h3 className="text-[15px] font-bold text-fg">{title}</h3>
        <span className="flex items-center gap-1.5 text-[12px] text-dim">
          {hint}
          <svg viewBox="0 0 16 16" className="size-3.5 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
            <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

/** 정보 묶음 — 눌린 바탕 하나에 라벨/값 행을 쌓는다 (DESIGN-SYSTEM.md 패턴) */
function InfoRows({rows, tone = "neutral"}: {rows: [string, React.ReactNode][]; tone?: "neutral" | "bad"}) {
  return (
    <dl className={cx("space-y-3 rounded-[18px] px-4 py-4", tone === "bad" ? "bg-alert/8" : "bg-surface-2")}>
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between gap-4 text-[13px]">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 truncate text-right font-bold text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 결과 한 줄 — 무엇이 · 왜 · 어떻게 (SCREENS-MISSION.md §5) */
function Note({note}: {note: {ok: boolean; text: string} | null}) {
  if (!note) return null;
  return (
    <p role={note.ok ? "status" : "alert"} className={cx("mt-2.5 flex items-start gap-1.5 text-[13px] leading-snug", note.ok ? "text-tide" : "text-alert")}>
      <Glyph name={note.ok ? "check" : "alert"} className="mt-px" />
      {note.text}
    </p>
  );
}

function Band({title, lead, icon, tone = "acc"}: {title: string; lead?: string; icon?: "lock"; tone?: "acc" | "mute"}) {
  return (
    <div className={cx("mx-6 mt-6 flex gap-3 rounded-[18px] px-4 py-3.5 sm:mx-7", tone === "mute" ? "bg-surface-2" : "bg-acc-weak")}>
      {icon ? <Glyph name={icon} className={cx("mt-0.5 size-[18px] shrink-0", tone === "mute" ? "text-muted" : "text-acc-deep")} /> : null}
      <div className="min-w-0">
        <p className="text-[14px] font-bold text-fg">{title}</p>
        {lead ? <p className="mt-0.5 text-[13px] text-muted">{lead}</p> : null}
      </div>
    </div>
  );
}

function Steps({steps}: {steps: {title: string; lead?: React.ReactNode; done?: boolean; children?: React.ReactNode}[]}) {
  return (
    <ol className="space-y-4">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-3">
          <span className={cx("flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold", s.done ? "bg-tide/12 text-tide" : "bg-surface-2 text-muted")}>
            {s.done ? <Glyph name="check" className="size-3.5" /> : i + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold text-fg">{s.title}</p>
            {s.lead ? <p className="mt-0.5 text-[13px] text-muted">{s.lead}</p> : null}
            {s.children}
          </div>
        </li>
      ))}
    </ol>
  );
}

function OutLink({href, children, className = GHOST}: {href: string; children: React.ReactNode; className?: string}) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children}
      <Glyph name="external" className="size-3.5" />
    </a>
  );
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement> & {invalid?: boolean}) {
  const locked = useLocked();
  const {invalid, className, ...rest} = props;
  return (
    /* 공용 `Input` 은 테두리 · 바탕이 박혀 있어 빨간 상태와 부딪힌다 — 모달 칸은 눌린 바탕이 기본이다 */
    <input
      {...rest}
      disabled={locked || rest.disabled}
      aria-invalid={invalid || undefined}
      className={cx("w-full rounded-[14px] border px-4 py-3 font-mono text-base text-fg outline-none transition-colors sm:text-[13px] disabled:opacity-50", invalid ? "border-alert/40 bg-alert/8 focus:border-alert" : "border-transparent bg-surface-2 focus:border-acc", className)}
    />
  );
}

/* ───────────────────────────── 모달 ───────────────────────────── */

export function MissionModal({mission: ref, viewer, next}: {mission: MissionRef; viewer: Viewer; next: MissionRef | null}) {
  const t = useT();
  const locale = useLocale();
  const P = t.project;
  const M = P.modal;
  const close = () => viewer.open(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    /* 모달 상자에 포커스 — 닫기 버튼에 두면 열자마자 포커스 테두리가 뜬다. Tab 은 그다음부터 상자 안을 돈다 */
    boxRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {campaign, term, termId} = ref;
  const mission = term.mission!;
  const st = viewer.status;
  const state = missionState(ref, st, viewer.xHandle);
  const mine = st?.session ? st.campaigns?.[campaign.onchainId!] : undefined;
  const {num, unit} = splitAmount(term.unitPrice, ref);
  const name = mission.template === "referral" && campaign.terms[mission.params.source as number]?.mission?.template === "keep_post" ? P.referralKeep.title : (missionTitle(mission, locale) ?? P.template[mission.template]);
  const season = seasonLabel(campaign, viewer.projectName, locale, P.page.seasonLabel);
  const done = state.kind === "done";

  /* 막힌 이유 — 상태를 아직 못 읽었으면(null) 아무 버튼도 세우지 않는다 */
  const joinTerm = campaign.terms.find((x) => x.mission?.template === "join");
  let gate: React.ReactNode | null = null;
  if (!done) {
    if (st === null) gate = <button className={PRIMARY} disabled>…</button>;
    else if (!st.session) {
      gate = <LoginButton viewer={viewer} label={P.act.login} className={PRIMARY} />;
    } else if (mission.template !== "join" && mine?.joined === false) {
      gate = <JoinButton id={campaign.onchainId!} viewer={viewer} />;
    } else if (state.kind === "exhausted") {
      gate = <button className={PRIMARY} disabled>{P.page.chip.exhausted}</button>;
    } else if (state.kind === "ended") {
      gate = <button className={PRIMARY} disabled>{P.page.chip.ended}</button>;
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="mission-title">
      <button aria-label={M.close} tabIndex={-1} className="absolute inset-0 cursor-default bg-fg/35 backdrop-blur-[2px]" onClick={close} />
      <div ref={boxRef} tabIndex={-1} className="rise relative flex max-h-[92vh] outline-none w-full flex-col overflow-y-auto rounded-t-[28px] bg-surface shadow-[0_24px_64px_-16px_rgba(13,40,24,0.35)] sm:max-h-[calc(100vh-96px)] sm:w-[600px] sm:rounded-[28px]">
        <button onClick={close} aria-label={M.close} className="absolute top-5 right-5 z-10 flex size-9 items-center justify-center rounded-full bg-surface-2 text-muted hover:text-fg">
          <Glyph name="close" />
        </button>

        <header className="px-6 pt-7 sm:px-7">
          <div className="flex items-center gap-3.5 pr-12">
            <MissionIcon template={mission.template} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-[12px] text-dim">
                {viewer.projectName}
                {season ? ` · ${season}` : ""}
              </p>
              <h2 id="mission-title" className="text-[22px] leading-tight font-bold text-fg">
                {name}
              </h2>
            </div>
          </div>
          <p className="mt-5 flex items-baseline gap-2">
            <span className={cx("tnum text-[40px] leading-none font-bold tracking-tight", done ? "text-tide" : "text-acc-deep")}>+{num}</span>
            <span className="text-[14px] font-bold text-dim">
              {unit}
              {mission.template === "referral" ? ` · ${M.perFriend}` : ""}
            </span>
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <StateChip state={state} />
            {/* 1인 N회 — 진행·초대 칩이 이미 횟수를 말하면 생략한다 (🖥 v2: 1/3 적립 옆엔 1인 N회를 또 안 둔다) */}
            {mission.template !== "referral" && !done && state.kind !== "progress" && state.kind !== "invited" ? <Chip>{P.perPerson(term.perPerson)}</Chip> : null}
            {/* 남은 자리 — 1인 N회 다음에. 소진·잠김이면 숨긴다 (v2: 잠김 모달엔 자리 칩이 없다) */}
            {!done && state.kind !== "exhausted" && state.kind !== "locked" ? <Chip>{M.slotsLeft(slotsLeft(ref))}</Chip> : null}
            {mission.template === "daily_checkin" ? <Chip dot>{M.dailyLeft(Math.max(0, Math.ceil((campaignEnd(campaign) - Date.now()) / 86_400_000)))}</Chip> : null}
            {mission.template === "tweet" && viewer.inviter && !done ? (
              <Chip tone="warn" dot>
                {M.inviterChip(viewer.inviter)}
              </Chip>
            ) : null}
          </div>
        </header>

        <GateCtx.Provider value={{gate}}>
          {done && mission.template !== "referral" ? (
            <DoneBody mission={ref} viewer={viewer} next={next} />
          ) : (
            <Body mission={ref} viewer={viewer} state={state} next={next} />
          )}
        </GateCtx.Provider>
      </div>
    </div>
  );
}

function StateChip({state}: {state: MissionState}) {
  const C = useT().project.page.chip;
  const M = useT().project.modal;
  switch (state.kind) {
    case "done":
      return (
        <Chip tone="good" dot>
          {state.max > 1 ? M.accruedProgress(state.n, state.max) : C.accrued}
        </Chip>
      );
    case "progress":
      return (
        <Chip tone="warn" dot>
          {M.accruedProgress(state.n, state.max)}
        </Chip>
      );
    case "invited":
      return (
        <Chip tone="warn" dot>
          {C.invited(state.n)}
        </Chip>
      );
    case "wait":
      return (
        <Chip tone="info" dot>
          D-{daysUntil(state.at)}
        </Chip>
      );
    case "exhausted":
      return <Chip>{C.exhausted}</Chip>;
    case "ended":
      return <Chip>{C.ended}</Chip>;
    case "locked":
      return <Chip>{C.locked}</Chip>;
    case "daily":
      return (
        <Chip tone={state.today ? "good" : "warn"} dot>
          {state.today ? C.todayDone : C.todayOpen}
        </Chip>
      );
    case "streak":
      return state.count === null ? null : <StreakStateChip count={state.count} days={state.days} />;
    default:
      return null;
  }
}

function StreakStateChip({count, days}: {count: number; days: number}) {
  const S = useT().project.streak;
  return (
    <Chip tone="warn" dot>
      {S.chip(count, days)}
    </Chip>
  );
}

function Body({mission: ref, viewer, state, next}: {mission: MissionRef; viewer: Viewer; state: MissionState; next: MissionRef | null}) {
  const id = ref.campaign.onchainId!;
  const termId = ref.termId;
  const mission = ref.term.mission!;
  switch (mission.template) {
    case "join":
      return <JoinBody mission={ref} viewer={viewer} />;
    case "tweet":
      return <TweetBody id={id} termId={termId} mission={mission} viewer={viewer} />;
    case "referral":
      return <ReferralBody mission={ref} viewer={viewer} />;
    case "keep_post":
      return <KeepBody mission={ref} viewer={viewer} state={state} />;
    case "telegram_join":
      return <TelegramBody id={id} termId={termId} mission={mission} viewer={viewer} />;
    case "discord_join":
      return <DiscordBody id={id} termId={termId} mission={mission} viewer={viewer} />;
    case "onchain_tx":
      return <TxBody id={id} termId={termId} mission={mission} viewer={viewer} />;
    case "hold":
      return <HoldBody mission={ref} viewer={viewer} />;
    case "delegated_account":
      return <DelegatedBody mission={ref} viewer={viewer} />;
    case "partner_connect":
      return <ConnectBody mission={ref} viewer={viewer} />;
    case "quiz":
      return <QuizBody id={id} termId={termId} mission={mission} viewer={viewer} />;
    case "farcaster":
      return <FarcasterBody id={id} termId={termId} mission={mission} viewer={viewer} />;
    case "manual":
      return <ManualBody id={id} termId={termId} mission={mission} viewer={viewer} />;
    case "daily_checkin":
      return <DailyBody mission={ref} viewer={viewer} state={state} next={next} />;
    case "daily_streak":
      return <StreakBody mission={ref} viewer={viewer} state={state} />;
  }
}

/** 결과 한 줄 — 적립이면 적립 문구, 아니면 서버 코드를 문장으로 */
function useResult(id: number, termId: number, viewer: Viewer) {
  const t = useT();
  const A = t.project.act;
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  const done = (r: {status: string; code?: string}, extra?: string) => {
    if (r.status === "paid") {
      setNote({ok: true, text: isV2(id) ? A.accruedNote : A.paid});
      viewer.refresh({campaignId: id, termId});
      return true;
    }
    setNote({ok: false, text: extra ?? apiErrorText(t, r, r.status)});
    return false;
  };
  return {note, setNote, done};
}

function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  return {busy, run};
}

/* ───────────────────────────── 적립됨 ───────────────────────────── */

function DoneBody({mission: ref, viewer, next}: {mission: MissionRef; viewer: Viewer; next: MissionRef | null}) {
  const t = useT();
  const M = t.project.modal;
  const mission = ref.term.mission!;
  const rules = enforcedRules(mission).filter((r) => r.kind === "must" || r.kind === "forbid");
  const referral = ref.campaign.terms.find((x) => x.mission?.template === "referral");
  const [copied, setCopied] = useState(false);
  return (
    <>
      {rules.length > 0 ? (
        <Section title={M.rulesResult} hint={M.rulesPass(rules.length, rules.length)}>
          <p className="flex items-center gap-2 text-[14px] text-fg">
            <CheckMark pass />
            {M.allPassed(rules.length)}
          </p>
        </Section>
      ) : null}
      {/* 받은 순간이 공유할 마음이 가장 큰 때다 — 기준 트윗을 받았으면 초대를 권한다 */}
      {mission.template === "tweet" && viewer.xHandle && referral ? (
        <Section title={M.shareTitle(`+${splitAmount(referral.unitPrice, ref).num}`)}>
          <p className="flex items-start gap-1.5 text-[13px] text-muted">
            <Glyph name="info" className="mt-px" />
            {M.shareLead}
          </p>
          <button
            className={cx(SOFT, "mt-4 w-full")}
            onClick={() => void navigator.clipboard?.writeText(inviteLink(viewer)).then(() => setCopied(true))}
          >
            <Glyph name="copy" />
            {copied ? t.project.act.copied : M.copyInvite}
          </button>
        </Section>
      ) : null}
      {next ? (
        <Foot>
          <NextMission mission={next} viewer={viewer} />
        </Foot>
      ) : (
        <div className="h-7" />
      )}
    </>
  );
}

function NextMission({mission: ref, viewer}: {mission: MissionRef; viewer: Viewer}) {
  const P = useT().project;
  const locale = useLocale();
  const {num} = splitAmount(ref.term.unitPrice, ref);
  return (
    <button onClick={() => viewer.open(missionKey(ref))} className="flex w-full items-center gap-3 rounded-[18px] bg-surface-2 px-4 py-3 text-left hover:bg-fg/8">
      <MissionIcon template={ref.term.mission!.template} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] text-dim">{P.modal.next}</span>
        <span className="block truncate text-[14px] font-bold text-fg">
          {missionTitle(ref.term.mission!, locale) ?? P.template[ref.term.mission!.template]} · +{num}
        </span>
      </span>
      <Glyph name="chevron" className="text-dim" />
    </button>
  );
}

function CheckMark({pass}: {pass: boolean | null}) {
  return (
    <span className={cx("flex size-5 shrink-0 items-center justify-center rounded-full", pass === null ? "bg-surface-2 text-dim" : pass ? "bg-tide/12 text-tide" : "bg-alert/12 text-alert")}>
      {pass === null ? <span className="size-1.5 rounded-full bg-current" /> : <Glyph name={pass ? "check" : "x"} className="size-3" />}
    </span>
  );
}

/* ───────────────────────────── 템플릿별 ───────────────────────────── */

function JoinButton({id, viewer}: {id: number; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const {busy, run} = useBusy();
  const [error, setError] = useState("");
  return (
    <div className="flex flex-1 flex-col items-stretch gap-1">
      <button
        className={PRIMARY}
        disabled={busy}
        onClick={() =>
          run(async () => {
            setError("");
            const r = await joinCampaign(id);
            if (r.status === "joined" || r.status === "already" || r.status === "skipped") viewer.refresh({campaignId: id});
            else setError(apiErrorText(t, r));
          })
        }
      >
        {busy ? A.joining : A.join}
      </button>
      {error ? <p className="max-w-[360px] text-right text-[12px] text-alert">{error}</p> : null}
    </div>
  );
}

function JoinBody({mission: ref, viewer}: {mission: MissionRef; viewer: Viewer}) {
  const t = useT();
  const min = ref.campaign.eligibility?.minFollowers ?? 0;
  return (
    <>
      <Section title={t.project.modal.how}>
        <p className="text-[14px] text-muted">{t.project.modal.joinBody}</p>
        {min > 0 ? <p className="mt-2 text-[14px] font-bold text-fg">{t.project.modal.minFollowers(min)}</p> : null}
      </Section>
      <Foot>
        <JoinButton id={ref.campaign.onchainId!} viewer={viewer} />
      </Foot>
    </>
  );
}

/**
 * 이번 주 주제 · 마감 — 주간 트윗 미션. 주제는 체인 메타의 원문이라 번역하지 않는다 (`topic`).
 * 판정은 하지 않는다 — 기계 규칙(태그 · 코드)은 아래 규칙 목록 그대로다
 */
function TopicSection({mission}: {mission: Mission}) {
  const M = useT().project.modal;
  const locale = useLocale();
  const topic = typeof mission.params.topic === "string" ? mission.params.topic : null;
  const closes = missionWindow(mission).closesAt;
  if (!topic && closes === null) return null;
  return (
    <Section title={M.topicTitle}>
      {topic ? <p className="text-[15px] font-bold leading-relaxed text-fg">{chainText(topic, locale)}</p> : null}
      {closes !== null ? (
        <p suppressHydrationWarning className="mt-1.5 text-[13px] text-muted">
          {M.closesLead(kstClosesLabel(closes, locale))}
        </p>
      ) : null}
    </Section>
  );
}

/** tx 미션의 안내(`topic`) · 확인 마감 — 체인 메타에 실린 문장이라 번역하지 않는다. 파트너 안내(`guide`)가 있으면 그 아래에 */
function TxNoteSection({mission, guide}: {mission: Mission; guide?: PartnerMissionGuide}) {
  const M = useT().project.modal;
  const locale = useLocale();
  const note = typeof mission.params.topic === "string" ? mission.params.topic : null;
  const closes = missionWindow(mission).closesAt;
  if (!note && closes === null && !guide) return null;
  return (
    <Section title={M.txNoteTitle}>
      {note ? <p className="text-[15px] leading-relaxed text-fg">{chainText(note, locale)}</p> : null}
      {guide ? <GuideLines guide={guide} spaced={note !== null} footAction /> : null}
      {closes !== null ? (
        <p suppressHydrationWarning className="mt-1.5 text-[13px] text-muted">
          {M.txClosesLead(kstClosesLabel(closes, locale))}
        </p>
      ) : null}
    </Section>
  );
}

/**
 * 파트너 안내(`missionGuide` — `lib/core/partnerPages.ts`) — 체인 메타에 없는 준비물 · 하러 가는 곳. 판정과는 상관없다.
 * 하러 가는 링크는 여기(텔레그램 그룹 링크와 같은 모양)나 아래 줄에 선다. `footAction` 이면 아래 줄이 맡고, 아래 줄이
 * 로그인 · 참여 버튼에 가려졌을 때(`gate`)만 여기 보인다 — 같은 링크가 두 번 서지 않게
 */
function GuideLines({guide, spaced = false, footAction = false}: {guide: PartnerMissionGuide; spaced?: boolean; footAction?: boolean}) {
  const locale = useLocale();
  const locked = useLocked();
  const prereq = guide.prereq ? safeHttpUrl(guide.prereq.link.href) : null;
  const action = guide.action ? safeHttpUrl(guide.action.href) : null;
  return (
    <div className={spaced ? "mt-2" : ""}>
      {guide.lead ? <p className="text-[15px] leading-relaxed text-fg">{localText(guide.lead, locale)}</p> : null}
      {guide.prereq ? (
        <p className={`text-[14px] leading-relaxed text-fg ${guide.lead ? "mt-1.5" : ""}`}>
          {localText(guide.prereq.text, locale)}{" "}
          {prereq ? (
            <a href={prereq} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-acc-deep">
              {localText(guide.prereq.link.label, locale)}
              <Glyph name="external" className="size-3.5" />
            </a>
          ) : null}
        </p>
      ) : null}
      {guide.action && action && (!footAction || locked) ? (
        <OutLink href={action} className="mt-2 inline-flex h-8 items-center gap-1 rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted hover:text-fg">
          {localText(guide.action.label, locale)}
        </OutLink>
      ) : null}
    </div>
  );
}

/** 파트너가 정한 "하러 가기" 버튼(tx 미션 아래 줄 — 탐색기 버튼 자리). 없으면 null */
function GuideAction({guide}: {guide: PartnerMissionGuide | undefined}) {
  const locale = useLocale();
  const href = guide?.action ? safeHttpUrl(guide.action.href) : null;
  if (!guide?.action || !href) return null;
  return (
    <OutLink href={href} className={SOFT}>
      {localText(guide.action.label, locale)}
    </OutLink>
  );
}

function TweetBody({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  /* 본문 후보 — 사람마다 고정된 첫 후보, "다른 문구" 로 다음 후보 (`draftTextIndex`) */
  const texts = draftTexts(mission);
  const [pick, setPick] = useState(() => draftTextIndex(mission, viewer.xHandle ?? viewer.status?.session?.address ?? ""));
  /* 내 초대 링크까지 채워 연다 — Carrot 의 초대 트윗처럼 (로그인 · X 연결 전이면 핸들이 없어 안 붙는다) */
  const draft = tweetDraft(mission, viewer.inviter, viewer.xHandle, pick, viewer.xHandle ? inviteLink(viewer) : null);
  /* 답글 미션은 작성 창을 그 글의 답글로 연다 — 새 글로 쓰면 답글 판정에서 떨어진다 */
  const reply = replyTarget(mission);
  /*
   * 작성자 기준 인용 · 답글 — 대상 글 id 를 모르니 작성 창을 미리 채워 열 수 없다. 그 계정 프로필을 열어 주고,
   * 인용 · 답글 칸에 넣을 것(코드 · #ad)만 초안으로 보여 준다 (MISSIONS.md §개편 · 2026-10-29)
   */
  const engage = engageTarget(mission);
  const engageHandle = engage ? engage.handle.replace(/^@/, "") : "";
  const intent = engage
    ? `https://x.com/${engageHandle}`
    : `https://x.com/intent/post?text=${encodeURIComponent(draft)}${reply ? `&in_reply_to=${reply}` : ""}`;
  const rules = enforcedRules(mission).filter((r) => r.kind === "must" || r.kind === "forbid");
  const [stage, setStage] = useState<"write" | "submit">(store.get(postKey(id, termId)) ? "submit" : "write");
  const [url, setUrl] = useState(store.get(postKey(id, termId)));
  const [failed, setFailed] = useState<string[] | null>(null);
  const {busy, run} = useBusy();
  const {note, setNote, done} = useResult(id, termId, viewer);

  /* X 를 아직 안 이었다 — 초안은 그대로 보여 주고 단계만 앞에 하나 더 (피그마 Z1) */
  if (viewer.status?.session && !viewer.xHandle) {
    return (
      <>
        <DraftCard draft={draft} handle={null} />
        <Section title={M.how}>
          <Steps steps={[{title: M.xStep, lead: M.xStepLead}, {title: M.writeStep, lead: M.writeStepLead}]} />
        </Section>
        <Foot>
          <Link href="/me/profile" className={PRIMARY}>
            {A.linkX}
          </Link>
        </Foot>
      </>
    );
  }

  const submit = () =>
    run(async () => {
      setNote(null);
      setFailed(null);
      const r = await requestPayout({url: url.trim(), campaignId: id, termId});
      if (r.status === "paid") store.set(postKey(id, termId), url.trim());
      const checks = (r as {checks?: {text: string}[]}).checks;
      if (r.status === "rules_failed" && checks) setFailed(checks.map((c) => c.text));
      done(r as {status: string; code?: string});
    });

  return (
    <>
      <TopicSection mission={mission} />
      {engage ? (
        <Section title={M.engageTitle}>
          <p className="text-[14px] text-muted">{M.engageLead(`@${engageHandle}`, engage.kinds)}</p>
        </Section>
      ) : null}
      {stage === "write" ? <DraftCard draft={draft} handle={viewer.xHandle} onOther={texts.length > 1 ? () => setPick((n) => n + 1) : undefined} editable={texts.length > 0} /> : null}
      {stage === "submit" ? (
        <Section title={M.postedTitle}>
          <Field value={url} onChange={(e) => setUrl(e.target.value)} placeholder="x.com/…/status/…" aria-label={A.postUrl} invalid={note?.ok === false} />
          <Note note={note} />
        </Section>
      ) : null}
      {rules.length > 0 ? (
        <Fold
          open={!!failed}
          title={failed ? M.rulesResult : M.rulesTitle}
          hint={failed ? M.rulesPass(rules.length - failed.length, rules.length) : M.rulesCount(rules.length)}
        >
          <ul className="space-y-2.5">
            {rules.map((r) => (
              <li key={r.id} className="flex items-center gap-2.5 text-[14px] text-fg">
                <CheckMark pass={failed ? !failed.includes(r.text) : null} />
                {M.ruleLabel(r.check ?? "", {handles: r.params?.handles ?? [], code: String(mission.params.code ?? ""), links: r.params?.links, min: r.params?.min}) ?? r.text}
              </li>
            ))}
          </ul>
        </Fold>
      ) : null}
      <Foot>
        {stage === "write" ? (
          <>
            <button className={GHOST} onClick={() => setStage("submit")}>
              {M.alreadyPosted}
            </button>
            <a href={intent} target="_blank" rel="noreferrer" className={PRIMARY} onClick={() => setStage("submit")}>
              {engage ? M.engageOpen(`@${engageHandle}`) : M.writeStep} ↗
            </a>
          </>
        ) : (
          <>
            {safeHttpUrl(url.trim()) ? <OutLink href={url.trim()}>{M.openPost}</OutLink> : <OutLink href={intent}>{engage ? M.engageOpen(`@${engageHandle}`) : M.writeStep}</OutLink>}
            <button className={PRIMARY} disabled={busy || !url.trim()} onClick={submit}>
              {busy ? A.checking : note?.ok === false ? M.retry : M.check}
            </button>
          </>
        )}
      </Foot>
    </>
  );
}

/** 미리 채운 트윗 초안 — 꼭 넣을 것(코드 · 태그 · 광고 표기)만 담는다. 문장은 쓰는 사람이 채운다 */
function DraftCard({draft, handle, editable = false}: {draft: string; handle: string | null; onOther?: () => void; editable?: boolean}) {
  const M = useT().project.modal;
  if (!draft) return null;
  return (
    <Section
      title={M.draftTitle}
    >
      <div className="rounded-[18px] bg-surface-2 px-4 py-4">
        <div className="flex items-center gap-2.5">
          <span className="size-7 rounded-full bg-acc-weak" />
          <div className="min-w-0 flex-1">
            {handle ? <p className="text-[13px] font-bold text-fg">@{handle}</p> : null}
            <p className="text-[12px] text-dim">{M.draftLabel}</p>
          </div>
          <MissionIcon template="tweet" size="sm" />
        </div>
        <p className="mt-3 text-[14px] leading-relaxed font-bold whitespace-pre-line text-tide">{draft}</p>
      </div>
      {editable ? <p className="mt-2 text-[12px] text-dim">{M.draftEditable}</p> : null}
    </Section>
  );
}

type InviteRows = NonNullable<NonNullable<MissionStatusResponse["campaigns"]>[number]["invites"]>;

function ReferralBody({mission: ref, viewer}: {mission: MissionRef; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const [copied, setCopied] = useState(false);
  const mission = ref.term.mission!;
  const keepSource = ref.campaign.terms[mission.params.source as number]?.mission?.template === "keep_post";
  const mine = viewer.status?.session ? viewer.status.campaigns?.[ref.campaign.onchainId!] : undefined;
  /* 진행 중인 초대는 기록이 없다 — 지급된 초대만 (체인의 초대 어테스테이션 → 피초대자) */
  const invites: InviteRows | null | undefined = keepSource ? undefined : (mine?.invites ?? null)?.filter((r) => ref.group.includes(r.termId));

  if (viewer.status?.session && !viewer.xHandle) {
    return (
      <>
        <Band title={A.inviteNeedsX} />
        <Foot>
          <Link href="/me/profile" className={PRIMARY}>
            {A.linkX}
          </Link>
        </Foot>
      </>
    );
  }
  const link = viewer.xHandle ? inviteLink(viewer) : "";
  const share = `https://x.com/intent/post?text=${encodeURIComponent(A.shareText(ref.campaign.title, link))}`;
  return (
    <>
      {link ? (
        <Section title={M.inviteLinkTitle}>
          <div className="flex items-center gap-2 rounded-[14px] bg-surface-2 py-1.5 pr-1.5 pl-4">
            <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-fg">{link.replace(/^https?:\/\//, "")}</span>
            <button className="h-9 rounded-full bg-fg px-4 text-[13px] font-bold text-white" onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true))}>
              {copied ? A.copied : A.copy}
            </button>
          </div>
          <p className="mt-3 flex items-start gap-1.5 text-[13px] text-muted">
            <Glyph name="info" className="mt-px" />
            {keepSource ? A.inviteKeepHow : A.inviteHow}
          </p>
        </Section>
      ) : (
        <Section title={M.how}>
          <p className="text-[14px] text-muted">{keepSource ? A.inviteKeepHow : A.inviteHow}</p>
        </Section>
      )}
      {invites !== undefined && invites !== null ? (
        <Section title={M.friends} hint={M.friendsCount(invites.length)}>
          {invites.length === 0 ? (
            <p className="text-[13px] text-dim">{A.invitesEmpty}</p>
          ) : (
            <ul className="space-y-3">
              {invites.map((r, i) => (
                <li key={`${r.at}-${i}`} className="flex items-center gap-3">
                  <span className="flex size-8 items-center justify-center rounded-full bg-acc-weak text-[12px] font-bold text-acc-deep">{(r.handle ?? "?").slice(0, 1).toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-bold text-fg">{r.handle ? `@${r.handle}` : A.inviteUnknown}</span>
                    <span className="tnum block text-[12px] text-dim">{new Date(r.at * 1000).toLocaleDateString()}</span>
                  </span>
                  <span className="tnum text-[14px] font-bold text-fg">+{splitAmount(ref.term.unitPrice, ref).num}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}
      <Foot>
        {link ? (
          <a href={share} target="_blank" rel="noreferrer" className={PRIMARY}>
            {M.shareX}
          </a>
        ) : (
          <button className={PRIMARY} disabled>
            {M.shareX}
          </button>
        )}
      </Foot>
    </>
  );
}

function KeepBody({mission: ref, viewer, state}: {mission: MissionRef; viewer: Viewer; state: MissionState}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const id = ref.campaign.onchainId!;
  const source = ref.term.mission!.params.source as number;
  const days = Number(ref.term.mission!.params.days ?? 7);
  const saved = store.get(postKey(id, source));
  const [url, setUrl] = useState(saved);
  const {busy, run} = useBusy();
  const {note, done} = useResult(id, ref.termId, viewer);

  if (state.kind === "locked") {
    /* 잠김 — 잠금 밴드 + 먼저 할 미션(기준 트윗) 카드 (🖥 v2). 누르면 기준 미션 모달로 넘어간다 */
    const src = ref.campaign.terms[source];
    const srcMission = src?.mission;
    const srcAmount = splitAmount(src.unitPrice, ref);
    return (
      <>
        <Band title={A.keepLocked} lead={M.keepLockedLead(days)} icon="lock" tone="mute" />
        {srcMission ? (
          <Section title={M.keepFirst}>
            <button
              onClick={() => viewer.open(`${id}-${source}`)}
              className="flex w-full items-center gap-3 rounded-[18px] bg-surface-2 px-4 py-3 text-left hover:bg-fg/8"
            >
              <MissionIcon template={srcMission.template} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-bold text-fg">{t.project.template[srcMission.template]}</span>
                <span className="tnum block text-[12px] text-dim">
                  +{srcAmount.num}
                  {srcAmount.unit ? ` ${srcAmount.unit}` : ""}
                </span>
              </span>
              <Glyph name="chevron" className="text-dim" />
            </button>
          </Section>
        ) : null}
        <Foot>
          <button className={PRIMARY} onClick={() => viewer.open(`${id}-${source}`)}>
            {M.openSource}
          </button>
        </Foot>
      </>
    );
  }
  if (state.kind === "wait") {
    const left = daysUntil(state.at);
    const passed = Math.max(0, days - left);
    return (
      <>
        {saved ? (
          <Section title={M.keepPost}>
            <p className="truncate rounded-[18px] bg-surface-2 px-4 py-3.5 font-mono text-[12px] text-dim">{saved.replace(/^https?:\/\//, "")}</p>
          </Section>
        ) : null}
        <Section title={M.keepLeft} hint={M.keepDays(passed, days)}>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-acc" style={{width: `${Math.min(100, (passed / days) * 100)}%`}} />
          </div>
          <p className="mt-3 text-[14px] text-fg">{A.keepWait(new Date(state.at * 1000).toLocaleDateString())}</p>
          <p className="mt-3 text-[13px] text-[#2f5fd0]">{M.keepWarn}</p>
        </Section>
        <Foot>
          <button className={PRIMARY} disabled>
            {A.claimBonus}
          </button>
        </Foot>
      </>
    );
  }
  return (
    <>
      <Section title={M.keepPost}>
        <Field value={url} onChange={(e) => setUrl(e.target.value)} placeholder="x.com/…/status/…" aria-label={A.postUrl} invalid={note?.ok === false} />
        <p className="mt-2.5 text-[13px] text-muted">{M.keepReady}</p>
        <Note note={note} />
      </Section>
      <Foot>
        <button
          className={PRIMARY}
          disabled={busy || !url.trim()}
          onClick={() => run(async () => void done((await requestPayout({url: url.trim(), campaignId: id, termId: ref.termId})) as {status: string; code?: string}))}
        >
          {busy ? A.checking : A.claimBonus}
        </button>
      </Foot>
    </>
  );
}

/**
 * 계정을 한 번 연결해 두면 들어가는 순간 적립된다 (SCREENS-MISSION.md §4.5 · 피그마 F · F2 · G / H · H2 · I).
 * 연결됨 상태에서는 몇 초마다 이 항목만 다시 읽어 적립을 띄운다 — 봇이 이벤트로 적립하므로 누를 게 없다.
 * 이벤트를 놓친 경우(봇이 관리자가 아님 · 서버 재시작)를 위해 "다시 확인" 을 작게 남긴다 — 위젯 · 디스코드 로그인 경로다.
 */
function useWatchAccrual(id: number, termId: number, viewer: Viewer, on: boolean) {
  useEffect(() => {
    if (!on) return;
    /* 탭이 보일 때만 — 숨은 탭이 RPC 쿼터를 쓰지 않게 */
    const tick = setInterval(() => document.visibilityState === "visible" && viewer.refresh({campaignId: id, termId}), 8_000);
    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, id, termId]);
}

function TelegramBody({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const locked = useLocked();
  const {busy, run} = useBusy();
  const {note, setNote, done} = useResult(id, termId, viewer);
  const [recheck, setRecheck] = useState(false);
  const group = safeHttpUrl(typeof mission.params.url === "string" ? mission.params.url : undefined);
  const linked = viewer.status?.linked?.telegram === true;
  const ready = telegramLoginReady();
  useWatchAccrual(id, termId, viewer, linked && !locked);
  const groupPill = group ? (
    <OutLink href={group} className="mt-2 inline-flex h-8 items-center gap-1 rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted hover:text-fg">
      {A.tgOpenGroup}
    </OutLink>
  ) : null;

  return (
    <>
      <Section title={M.how}>
        <Steps
          steps={[
            linked
              ? {title: M.tgLinked, done: true}
              : {
                  title: M.tgLinkStep,
                  lead: ready ? M.linkLead : A.tgNotReady,
                  children:
                    ready && !locked ? (
                      <div className="mt-3">
                        {busy ? (
                          <p className="text-[13px] text-muted">{A.checking}</p>
                        ) : (
                          <TelegramLogin
                            onAuth={(auth) =>
                              run(async () => {
                                const r = await linkTelegram(auth);
                                if (r.status !== "linked") return setNote({ok: false, text: apiErrorText(t, r, r.status)});
                                const paidHere = r.paid?.some((p) => p.campaignId === id && p.termId === termId);
                                setNote({ok: true, text: paidHere ? (isV2(id) ? A.accruedNote : A.paid) : M.linkedNote});
                                viewer.refresh({campaignId: id, termId});
                              })
                            }
                          />
                        )}
                      </div>
                    ) : null,
                },
            {title: M.stepJoinGroup, lead: M.joinAuto, children: linked ? null : groupPill},
          ]}
        />
        <Note note={note} />
        {/* 이벤트를 놓쳤을 때의 길 — 위젯으로 확인하는 옛 경로 (`/api/telegram/claim`) */}
        {linked && ready && !locked ? (
          recheck ? (
            <div className="mt-3">
              {busy ? <p className="text-[13px] text-muted">{A.checking}</p> : <TelegramLogin onAuth={(auth) => run(async () => void done(await claimTelegram({campaignId: id, termId, auth})))} />}
            </div>
          ) : (
            <button onClick={() => setRecheck(true)} className="mt-3 text-[12px] text-dim underline hover:text-fg">
              {M.recheck}
            </button>
          )
        ) : null}
      </Section>
      <Foot>{group ? <OutLink href={group} className={linked ? PRIMARY : SOFT}>{A.tgOpenGroup}</OutLink> : null}</Foot>
    </>
  );
}

/**
 * 디스코드 — 연결은 디스코드 로그인으로 갔다 온다 (`?m=…&dc=linked`). 연결하는 순간 이미 들어가 있던 서버의 미션이 적립되고,
 * 이후 가입은 봇 게이트웨이가 적립한다. "다시 확인" 은 그 항목만 확인하는 옛 경로다 (`?dc=<결과>&dct=<캠페인:항목>`).
 */
function DiscordBody({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const locked = useLocked();
  const {note, setNote} = useResult(id, termId, viewer);
  const linked = viewer.status?.linked?.discord === true;
  useWatchAccrual(id, termId, viewer, linked && !locked);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const dc = q.get("dc");
    if (!dc || q.get("dct") !== `${id}:${termId}`) return;
    setNote(dc === "paid" ? {ok: true, text: isV2(id) ? A.accruedNote : A.paid} : dc === "linked" ? {ok: true, text: M.linkedNote} : {ok: false, text: apiErrorText(t, {code: dc}, dc)});
    viewer.refresh({campaignId: id, termId});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const url = safeHttpUrl(typeof mission.params.url === "string" ? mission.params.url : null);
  const back = encodeURIComponent(`/${viewer.slug}?m=${id}-${termId}&dct=${id}:${termId}`);
  return (
    <>
      <Section title={M.how}>
        <Steps
          steps={[
            linked ? {title: M.dcLinked, done: true} : {title: M.dcLinkStep, lead: M.linkLead},
            {
              title: M.stepJoinServer,
              lead: M.joinAuto,
              children:
                !linked && url ? (
                  <OutLink href={url} className="mt-2 inline-flex h-8 items-center gap-1 rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted hover:text-fg">
                    {A.dcOpen}
                  </OutLink>
                ) : null,
            },
          ]}
        />
        <Note note={note} />
        {linked && !locked ? (
          <a href={`/api/discord/start?c=${id}&t=${termId}&back=${back}`} className="mt-3 inline-block text-[12px] text-dim underline hover:text-fg">
            {M.recheck}
          </a>
        ) : null}
      </Section>
      <Foot>
        {linked ? (
          url ? (
            <OutLink href={url} className={PRIMARY}>
              {A.dcOpen}
            </OutLink>
          ) : null
        ) : (
          <a href={`/api/discord/start?link=1&back=${back}`} className={PRIMARY}>
            {M.dcConnect}
          </a>
        )}
      </Foot>
    </>
  );
}

/** 온체인 tx 미션 — 대상 컨트랙트를 쓰고, 보낸 tx 해시를 낸다. 서버가 영수증으로 본다 */
function TxBody({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const [hash, setHash] = useState("");
  /* 보낸 주소가 세션 지갑과 다를 때 실제 발신자 — 두 주소를 나란히 보여 준다 (🖥 v2 지갑 불일치 패널) */
  const [mismatch, setMismatch] = useState<string | null>(null);
  const me = viewer.status?.session?.address ?? null;
  const {busy, run} = useBusy();
  const {note, done} = useResult(id, termId, viewer);
  /* 이벤트를 남긴 주소가 참여자인 미션(7702 위임 계정)은 대상 컨트랙트가 없다 — 대신 필요한 계정 컨트랙트를 보여 준다 */
  const byEmitter = mission.params.actorEmitter === true;
  const to = String(mission.params.to ?? "");
  const contract = chainAddressUrl(mission.params.chain, to);
  const rows: [string, React.ReactNode][] = [[M.chain, evmChain(mission.params.chain)?.name ?? "—"]];
  if (byEmitter) rows.push(...delegateRows(mission, M.delegate));
  else
    rows.push([
      M.contract,
      <a key="c" href={contract} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-acc-deep">
        {to.slice(0, 6)}…{to.slice(-4)}
        <Glyph name="external" className="size-3.5" />
      </a>,
    ]);
  if (mission.params.spendLabel) rows.push([M.minSpend, String(mission.params.spendLabel)]);
  /* 값으로 세는 미션 — 같은 값을 여러 tx 로 내도 한 번이다. 어떤 값인지는 미션 안내문(`topic`)이 말한다 */
  if (mission.params.distinctTopic !== undefined) rows.push([M.countedPer, M.countedPerValue]);
  if (typeof mission.params.since === "number") rows.push([M.since, M.sinceValue(new Date(mission.params.since * 1000).toLocaleDateString())]);
  /* 남이 보내 주는 tx(바운티 지급 등)에선 참여자가 이벤트에 적힌 쪽이다 — 불일치 패널 이름도 바꾼다 */
  const byActor = mission.params.actorTopic !== undefined || byEmitter;
  /* 파트너가 하러 가는 곳을 정했으면 그 버튼이 탐색기 버튼 자리에 선다 — 컨트랙트 링크는 위 표에 그대로 있다 */
  const guide = missionGuide(id, termId);
  return (
    <>
      <TxNoteSection mission={mission} guide={guide} />
      <Section title={byEmitter ? M.eventOnly : M.txOnly}>
        <InfoRows rows={rows} />
      </Section>
      <Section title={M.txHashTitle}>
        <Field value={hash} onChange={(e) => setHash(e.target.value)} placeholder="0x…" aria-label={A.txHash} invalid={note?.ok === false} />
        <Note note={note} />
        {mismatch ? (
          <div className="mt-3">
            <InfoRows
              tone="bad"
              rows={[
                [byActor ? M.txActor : M.txSentBy, <span key="s" className="font-mono">{`${mismatch.slice(0, 6)}…${mismatch.slice(-4)}`}</span>],
                [M.txLoggedIn, <span key="m" className="font-mono">{me ? `${me.slice(0, 6)}…${me.slice(-4)}` : "—"}</span>],
              ]}
            />
          </div>
        ) : null}
      </Section>
      <Foot>
        {guide?.action ? (
          <GuideAction guide={guide} />
        ) : byEmitter ? null : (
          <OutLink href={contract} className={SOFT}>
            {A.txOpen}
          </OutLink>
        )}
        <button
          className={PRIMARY}
          disabled={busy || !hash.trim()}
          onClick={() =>
            run(async () => {
              const r = await claimTxMission({campaignId: id, termId, hash: hash.trim()});
              /* 보낸 주소가 다르면 패널을 띄우고, 맞거나 다른 오류면 치운다 */
              setMismatch((r.code === "tx_not_sender" || r.code === "tx_not_actor") && r.sender ? r.sender : null);
              if (done(r)) setHash("");
            })
          }
        >
          {busy ? A.checking : note?.ok === false ? M.retry : M.check}
        </button>
      </Foot>
    </>
  );
}

/** 위임 컨트랙트마다 한 줄 — 누구나 탐색기에서 코드를 볼 수 있게 링크로 */
function delegateRows(mission: Mission, label: string): [string, React.ReactNode][] {
  const list = Array.isArray(mission.params.delegates) ? mission.params.delegates.filter((a): a is string => typeof a === "string") : [];
  return list.map((a, i) => [
    label,
    <a key={`${a}${i}`} href={chainAddressUrl(mission.params.chain, a)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-acc-deep">
      {a.slice(0, 6)}…{a.slice(-4)}
      <Glyph name="external" className="size-3.5" />
    </a>,
  ]);
}

/** 위임 계정 미션 — 지갑의 계정 코드(EIP-7702)를 서버가 그 자리에서 읽는다 */
function DelegatedBody({mission: ref, viewer}: {mission: MissionRef; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const id = ref.campaign.onchainId!;
  const mission = ref.term.mission!;
  const {busy, run} = useBusy();
  const {note, done} = useResult(id, ref.termId, viewer);
  return (
    <>
      <TxNoteSection mission={mission} />
      <Section title={M.delegatedOnly}>
        <InfoRows rows={[[M.chain, evmChain(mission.params.chain)?.name ?? "—"], ...delegateRows(mission, M.delegate), [M.seenAt, M.seenAtCode]]} />
        <Note note={note} />
      </Section>
      <Foot>
        <button className={PRIMARY} disabled={busy} onClick={() => run(async () => void done(await claimDelegatedMission({campaignId: id, termId: ref.termId})))}>
          {busy ? A.checking : A.delegatedCheck}
        </button>
      </Foot>
    </>
  );
}

/** 파트너 연결 미션 — 버튼을 눌렀을 때만 서버가 파트너에 묻는다. 화면을 열 때는 묻지 않는다 */
function ConnectBody({mission: ref, viewer}: {mission: MissionRef; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const id = ref.campaign.onchainId!;
  const me = viewer.status?.session?.address ?? null;
  const {busy, run} = useBusy();
  const {note, done} = useResult(id, ref.termId, viewer);
  const guide = missionGuide(id, ref.termId);
  return (
    <>
      <TxNoteSection mission={ref.term.mission!} guide={guide} />
      <Section title={M.connectOnly}>
        {/* 다른 지갑으로 로그인하면 확인되지 않는다 — 어느 지갑이어야 하는지 그대로 보여 준다 */}
        <InfoRows rows={[[M.txLoggedIn, <span key="w" className="font-mono">{me ? `${me.slice(0, 6)}…${me.slice(-4)}` : "—"}</span>], [M.seenAt, M.seenAtConnect]]} />
        <Note note={note} />
      </Section>
      <Foot>
        <GuideAction guide={guide} />
        <button className={PRIMARY} disabled={busy} onClick={() => run(async () => void done(await claimConnectMission({campaignId: id, termId: ref.termId})))}>
          {busy ? A.checking : A.connectCheck}
        </button>
      </Foot>
    </>
  );
}

function HoldBody({mission: ref, viewer}: {mission: MissionRef; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const id = ref.campaign.onchainId!;
  const p = ref.term.mission!.params;
  const {busy, run} = useBusy();
  const {note, done} = useResult(id, ref.termId, viewer);
  const token = String(p.token ?? "");
  const guide = missionGuide(id, ref.termId);
  return (
    <>
      {/* 하러 가는 링크는 안내 안에만 둔다 — 아래 줄에 확인 버튼과 나란히 세우면 좁은 화면에서 글자가 꺾인다 */}
      {guide ? (
        <Section title={M.txNoteTitle}>
          <GuideLines guide={guide} />
        </Section>
      ) : null}
      <Section title={M.holdOnly}>
        <InfoRows
          rows={[
            [
              M.token,
              <a key="t" href={chainAddressUrl(p.chain, token)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-acc-deep">
                {token.slice(0, 6)}…{token.slice(-4)}
                <Glyph name="external" className="size-3.5" />
              </a>,
            ],
            [M.chain, evmChain(p.chain)?.name ?? "—"],
            ...(p.label ? ([[M.threshold, String(p.label)]] as [string, string][]) : []),
            [M.seenAt, M.seenAtValue],
          ]}
        />
        <Note note={note} />
      </Section>
      <Foot>
        <button className={PRIMARY} disabled={busy} onClick={() => run(async () => void done(await claimHoldMission({campaignId: id, termId: ref.termId})))}>
          {busy ? A.checking : A.holdCheck}
        </button>
      </Foot>
    </>
  );
}

/**
 * 매일 체크인 (MISSION-GAPS.md B1 · 피그마 N2 · N3).
 * 7칸은 요일이 아니라 **날짜**다 — 첫날부터, 오늘이 끝 칸(점선). 연속은 여기서 세지 않는다 — 보상이 걸린 연속은
 * 연속 보너스 미션(`daily_streak` · `StreakBody`)이 따로 보여 준다. 보상 없는 연속을 세면 있는 척이 된다.
 * 받은 날은 체인 적립 이벤트의 블록 시각에서 온다 (`/api/mission/status` 의 `daily`).
 */
function DailyBody({mission: ref, viewer, state, next}: {mission: MissionRef; viewer: Viewer; state: MissionState; next: MissionRef | null}) {
  const t = useT();
  const M = t.project.modal;
  const A = t.project.act;
  const id = ref.campaign.onchainId!;
  const {busy, run} = useBusy();
  const {note, setNote, done} = useResult(id, ref.termId, viewer);
  /* 방금 받은 날 — 색인기가 따라잡기 전에도 오늘 칸을 채운다 */
  const [justNow, setJustNow] = useState<string | null>(null);
  const mine = viewer.status?.session ? viewer.status.campaigns?.[id] : undefined;
  const today = dailyKey(Date.now());
  const days = new Set([...(mine?.daily?.[ref.termId] ?? []), ...(justNow ? [justNow] : [])]);
  const doneToday = days.has(today) || (state.kind === "daily" && state.today);
  const n = Math.max(state.kind === "daily" ? state.n : 0, days.size);

  /* 연속 일수 — 오늘을 찍었으면 오늘부터, 아니면 어제부터 거꾸로 센다 (서버 payStreaks 와 같은 기준: 한국 시간 하루) */
  const DAY = 86_400_000;
  let streak = 0;
  for (let i = doneToday ? 0 : 1; days.has(dailyKey(Date.now() - i * DAY)) || (i === 0 && doneToday); i++) streak++;
  /* 연속 보너스 항목 — 이 출석 항목을 원천으로 둔 것. 없으면 7칸 카드만 */
  const bonusTerm = ref.campaign.terms.find((x) => x.mission?.template === "daily_streak" && Number(x.mission.params.source) === ref.termId);
  const cycle = Math.max(2, Number(bonusTerm?.mission?.params.days ?? 7));
  let filled = streak === 0 ? 0 : ((streak - 1) % cycle) + 1;
  if (!doneToday && filled === cycle) filled = 0; /* 어제 한 바퀴를 채웠으면 오늘은 새 카드 첫 칸 */
  const left = cycle - filled;
  const daily = splitAmount(ref.term.unitPrice, ref);
  const bonus = bonusTerm ? splitAmount(bonusTerm.unitPrice, ref) : null;

  return (
    <>
      <section className="mt-7 px-6 sm:px-7">
        {/* 스탬프 카드 — 한 바퀴(보통 7칸)를 채우면 연속 보너스. 찍은 칸은 돛단배 도장 */}
        <div className="rounded-[22px] bg-fg px-5 pt-5 pb-4 text-white">
          <div className="flex items-baseline justify-between">
            <p className="text-[15px] font-bold">{M.stampTitle}</p>
            <p className="tnum text-[13px] font-semibold text-white/70">{M.stampStreak(streak)}</p>
          </div>
          <ol className="mt-4 grid gap-2" style={{gridTemplateColumns: `repeat(${cycle}, minmax(0, 1fr))`}}>
            {Array.from({length: cycle}, (_, i) => {
              const hit = i < filled;
              const todaySlot = !doneToday && i === filled;
              const last = i === cycle - 1;
              return (
                <li key={i} className="flex flex-col items-center gap-1.5">
                  <span
                    className={cx(
                      "relative flex aspect-square w-full max-w-[44px] items-center justify-center rounded-full",
                      hit ? "bg-acc text-white shadow-[inset_0_0_0_3px_rgba(255,255,255,0.18)]" : todaySlot ? "border-2 border-dashed border-white/70" : last && bonus ? "border-2 border-white/35" : "bg-white/10",
                    )}
                  >
                    {hit ? (
                      <NaruMark className={cx("size-[46%]", i % 2 ? "rotate-6" : "-rotate-6")} />
                    ) : todaySlot ? (
                      <span className="tnum text-[10px] font-bold">+{daily.num}</span>
                    ) : last && bonus ? (
                      <span className="tnum text-[10px] font-bold text-white/80">+{bonus.num}</span>
                    ) : (
                      <span className="tnum text-[11px] text-white/40">{i + 1}</span>
                    )}
                  </span>
                  <span className={cx("text-[10px]", todaySlot || (doneToday && i === filled - 1) ? "font-bold text-white" : "text-white/45")}>
                    {todaySlot || (doneToday && i === filled - 1) ? M.dailyToday : last && bonus ? M.stampBonus : "\u00a0"}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 flex items-center justify-between border-t border-white/12 pt-3 text-[12px]">
            <span className="text-white/75">{bonus ? (left === 0 ? M.stampBonusDone(bonus.num) : M.stampToBonus(left, bonus.num)) : M.stampToFull(left)}</span>
            <span className="tnum text-white/55">{M.stampTotal(n)}</span>
          </div>
        </div>
        <p className="mt-3 text-[13px] text-muted">{M.dailyNote}</p>
        <Note note={note} />
      </section>
      <Foot>
        {doneToday && next ? (
          <NextMission mission={next} viewer={viewer} />
        ) : (
          <button
            className={PRIMARY}
            disabled={busy || doneToday}
            onClick={() =>
              run(async () => {
                const r = await claimDailyMission({campaignId: id, termId: ref.termId});
                if (!done(r)) return;
                setJustNow(r.day ?? today);
                /* 연속 보너스가 같이 적립됐으면 한 줄 더 */
                const bonus = r.streak?.find((s) => s.status === "paid");
                if (bonus?.days) setNote({ok: true, text: `${isV2(id) ? A.accruedNote : A.paid} ${t.project.streak.paid(bonus.days)}`});
              })
            }
          >
            {busy ? A.checking : doneToday ? M.dailyDone : M.dailyCheck}
          </button>
        )}
      </Foot>
    </>
  );
}

/**
 * 연속 출석 보너스 — 따로 누르는 버튼이 없다. 체크인을 누르는 순간 서버가 연속 일수를 세서 같이 적립한다 (`payStreaks`).
 * 여기서는 진척과 체크인으로 가는 길만 보인다. 진척을 못 읽었으면 숫자를 지어내지 않는다.
 */
function StreakBody({mission: ref, viewer, state}: {mission: MissionRef; viewer: Viewer; state: MissionState}) {
  const S = useT().project.streak;
  const mission = ref.term.mission!;
  const days = Number(mission.params.days);
  const source = Number(mission.params.source);
  const daily: MissionRef = {campaign: ref.campaign, term: ref.campaign.terms[source], termId: source, group: [source]};
  const count = state.kind === "streak" ? state.count : null;
  return (
    <>
      <Section title={S.title(days)} hint={count === null ? undefined : S.progress(count, days)}>
        {count === null ? (
          viewer.status?.session ? <p className="text-[13px] text-muted">{S.unknown}</p> : null
        ) : (
          <ol className="flex gap-1.5 rounded-[18px] bg-surface-2 px-3 py-4" aria-label={S.progress(count, days)}>
            {Array.from({length: days}, (_, i) => (
              <li key={i} className={cx("h-2.5 flex-1 rounded-full", i < count ? "bg-lantern" : "bg-surface")} />
            ))}
          </ol>
        )}
        <p className="mt-3 text-[13px] text-muted">{S.note}</p>
      </Section>
      {daily.term?.mission ? (
        <Foot>
          <button className={PRIMARY} onClick={() => viewer.open(missionKey(daily))}>
            {S.goCheckIn}
          </button>
        </Foot>
      ) : null}
    </>
  );
}

/**
 * 퀴즈 문항 한 줄을 질문 · 보기로 나눈다 — `질문 A) 보기 B) 보기 C) 보기`.
 * 문항이 한국어 · 영어를 같이 담고 있어(온체인 메타라 번역하지 않는다) 화면 언어 쪽만 골라 보여 준다.
 * 보기 형식이 아니면 options 가 비고, 그때는 입력칸으로 받는다
 */
function splitQuiz(q: string): {head: string; options: {key: string; text: string}[]} {
  const parts = q.split(/\s(?=[A-D]\)\s)/);
  return {head: parts[0].trim(), options: parts.slice(1).map((s) => ({key: s[0], text: s.slice(3).trim()}))};
}
/** "한국어 문장 English sentence" 에서 화면 언어 쪽만. 한글이 없으면 그대로 */
function pickLang(text: string, ko: boolean): string {
  const last = Math.max(...[...text].map((c, i) => (/[\u3131-\uD79D]/.test(c) ? i : -1)));
  if (last < 0) return text;
  /* 한글 뒤에 붙은 숫자 · 문장부호(예: "레이어2", "나가나요?")는 한국어 쪽에 남긴다 */
  let cut = last + 1;
  while (cut < text.length && !/\s/.test(text[cut])) cut++;
  const kor = text.slice(0, cut).trim();
  const eng = text.slice(cut).trim();
  return ko ? kor : eng || kor;
}

/**
 * 퀴즈 — 한 화면에 한 문제 (2026-11-01 사용자: One thing per one page).
 * 보기를 누르면 다음 문제로 넘어가고, 마지막 문제에서 제출한다. 틀리면 첫 문제로 돌아가 고칠 수 있다
 */
function QuizBody({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const ko = useRouter().locale === "ko";
  const questions = (mission.params.questions as string[]) ?? [];
  const [answers, setAnswers] = useState<string[]>(questions.map(() => ""));
  const [step, setStep] = useState(0);
  const {busy, run} = useBusy();
  const {note, done} = useResult(id, termId, viewer);
  const locked = useLocked();
  const n = questions.length;
  const last = step === n - 1;
  const q = splitQuiz(questions[step] ?? "");
  const guide = missionGuide(id, termId);
  const choose = (key: string) => {
    const next = answers.map((x, j) => (j === step ? key : x));
    setAnswers(next);
    if (!last) setTimeout(() => setStep((s) => Math.min(s + 1, n - 1)), 220);
  };
  const submit = () =>
    run(async () => {
      const r = await claimQuizMission({campaignId: id, termId, answers});
      const ok = done(r, r.code === "quiz_wrong" ? A.quizWrong(r.left ?? 0) : undefined);
      if (!ok && r.code === "quiz_wrong") setStep(0);
    });
  return (
    <>
      <section className="mt-7 px-6 sm:px-7">
        {/* 진행 — n 칸 막대 + 몇 번째 문제인지 */}
        <div className="flex items-center gap-3">
          <div className="flex flex-1 gap-1.5">
            {questions.map((_, i) => (
              <span key={i} className={cx("h-1.5 flex-1 rounded-full", i < step || (i === step && answers[i]) ? "bg-acc" : i === step ? "bg-acc/40" : "bg-surface-2")} />
            ))}
          </div>
          <span className="tnum text-[12px] font-bold text-dim">{A.quizStep(step + 1, n)}</span>
        </div>
        {guide ? (
          <div className="mt-4">
            <GuideLines guide={guide} />
          </div>
        ) : null}
        <h3 className="mt-5 text-[18px] leading-snug font-bold text-fg">{pickLang(q.head, ko)}</h3>
        {q.options.length > 0 ? (
          <div className="mt-4 space-y-2.5">
            {q.options.map((o) => {
              const on = answers[step] === o.key;
              return (
                <button
                  key={o.key}
                  type="button"
                  disabled={locked || busy}
                  onClick={() => choose(o.key)}
                  className={cx(
                    "flex w-full items-center gap-3 rounded-[16px] border px-4 py-3.5 text-left text-[15px] font-semibold transition-colors disabled:opacity-60",
                    on ? "border-acc bg-acc-weak text-fg" : "border-line bg-surface text-fg hover:border-fg/30",
                  )}
                >
                  <span className={cx("flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold", on ? "bg-acc text-white" : "bg-surface-2 text-muted")}>{o.key}</span>
                  {pickLang(o.text, ko)}
                </button>
              );
            })}
          </div>
        ) : (
          <Field className="mt-4 font-sans" value={answers[step]} aria-label={q.head} disabled={locked} onChange={(e) => setAnswers(answers.map((x, j) => (j === step ? e.target.value : x)))} />
        )}
        <Note note={note} />
      </section>
      <Foot>
        {step > 0 ? (
          <button className={GHOST} disabled={busy} onClick={() => setStep(step - 1)}>
            ← {A.quizPrev}
          </button>
        ) : null}
        {last ? (
          <button className={PRIMARY} disabled={busy || answers.some((a) => !a.trim())} onClick={submit}>
            {busy ? A.checking : A.quizSubmit}
          </button>
        ) : (
          <button className={PRIMARY} disabled={!answers[step]?.trim()} onClick={() => setStep(step + 1)}>
            {A.quizNext}
          </button>
        )}
      </Foot>
    </>
  );
}

function FarcasterBody({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const {busy, run} = useBusy();
  const {note, done} = useResult(id, termId, viewer);
  const [noLink, setNoLink] = useState(false);
  const label = String(mission.params.label ?? "");
  const href = mission.params.action === "follow" ? `https://farcaster.xyz/${label.replace(/^@/, "")}` : safeHttpUrl(label);
  const action = t.project.fcAction[mission.params.action as keyof typeof t.project.fcAction];
  return (
    <>
      <Section title={M.how}>
        <Steps
          steps={[
            {title: `${M.fcStepOpen}${action ? ` · ${action}` : ""}`, lead: label || undefined, children: href ? <OutLink href={href} className="mt-2 inline-flex h-8 items-center gap-1 rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted hover:text-fg">{A.fcOpen}</OutLink> : null},
            {title: M.fcStepCheck, lead: M.fcStepCheckLead},
          ]}
        />
        <Note note={note} />
        {/* 계정 연결은 프로필에서 한다 — 같은 화면이 X · Farcaster · 텔레그램 채널을 다 묶는다 */}
        {noLink ? (
          <Link href="/me/profile" className="mt-2 inline-block text-[13px] font-bold text-acc-deep">
            {A.fcLink} →
          </Link>
        ) : null}
      </Section>
      <Foot>
        <button
          className={PRIMARY}
          disabled={busy}
          onClick={() =>
            run(async () => {
              const r = await claimFarcasterMission({campaignId: id, termId});
              setNoLink(!done(r) && r.code === "fc_no_link");
            })
          }
        >
          {busy ? A.checking : A.fcCheck}
        </button>
      </Foot>
    </>
  );
}

/**
 * 프로젝트 확인 미션 제출 — 지갑으로 서명해 낸다. 서명은 색인 서버가 직접 확인한다 (`/api/mission/submissions`).
 * 적립은 프로젝트가 관리 화면에서 한다 — 여기서는 "냈다" 까지다.
 */
function ManualBody({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const M = t.project.modal;
  const [url, setUrl] = useState("");
  /* 내가 낸 것 — 대기 · 지급 · 넘김(사유). 프로젝트가 넘기면 그 이유가 여기 그대로 보인다 (MISSION-GAPS.md C2) */
  const me = viewer.status?.session?.address ?? "";
  const [mine, setMine] = useState<SubmissionRow[] | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!me) return;
    let live = true;
    void readMissionSubmissions(id, termId, me).then((r) => live && setMine(r.items ?? null));
    return () => {
      live = false;
    };
  }, [id, termId, me, reload]);
  const [memo, setMemo] = useState("");
  const {busy, run} = useBusy();
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  const task = typeof mission.params.task === "string" ? mission.params.task : "";
  const submit = () =>
    run(async () => {
      setNote(null);
      try {
        const provider = await ensureWalletProvider();
        if (!provider) throw Object.assign(new Error("no wallet"), {code: "no_wallet"});
        const [address] = (await provider.request({method: "eth_requestAccounts"})) as string[];
        const issuedAt = Math.floor(Date.now() / 1000);
        const body = {campaignId: id, termId, url: url.trim(), note: memo.trim(), issuedAt};
        const signature = (await provider.request({method: "personal_sign", params: [submissionMessage(body), address]})) as string;
        const r = await submitMissionWork({...body, address, signature});
        if (r.ok) {
          setNote({ok: true, text: r.duplicate ? A.submittedDup : A.submitted});
          setUrl("");
          setMemo("");
          setReload((n) => n + 1);
        } else setNote({ok: false, text: apiErrorText(t, r, r.code ?? "")});
      } catch (err) {
        const code = (err as {code?: number | string})?.code;
        setNote({ok: false, text: code === 4001 ? A.claimFailed.rejected : code === "no_wallet" ? A.claimFailed.no_wallet : A.claimFailed.default});
      }
    });
  return (
    <>
      {task ? (
        <Section title={M.taskTitle} hint={M.taskHint}>
          <p className="rounded-[18px] bg-surface-2 px-4 py-3.5 text-[14px] leading-relaxed whitespace-pre-line text-fg">{task}</p>
        </Section>
      ) : null}
      {mine && mine.length > 0 ? (
        <Section title={M.mySubmissions} hint={M.subCount(mine.length)}>
          <ul className="space-y-2.5">
            {mine.map((x) => {
              const st = x.status ?? "pending";
              return (
                <li key={x.id} className="rounded-[18px] bg-surface-2 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <a href={safeHttpUrl(x.url) ?? "#"} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg hover:underline">
                      {x.url.replace(/^https?:\/\//, "")}
                    </a>
                    <Chip tone={st === "paid" ? "good" : st === "rejected" ? "bad" : "info"} dot>
                      {st === "paid" ? M.subPaid : st === "rejected" ? (x.resubmit === false ? M.subFinal : M.subAgain) : M.subPending}
                    </Chip>
                  </div>
                  {st === "rejected" && x.reason ? <p className="mt-2 text-[13px] text-fg">{x.reason}</p> : null}
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}
      <Section title={note?.ok ? M.reviewTitle : M.submitTitle}>
        <div className="space-y-2.5">
          <Field className="font-sans" value={url} placeholder={A.submitUrl} aria-label={A.submitUrl} onChange={(e) => setUrl(e.target.value)} />
          <Field className="font-sans" value={memo} maxLength={500} placeholder={A.submitNote} aria-label={A.submitNote} onChange={(e) => setMemo(e.target.value)} />
        </div>
        <Note note={note} />
        <p className="mt-2.5 text-[13px] text-dim">{A.manualWait}</p>
      </Section>
      <Foot>
        <button className={PRIMARY} disabled={busy || !url.trim()} onClick={submit}>
          {busy ? A.submitting : A.submitWork}
        </button>
      </Foot>
    </>
  );
}
