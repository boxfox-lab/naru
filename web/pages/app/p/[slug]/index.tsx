import Head from "next/head";
import Link from "next/link";
import {useRouter} from "next/router";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import Header from "@/components/Header";
import {OwnerGate, useOwnedProject} from "@/components/project/OwnerGate";
import {emptyDraft, MissionEditor, TemplatePicker} from "@/components/project/MissionEditor";
import {Button, Field, Input, Select, cx} from "@/components/ui";
import {MissionIcon} from "@/components/project/MissionIcon";
import {seasonStats} from "@/lib/core/seasonStats";
import {getInjectedProvider, isV2} from "@/lib/chain";
import {WALLET_REJECTED, addMissionTerm, extendDeadline, publishCampaignMeta, refundSeason, topUpTerm} from "@/lib/chain/fund";
import {ExtendDeadlineModal} from "@/components/project/ExtendDeadlineModal";
import {errorText, onChainToken, readPending, ruleCopy, useSigner, writePending, type PendingSeason} from "@/components/project/admin";
import {draftToTerm, type MissionDraft} from "@/lib/core/catalog";
import type {Project} from "@/lib/core/project";
import {amountText, formatUnits, resolveToken} from "@/lib/core/tokens";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {fetchChainCampaigns, grantMission, readMissionSubmissions} from "@/remotes";
import {readCampaign, readRefunded, readTerms} from "@/lib/chain/onchain";
import type {SubmissionRow} from "@/lib/core/submission";
import {safeHttpUrl} from "@/lib/utils/url";
import {apiErrorText} from "@/lib/i18n/format";

/**
 * 프로젝트 관리 — `/app/p/[slug]` (PROJECT-PAGES.md §6.4 · R-P5 · R-P9 · R-A3~A5).
 *
 * 소유 지갑으로 로그인한 사람만 쓴다. 숫자는 전부 체인 값이다 (캠페인 = 소유 지갑이 연 것).
 * 돈이 움직이는 일(예치 · 미션 추가 · 충전 · 회수)은 소유자의 브라우저 지갑이 서명한다 — 서버가 대신하지 않는다.
 * 그래서 **서명하는 지갑이 소유 지갑인지** 매번 본다 (M5 리뷰 M4).
 */
/** 체인에서 바로 읽은 숫자를 들고 있는 시간 — 색인기 틱(30초)과 확정 대기를 넉넉히 넘긴다 */
const FRESH_MS = 120_000;

export default function ProjectDashboard() {
  const t = useT();
  const A = t.project.admin;
  const D = A.dash;
  const router = useRouter();
  const slug = typeof router.query.slug === "string" ? router.query.slug : "";
  const {state, reload} = useOwnedProject(slug);
  const [seasons, setSeasons] = useState<Campaign[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(0);
  /* 시즌별 들어온 제출 수 — 할 일 띠에 올린다 */
  const [subs, setSubs] = useState<Record<number, number>>({});
  /* 끝난 v2 시즌이 회수한 양 — 체인 튜플이 v1 모양이라 따로 읽는다 (`readRefunded`) */
  const [refunded, setRefunded] = useState<Record<number, number>>({});
  /* 띠에서 누른 충전 · 검토를 그 시즌 판이 연다 */
  const [ask, setAsk] = useState<{id: number; termId: number; kind: "topup" | "review"} | null>(null);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  /*
   * 방금 tx 를 낸 시즌의 숫자 — 체인에서 바로 읽은 값. 목록은 색인기(`campaign_state`, 30초 틱 + 확정 대기)에서 오므로
   * 충전 직후 다시 읽어도 한동안 옛 예산이 보였다(같은 충전을 또 누르게 된다 · 2026-10-22 QA). 색인기가 따라잡을 동안만 덮어쓴다.
   */
  const [fresh, setFresh] = useState<Record<number, {at: number; funded: number; released: number; deadlineAt: number; terms: {budget: number; spent: number}[]}>>({});
  const freshen = useCallback((c: Campaign) => {
    const id = c.onchainId;
    if (id === undefined) return;
    const decimals = c.tokenDecimals ?? 18;
    void readCampaign(id, decimals).then(async (on) => {
      if (!on) return;
      const terms = await readTerms(id, on.termCount, decimals);
      if (terms.length !== on.termCount) return;
      setFresh((m) => ({...m, [id]: {at: Date.now(), funded: on.funded, released: on.released, deadlineAt: on.deadline * 1000, terms: terms.map((x) => ({budget: x.budget, spent: x.spent}))}}));
    });
  }, []);
  const changed = (c: Campaign) => () => {
    refresh();
    freshen(c);
  };

  const owner = state.status === "ok" ? state.project.owner : "";
  useEffect(() => {
    if (!owner) return;
    void fetchChainCampaigns(tick > 0)
      .catch(() => null)
      .then((list) => {
        const all = (list?.campaigns ?? []) as Campaign[];
        setSeasons(all.filter((c) => c.brandAddress?.toLowerCase() === owner.toLowerCase()).sort((a, b) => (b.onchainId ?? 0) - (a.onchainId ?? 0)));
        setLoaded(true);
      });
  }, [owner, tick]);

  const project = state.status === "ok" ? state.project : null;
  const now = Date.now();
  const shown = seasons.map((c) => {
    const f = c.onchainId !== undefined ? fresh[c.onchainId] : undefined;
    if (!f || now - f.at > FRESH_MS) return c;
    /* 새로 더한 미션은 메타가 붙어야 그릴 수 있다 — 있는 줄만 덮는다 */
    return {...c, funded: f.funded, released: f.released, deadlineAt: f.deadlineAt, terms: c.terms.map((x, i) => (f.terms[i] ? {...x, ...f.terms[i]} : x))};
  });
  const live = shown.filter((c) => seasonStats(c, now).active);
  const ended = shown.filter((c) => !seasonStats(c, now).active);
  const endedKey = ended.map((c) => `${c.onchainId}:${c.released}`).join(",");
  useEffect(() => {
    let alive = true;
    for (const c of ended) {
      if (c.onchainId === undefined) continue;
      void readRefunded(c.onchainId, c.tokenDecimals ?? 18).then((n) => alive && n !== null && setRefunded((m) => (m[c.onchainId!] === n ? m : {...m, [c.onchainId!]: n})));
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endedKey, tick]);
  /* 회수할 수 있는 양 = 예치 − 적립 − 이미 회수한 것 */
  const refundable = (c: Campaign) => c.funded - c.released - (refunded[c.onchainId ?? -1] ?? 0);

  /* 할 일은 위로 (§1 원칙 3) — 검토 대기 · 예산 바닥 임박 · 회수 가능 */
  const todos: {key: string; text: string; onClick: () => void}[] = [];
  for (const c of live) {
    const n = subs[c.onchainId!] ?? 0;
    const manual = c.terms.findIndex((x) => x.mission?.template === "manual");
    if (n > 0 && manual >= 0) todos.push({key: `s${c.id}`, text: D.todoSubmissions(n), onClick: () => setAsk({id: c.onchainId!, termId: manual, kind: "review"})});
    seasonStats(c, now).terms.forEach((x) => {
      const term = c.terms[x.termId];
      if (!x.low || !term.mission) return;
      const pct = Math.round((x.left / term.budget) * 100);
      todos.push({key: `l${c.id}-${x.termId}`, text: D.todoLow(t.project.template[term.mission.template], pct), onClick: () => setAsk({id: c.onchainId!, termId: x.termId, kind: "topup"})});
    });
  }
  for (const c of ended) {
    if (refundable(c) > 0 && now > seasonStats(c, now).end + c.claimGraceDays * 86_400_000) {
      todos.push({key: `r${c.id}`, text: D.todoRefund(amountText(refundable(c), resolveToken(c.token, c.tokenRate))), onClick: () => document.getElementById(`season-${c.id}`)?.scrollIntoView({behavior: "smooth"})});
    }
  }

  if (state.status !== "ok" && state.status !== "loading") return <OwnerGate state={state} onLogin={reload} />;

  return (
    <>
      <Head>
        <title>{project ? A.dashboardTitle(project.name) : "NARU"}</title>
      </Head>
      <Header />
      <main className="mx-auto max-w-[1160px] px-4 py-10 sm:px-6">
        {!project ? null : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <ProjectLogo project={project} />
                <div className="min-w-0">
                  <h1 className="text-[24px] leading-tight font-bold text-fg">{project.name}</h1>
                  <p className="text-[13px] text-dim">narupay.com/{project.slug}</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Link href={`/${project.slug}`} className="inline-flex h-11 items-center px-4 text-[14px] font-bold text-fg hover:text-tide">
                  {A.viewPage} ↗
                </Link>
                {/* 정보는 공개 페이지에서 그 자리에서 고친다 (SCREENS-PROJECT.md §2.7) */}
                <Link href={`/${project.slug}?edit`} className="inline-flex h-11 items-center px-4 text-[14px] font-bold text-fg hover:text-tide">
                  {A.editInfo}
                </Link>
                {/* 진행 중 시즌이 있으면 보조 버튼 */}
                <Link
                  href={`/app/p/${project.slug}/season`}
                  className={cx("inline-flex h-11 items-center rounded-full px-5 text-[14px] font-bold", live.length > 0 ? "bg-surface-2 text-fg hover:bg-fg/10" : "bg-fg text-white hover:bg-fg/90")}
                >
                  {A.newSeason}
                </Link>
              </div>
            </div>

            {todos.length > 0 ? (
              <div className="mt-6 flex flex-wrap gap-3">
                {todos.map((x) => (
                  <button key={x.key} onClick={x.onClick} className="h-11 rounded-[14px] bg-[#fbeedd] px-4 text-[14px] font-bold text-fg hover:bg-[#f7e2c6]">
                    {x.text}
                  </button>
                ))}
              </div>
            ) : null}

            <PendingRepublish project={project} onDone={refresh} />
            {loaded && seasons.length === 0 ? (
              <p className="mt-8 text-[14px] text-muted">
                {A.noSeasons}{" "}
                <Link href={`/app/p/${project.slug}/season`} className="font-bold text-tide">
                  {A.newSeason} →
                </Link>
              </p>
            ) : null}

            <div className="mt-6 space-y-5">
              {live.map((c) => (
                <SeasonPanel
                  key={c.id}
                  c={c}
                  owner={project.owner}
                  onChanged={changed(c)}
                  onSubmissions={(n) => setSubs((m) => (m[c.onchainId!] === n ? m : {...m, [c.onchainId!]: n}))}
                  ask={ask?.id === c.onchainId ? ask : null}
                  onAsked={() => setAsk(null)}
                />
              ))}
            </div>
            {ended.length > 0 ? (
              <ul className="mt-5 space-y-3">
                {ended.map((c) => (
                  <PastSeason key={c.id} c={c} left={refundable(c)} owner={project.owner} onChanged={changed(c)} />
                ))}
              </ul>
            ) : null}
          </>
        )}
      </main>
    </>
  );
}

function ProjectLogo({project}: {project: Project}) {
  const logo = safeHttpUrl(project.logo);
  return logo ? (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img src={logo} alt="" className="size-14 shrink-0 rounded-[18px] object-cover" />
  ) : (
    <span className="flex size-14 shrink-0 items-center justify-center rounded-[18px] bg-[#fdeedd] text-[20px] font-bold text-lantern">{project.name.slice(0, 1).toUpperCase()}</span>
  );
}

/** 금액에서 숫자만 — 표 · 큰 숫자 옆에 단위를 따로 붙인다 */
function numOnly(c: Campaign, krw: number) {
  const token = resolveToken(c.token, c.tokenRate);
  const text = formatUnits(krw, token);
  return text.endsWith(` ${token.symbol}`) ? text.slice(0, -token.symbol.length - 1) : text;
}

function Modal({title, onClose, children}: {title: string; onClose: () => void; children: React.ReactNode}) {
  const D = useT().project.admin.dash;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true">
      <button aria-label={D.close} tabIndex={-1} className="absolute inset-0 cursor-default bg-fg/35" onClick={onClose} />
      <div className="rise relative max-h-[90vh] w-full overflow-y-auto rounded-t-[28px] bg-surface p-6 sm:max-w-[480px] sm:rounded-[28px]">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[18px] font-bold text-fg">{title}</h2>
          <button onClick={onClose} aria-label={D.close} className="flex size-9 items-center justify-center rounded-full bg-surface-2 text-muted hover:text-fg">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}



/** 시즌 판에서 서명이 필요한 일을 돌리는 공용 틀 — 서명 지갑이 소유 지갑인지 보고, 결과를 한 줄로 */
function useRunner(owner: string, onChanged: () => void) {
  const t = useT();
  const sign = useSigner(owner);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string; soft?: boolean} | null>(null);
  const run = async (fn: (account: string) => Promise<{ok: boolean; error?: string}>) => {
    setBusy(true);
    setNote(null);
    const s = await sign();
    const r = "error" in s ? {ok: false, error: s.error} : await fn(s.account);
    setBusy(false);
    setNote(r.ok ? {ok: true, text: t.project.admin.saved} : {ok: false, text: errorText(t, r.error ?? ""), soft: r.error === WALLET_REJECTED});
    if (r.ok) onChanged();
    return r.ok;
  };
  return {busy, note, run};
}

/**
 * 진행 중 시즌 — 주인공은 남은 예산 하나 (SCREENS-PROJECT.md §2.2). 그 아래 소진 예상 한 줄 · 예산 막대 한 줄 ·
 * 미션 표. 참여자 · 적립 · 총 예치는 오른쪽 작은 글씨다.
 */
function SeasonPanel({
  c,
  owner,
  onChanged,
  onSubmissions,
  ask,
  onAsked,
}: {
  c: Campaign;
  owner: string;
  onChanged: () => void;
  onSubmissions: (n: number) => void;
  ask: {termId: number; kind: "topup" | "review"} | null;
  onAsked: () => void;
}) {
  const t = useT();
  const A = t.project.admin;
  const D = A.dash;
  const {busy, note, run} = useRunner(owner, onChanged);
  const [adding, setAdding] = useState<MissionDraft | null>(null);
  const [topUp, setTopUp] = useState<number | null>(null);
  const [review, setReview] = useState<number | null>(null);
  const [extending, setExtending] = useState(false);
  /* 미션(항목)별 제출 수 — 확인 미션이 둘이면 각자 센다 */
  const [subs, setSubs] = useState<Record<number, number>>({});
  const st = seasonStats(c);
  const token = resolveToken(c.token, c.tokenRate);
  const isMission = c.terms.some((x) => x.mission);
  const tweetSources = c.terms.flatMap((x, i): [number, string][] => (x.mission?.template === "tweet" ? [[i, t.project.template.tweet]] : []));
  const manual = c.terms.findIndex((x) => x.mission?.template === "manual");
  const refundAt = st.end + c.claimGraceDays * 86_400_000;
  const date = (ms: number) => {
    const d = new Date(ms);
    return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  };

  /* 들어온 제출 수 — 지급한 제출도 남아 있다(넘김 · 지급 상태는 아직 없다 · §2.6). 그래서 "검토 대기" 가 아니라 "제출" 로 센다 */
  useEffect(() => {
    if (manual < 0) return;
    let live = true;
    void readMissionSubmissions(c.onchainId!).then((r) => {
      if (!live || !r.items) return;
      const per: Record<number, number> = {};
      for (const it of r.items) per[it.termId] = (per[it.termId] ?? 0) + 1;
      setSubs(per);
      onSubmissions(r.items.length);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.onchainId, manual]);

  useEffect(() => {
    if (!ask) return;
    if (ask.kind === "topup") setTopUp(ask.termId);
    else setReview(ask.termId);
    onAsked();
  }, [ask, onAsked]);

  /*
   * 미션 추가 = **메타 먼저, 체인 나중** (M5 리뷰 H1). 메타 발급이 실패하면 아무것도 안 바뀐 것이고,
   * 체인 추가가 실패하면 메타에 체인보다 항목이 하나 더 있을 뿐이다 — 읽는 쪽은 체인 항목만 대조한다.
   */
  const addMission = (draft: MissionDraft) =>
    run(async (account) => {
      const term = draftToTerm(draft, c.terms.length, ruleCopy(t));
      const updated = onChainToken({...c, terms: [...c.terms, term]});
      const meta = await publishCampaignMeta(getInjectedProvider(), account, updated, c.onchainId!);
      if (meta.error) return {ok: false, error: meta.error};
      const added = await addMissionTerm(getInjectedProvider(), account, onChainToken(c), term);
      if (added.ok) setAdding(null);
      return added;
    });

  const pct = (n: number) => `${st.budget > 0 ? Math.max(0, (n / st.budget) * 100) : 0}%`;
  return (
    <article className="plate px-5 py-6 sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[19px] font-bold text-fg">{c.title}</h2>
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-tide/10 px-3 text-[12px] font-bold text-tide">
            <span className="size-1.5 rounded-full bg-current" />
            {D.active}
          </span>
        </div>
        <span className="flex items-center gap-4">
          <span className="tnum text-[13px] text-dim">
            {date(c.createdAt)} – {date(st.end)} · {token.symbol}
          </span>
          {/* v2 2.1.0 부터 — v1 에는 늘리는 함수가 없다 */}
          {c.onchainId !== undefined && isV2(c.onchainId) ? (
            <button onClick={() => setExtending(true)} className="text-[14px] font-bold text-fg hover:text-tide">
              {D.extend.open}
            </button>
          ) : null}
        </span>
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="text-[13px] text-muted">{D.leftTitle}</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="tnum text-[40px] leading-none font-bold tracking-tight text-fg">{numOnly(c, st.left)}</span>
            <span className="text-[14px] text-dim">{token.symbol}</span>
          </p>
          <p className="tnum mt-2 text-[14px] text-muted">
            {st.spent > 0 ? D.pace(numOnly(c, Math.round(st.perDay)), st.leftAtEnd > 0 ? numOnly(c, Math.round(st.leftAtEnd)) : null) : D.paceNone}
          </p>
        </div>
        <dl className="flex gap-8">
          {(
            [
              [D.participants, c.joined === undefined ? "—" : D.people(c.joined)],
              [D.accrued, numOnly(c, st.spent)],
              [D.deposited, numOnly(c, st.budget)],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="text-[12px] text-dim">{k}</dt>
              <dd className="tnum mt-0.5 text-[16px] font-bold text-fg">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* 예산 막대 한 줄 — 지금까지 적립 · 마감까지 예상 · 남을 돈. 차트는 두지 않는다 (주인공은 숫자다) */}
      <div className="mt-6 flex h-2 gap-0.5 overflow-hidden rounded-full bg-surface-2">
        <span className="bg-tide" style={{width: pct(st.spent)}} />
        <span className="bg-tide/35" style={{width: pct(st.projected - st.spent)}} />
      </div>
      <p className="tnum mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-muted">
        <Legend dot="bg-tide" label={D.barSpent} value={numOnly(c, st.spent)} />
        <Legend dot="bg-tide/35" label={D.barProjected} value={numOnly(c, Math.round(st.projected - st.spent))} />
        <Legend dot="bg-surface-2" label={D.barLeft} value={numOnly(c, Math.round(st.leftAtEnd))} />
      </p>

      <div className="mt-8 overflow-x-auto">
        <table className="w-full text-[14px] sm:min-w-[640px]">
          <thead>
            <tr className="text-left text-[12px] text-dim">
              <th className="pb-2 font-normal">{D.colMission}</th>
              <th className="hidden pb-2 text-right font-normal sm:table-cell">{D.colPrice}</th>
              <th className="pb-2 pl-3 font-normal sm:pl-6">{D.colDone}</th>
              <th className="pb-2 text-right font-normal">{D.colLeft}</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody>
            {c.terms.map((term, i) => {
              const x = st.terms[i];
              /* 기준이 게시 유지인 초대는 '친구 유지 보너스' — 같은 '친구 초대' 가 두 줄로 보였다 */
              const keepRef = term.mission?.template === "referral" && c.terms[term.mission.params.source as number]?.mission?.template === "keep_post";
              const name = term.mission ? (keepRef ? t.project.referralKeep.title : t.project.template[term.mission.template]) : term.label;
              return (
                <tr key={term.id}>
                  <td className="py-2.5">
                    <span className="flex items-center gap-2 sm:gap-3">
                      {term.mission ? <MissionIcon template={term.mission.template} /> : null}
                      <span className="font-bold text-fg">{name}</span>
                    </span>
                  </td>
                  <td className="tnum hidden py-2.5 text-right text-fg sm:table-cell">{numOnly(c, term.unitPrice)}</td>
                  <td className="py-2.5 pl-3 sm:pl-6">
                    <span className="tnum block text-[13px] font-bold text-fg">
                      {x.done.toLocaleString("en-US")} / {x.cap.toLocaleString("en-US")}
                    </span>
                    <span className="mt-1 block h-1.5 w-16 overflow-hidden rounded-full bg-surface-2 sm:w-44">
                      <span className={cx("block h-full rounded-full", x.low ? "bg-lantern" : "bg-tide")} style={{width: `${x.cap ? Math.min(100, (x.done / x.cap) * 100) : 0}%`}} />
                    </span>
                  </td>
                  <td className={cx("tnum py-2.5 text-right", x.low ? "font-bold text-lantern" : "text-fg")}>{numOnly(c, x.left)}</td>
                  <td className="py-2.5 pl-2 text-right sm:pl-4">
                    {term.mission?.template === "manual" ? (
                      <button onClick={() => setReview(i)} className="h-9 rounded-full bg-surface-2 px-4 text-[13px] font-bold whitespace-nowrap text-fg hover:bg-fg/10">
                        {D.review(subs[i] ?? 0)}
                      </button>
                    ) : isMission && Date.now() < refundAt ? (
                      /* 충전은 미션 시즌만 — 옛 캠페인은 단가가 원화 환산이라 입력 단위가 갈린다 */
                      <button onClick={() => setTopUp(i)} className="h-9 rounded-full bg-surface-2 px-4 text-[13px] font-bold whitespace-nowrap text-fg hover:bg-fg/10">
                        {A.topUp}
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isMission ? (
        <div className="mt-4">
          {adding ? (
            <div className="space-y-3">
              <MissionEditor draft={adding} onChange={setAdding} onRemove={() => setAdding(null)} tweetSources={tweetSources} />
              <Button size="sm" disabled={busy} onClick={() => addMission(adding)}>
                {busy ? A.saving : A.addMission}
              </Button>
            </div>
          ) : (
            <details>
              <summary className="cursor-pointer list-none px-1 py-2 text-[14px] font-bold text-fg">{D.addMission}</summary>
              <div className="mt-2">
                <TemplatePicker
                  onPick={(tpl) => {
                    const d = emptyDraft(tpl, tweetSources[0]?.[0] ?? 0);
                    /* 진행 중에 넣는 매일 체크인은 남은 날만큼 */
                    setAdding(d.template === "daily_checkin" ? {...d, days: Math.max(1, st.daysLeft)} : d);
                  }}
                />
              </div>
            </details>
          )}
        </div>
      ) : null}
      {note ? <p className={`mt-3 text-[13px] ${note.ok ? "text-tide" : note.soft ? "text-dim" : "text-alert"}`}>{note.text}</p> : null}

      {topUp !== null ? (
        <TopUpModal
          c={c}
          termId={topUp}
          busy={busy}
          onClose={() => setTopUp(null)}
          onTopUp={async (amount) => {
            if (await run((account) => topUpTerm(getInjectedProvider(), account, onChainToken(c), topUp, amount))) setTopUp(null);
          }}
        />
      ) : null}
      {extending ? (
        <ExtendDeadlineModal
          c={c}
          busy={busy}
          onClose={() => setExtending(false)}
          onExtend={async (sec) => {
            if (await run((account) => extendDeadline(getInjectedProvider(), account, onChainToken(c), sec))) setExtending(false);
          }}
          onTopUp={() => {
            setExtending(false);
            /* 남은 예산이 가장 적은 미션부터 — 충전은 미션마다다 */
            const lowest = st.terms.filter((x) => c.terms[x.termId].mission && c.terms[x.termId].mission!.template !== "manual").sort((a, b) => a.left - b.left)[0];
            if (lowest) setTopUp(lowest.termId);
          }}
        />
      ) : null}
      {review !== null ? (
        <Modal
          title={t.project.template.manual}
          onClose={() => {
            /* 지급했으면 완료 수 · 남은 예산이 바뀐다 */
            setReview(null);
            onChanged();
          }}
        >
          <GrantPanel c={c} initialTerm={review} />
        </Modal>
      ) : null}
    </article>
  );
}

function Legend({dot, label, value}: {dot: string; label: string; value: string}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx("size-2 rounded-full", dot)} />
      {label}
      <span className="font-bold text-fg">{value}</span>
    </span>
  );
}

/** 충전 — 건수로 고른다. 충전할 양은 건수 × 건당 보상이다 (§2.5). 서명은 승인 · 충전 두 번 */
function TopUpModal({c, termId, busy, onClose, onTopUp}: {c: Campaign; termId: number; busy: boolean; onClose: () => void; onTopUp: (amount: number) => void}) {
  const t = useT();
  const D = t.project.admin.dash;
  const term = c.terms[termId];
  const token = resolveToken(c.token, c.tokenRate);
  const [count, setCount] = useState("100");
  const n = Number(count);
  const okCount = Number.isSafeInteger(n) && n > 0;
  const left = Math.max(0, term.budget - term.spent);
  const name = term.mission ? t.project.template[term.mission.template] : term.label;
  return (
    <Modal title={D.topUpTitle(name)} onClose={onClose}>
      <dl className="mt-5 space-y-3 rounded-[18px] bg-surface-2 px-4 py-4 text-[13px]">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">{D.unitPrice}</dt>
          <dd className="tnum font-bold text-fg">{amountText(term.unitPrice, token)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">{D.colLeft}</dt>
          <dd className="tnum font-bold text-lantern">{D.leftValue(amountText(left, token), Math.floor(left / term.unitPrice))}</dd>
        </div>
      </dl>
      <div className="mt-5 flex items-end justify-between gap-4">
        <label className="block">
          <span className="text-[12px] text-muted">{D.addCount}</span>
          <input
            type="number"
            min={1}
            step={1}
            value={count}
            onChange={(e) => setCount(e.target.value)}
            className="tnum mt-1.5 block w-36 rounded-[14px] bg-surface-2 px-4 py-3 text-base text-fg outline-none focus:ring-2 focus:ring-tide sm:text-[14px]"
          />
        </label>
        <p className="text-right">
          <span className="block text-[12px] text-muted">{D.topUpAmount}</span>
          <span className="tnum text-[16px] font-bold text-fg">{okCount ? amountText(n * term.unitPrice, token) : "—"}</span>
        </p>
      </div>
      <button
        disabled={busy || !okCount}
        onClick={() => onTopUp(n * term.unitPrice)}
        className="mt-6 h-12 w-full rounded-full bg-fg text-[15px] font-bold text-white hover:bg-fg/90 disabled:bg-fg/25"
      >
        {busy ? t.project.admin.saving : D.topUpButton}
      </button>
    </Modal>
  );
}

/** 지난 시즌 — 접힌 줄 하나. 회수할 게 있으면 그 버튼 (§2.2) */
function PastSeason({c, left, owner, onChanged}: {c: Campaign; left: number; owner: string; onChanged: () => void}) {
  const t = useT();
  const A = t.project.admin;
  const D = A.dash;
  const {busy, note, run} = useRunner(owner, onChanged);
  const token = resolveToken(c.token, c.tokenRate);
  const refundAt = seasonStats(c).end + c.claimGraceDays * 86_400_000;
  return (
    <li id={`season-${c.id}`} className="rounded-[22px] bg-surface-2 px-5 py-4 sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] font-bold text-fg">
          {c.title} <span className="ml-2 text-[12px] font-normal text-dim">{D.ended}</span>
        </p>
        {/* 다 돌려받았으면 버튼을 거둔다 — 다시 누르면 되돌려진다 */}
        {left <= 0 ? (
          <span className="text-[13px] text-dim">{D.refunded}</span>
        ) : Date.now() > refundAt ? (
          <button disabled={busy} onClick={() => run((account) => refundSeason(getInjectedProvider(), account, c))} className="text-[14px] font-bold text-fg hover:text-tide disabled:text-dim">
            {busy ? A.saving : `${A.refund} · ${amountText(left, token)}`}
          </button>
        ) : (
          <span className="text-[13px] text-dim">{A.refundFrom(new Date(refundAt).toLocaleDateString())}</span>
        )}
      </div>
      {note ? <p className={`mt-2 text-[12px] ${note.ok ? "text-tide" : note.soft ? "text-dim" : "text-alert"}`}>{note.text}</p> : null}
    </li>
  );
}

/**
 * 프로젝트 확인 미션 지급 — 확인한 참여자에게 준다 (`/api/mission/grant`).
 * 서버가 세션 지갑이 이 시즌을 예치한 지갑인지 본다. 지갑 서명은 필요 없다 — 발급 · 가스는 어테스터가 낸다.
 */
function GrantPanel({c, initialTerm}: {c: Campaign; initialTerm?: number}) {
  const t = useT();
  const A = t.project.admin;
  const manual = c.terms.flatMap((x, i): number[] => (x.mission?.template === "manual" ? [i] : []));
  const [termId, setTermId] = useState(initialTerm ?? manual[0]);
  const [to, setTo] = useState("");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  const task = (i: number) => String(c.terms[i]?.mission?.params.task ?? "").slice(0, 40);
  /* 들어온 제출 — 색인 서버의 공개 목록. 지급한 사람을 지우지는 않는다(지급 여부는 체인이 막는다) */
  const [subs, setSubs] = useState<SubmissionRow[] | null | "error">(null);
  useEffect(() => {
    let live = true;
    readMissionSubmissions(c.onchainId!, termId).then((r) => live && setSubs(r.items ?? "error"));
    return () => {
      live = false;
    };
  }, [c.onchainId, termId, note]);
  const grant = async (who: string, why: string) => {
    setBusy(true);
    setNote(null);
    const r = await grantMission({campaignId: c.onchainId!, termId, to: who, ref: why || undefined});
    setBusy(false);
    if (r.status === "paid" && r.recipient) {
      setTo("");
      setRef("");
      setNote({ok: true, text: A.granted(r.recipient)});
    } else {
      setNote({ok: false, text: apiErrorText(t, r, r.status)});
    }
  };
  return (
    <div className="mt-4">
      <p className="text-[14px] font-bold text-fg">{A.grantTitle}</p>
      <p className="mt-1 text-[12px] text-dim">{A.grantHow}</p>
      <div className="mt-3 space-y-3">
        {manual.length > 1 ? (
          <Field label={A.grantMission}>
            <Select value={termId} onChange={(e) => setTermId(Number(e.target.value))}>
              {manual.map((i) => (
                <option key={i} value={i}>
                  #{i + 1} {task(i)}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {subs === "error" ? <p className="text-[12px] text-dim">{A.submissionsUnreadable}</p> : null}
        {Array.isArray(subs) ? (
          <div>
            <p className="text-[12px] font-bold text-muted">{subs.length ? A.submissionsTitle(subs.length) : A.submissionsEmpty}</p>
            <ul className="mt-1 max-h-64 space-y-1 overflow-y-auto">
              {subs.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="min-w-0 truncate text-muted">
                    {s.address.slice(0, 6)}…{s.address.slice(-4)} ·{" "}
                    <a href={safeHttpUrl(s.url) ?? "#"} target="_blank" rel="noreferrer noopener" className="text-tide">
                      {s.url}
                    </a>
                    {s.note ? ` · ${s.note}` : ""}
                  </span>
                  {/* 이름대로 그 자리에서 지급한다. 전에는 아래 칸만 채워서, 누르고 끝난 줄 알았다 (2026-10-22 QA) */}
                  <button type="button" disabled={busy} className="shrink-0 font-bold text-tide disabled:text-dim" onClick={() => void grant(s.address, s.url)}>
                    {A.grantThis}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <Field label={A.grantTo}>
          <Input value={to} placeholder="0x… / @handle" onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label={A.grantRef}>
          <Input value={ref} maxLength={200} onChange={(e) => setRef(e.target.value)} />
        </Field>
        <Button
          size="sm"
          disabled={busy || !to.trim()}
          onClick={() => void grant(to.trim(), ref.trim())}
        >
          {busy ? A.granting : A.grant}
        </Button>
        {note ? <p className={`text-[12px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}
      </div>
    </div>
  );
}

/**
 * 예치는 됐는데 메타 발급이 실패한 시즌 — 새로고침해도 다시 올릴 수 있게 남겨 둔다 (M5 리뷰 M1).
 * 새 시즌 화면(`./season`)이 남기고, 여기서 다시 올린다.
 */
function PendingRepublish({project, onDone}: {project: Project; onDone: () => void}) {
  const t = useT();
  const A = t.project.admin;
  const sign = useSigner(project.owner);
  const [pending, setPending] = useState<PendingSeason | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string; soft?: boolean} | null>(null);
  useEffect(() => setPending(readPending(project.owner)), [project.owner]);
  if (!pending) return null;
  return (
    <section className="mt-6 rounded-[22px] bg-alert/8 px-5 py-4">
      <p className="text-[13px] text-alert">{A.republishWhy}</p>
      <p className="mt-1 text-[14px] font-bold text-fg">
        #{pending.onchainId} {pending.campaign.title}
      </p>
      <Button
        className="mt-3"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setNote(null);
          const s = await sign();
          if ("error" in s) return setNote({ok: false, text: s.error});
          setBusy(true);
          const r = await publishCampaignMeta(getInjectedProvider(), s.account, pending.campaign, pending.onchainId);
          setBusy(false);
          if (r.error) return setNote({ok: false, text: errorText(t, r.error), soft: r.error === WALLET_REJECTED});
          writePending(project.owner, null);
          setPending(null);
          onDone();
        }}
      >
        {busy ? A.stepPublish : A.republish}
      </Button>
      {note ? <p className={`mt-2 text-[13px] ${note.ok ? "text-tide" : note.soft ? "text-dim" : "text-alert"}`}>{note.text}</p> : null}
    </section>
  );
}
