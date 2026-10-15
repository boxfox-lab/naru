import Head from "next/head";
import Link from "next/link";
import {useRouter} from "next/router";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import Header from "@/components/Header";
import {emptyDraft, MissionEditor, TemplatePicker} from "@/components/project/MissionEditor";
import {Button, Field, Input, Select, cx} from "@/components/ui";
import {MissionIcon} from "@/components/project/MissionIcon";
import {seasonStats} from "@/lib/core/seasonStats";
import {useWallet} from "@/hooks/useWallet";
import {getInjectedProvider, switchToGiwa} from "@/lib/chain";
import {addMissionTerm, publishCampaignMeta, refundSeason, STALE_TERMS, topUpTerm, UNJUDGED_TERM} from "@/lib/chain/fund";
import {draftToTerm, seasonCampaign, seasonProblem, type MissionDraft, type RuleCopy} from "@/lib/core/catalog";
import type {Project} from "@/lib/core/project";
import {amountText, formatUnits, resolveToken} from "@/lib/core/tokens";
import type {Campaign} from "@/lib/core/types";
import {runFunding, type FundStep} from "@/lib/flows/funding";
import {useT} from "@/lib/i18n";
import {fetchChainCampaigns, grantMission, readMissionSubmissions, readMyProject} from "@/remotes";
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
export default function ProjectDashboard() {
  const t = useT();
  const A = t.project.admin;
  const D = A.dash;
  const router = useRouter();
  const slug = typeof router.query.slug === "string" ? router.query.slug : "";
  const [state, setState] = useState<{status: "loading" | "unreadable" | "not_owner"} | {status: "ok"; project: Project}>({status: "loading"});
  const [seasons, setSeasons] = useState<Campaign[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(0);
  const [creating, setCreating] = useState(false);
  /* 시즌별 들어온 제출 수 — 할 일 띠에 올린다 */
  const [subs, setSubs] = useState<Record<number, number>>({});
  /* 띠에서 누른 충전 · 검토를 그 시즌 판이 연다 */
  const [ask, setAsk] = useState<{id: number; termId: number; kind: "topup" | "review"} | null>(null);
  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!slug) return;
    void readMyProject().then(async (r) => {
      /* 못 읽은 것과 "주인이 아님" 을 구분한다 — 주인에게 "새로 만드세요" 라고 하지 않게 (M5 리뷰 LOW) */
      if (r?.status === "unreadable") return setState({status: "unreadable"});
      const mine = r?.project?.slug === slug ? r.project : null;
      if (!mine) return setState({status: "not_owner"});
      setState({status: "ok", project: mine});
      const list = await fetchChainCampaigns(tick > 0).catch(() => null);
      const all = (list?.campaigns ?? []) as Campaign[];
      setSeasons(
        all
          .filter((c) => c.brandAddress?.toLowerCase() === mine.owner.toLowerCase())
          .sort((a, b) => (b.onchainId ?? 0) - (a.onchainId ?? 0)),
      );
      setLoaded(true);
    });
  }, [slug, tick]);

  const project = state.status === "ok" ? state.project : null;
  const now = Date.now();
  const live = seasons.filter((c) => seasonStats(c, now).active);
  const ended = seasons.filter((c) => !seasonStats(c, now).active);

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
    if (c.funded > c.released && now > seasonStats(c, now).end + c.claimGraceDays * 86_400_000) {
      todos.push({key: `r${c.id}`, text: D.todoRefund(amountText(c.funded - c.released, resolveToken(c.token, c.tokenRate))), onClick: () => document.getElementById(`season-${c.id}`)?.scrollIntoView({behavior: "smooth"})});
    }
  }

  return (
    <>
      <Head>
        <title>{project ? A.dashboardTitle(project.name) : "NARU"}</title>
      </Head>
      <Header />
      <main className="mx-auto max-w-[1160px] px-4 py-10 sm:px-6">
        {state.status === "loading" ? null : state.status === "unreadable" ? (
          <p className="text-[14px] text-muted">{t.errors.project_unreadable}</p>
        ) : !project ? (
          <p className="text-[14px] text-muted">
            {A.notOwner}{" "}
            <Link href="/app/projects/new" className="font-bold text-tide">
              {A.createTitle} →
            </Link>
          </p>
        ) : (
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
                <button
                  onClick={() => setCreating((v) => !v)}
                  className={cx("inline-flex h-11 items-center rounded-full px-5 text-[14px] font-bold", live.length > 0 ? "bg-surface-2 text-fg hover:bg-fg/10" : "bg-fg text-white hover:bg-fg/90")}
                >
                  {A.newSeason}
                </button>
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

            {creating || (loaded && seasons.length === 0) ? <NewSeason project={project} onOpened={() => (setCreating(false), refresh())} /> : null}

            <div className="mt-6 space-y-5">
              {live.map((c) => (
                <SeasonPanel
                  key={c.id}
                  c={c}
                  owner={project.owner}
                  onChanged={refresh}
                  onSubmissions={(n) => setSubs((m) => (m[c.onchainId!] === n ? m : {...m, [c.onchainId!]: n}))}
                  ask={ask?.id === c.onchainId ? ask : null}
                  onAsked={() => setAsk(null)}
                />
              ))}
            </div>
            {ended.length > 0 ? (
              <ul className="mt-5 space-y-3">
                {ended.map((c) => (
                  <PastSeason key={c.id} c={c} owner={project.owner} onChanged={refresh} />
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

/**
 * 서명할 지갑. `connect` 는 **연결된 뒤의 주소를 돌려준다** — 렌더 때 잡아 둔 값은 연결 전 `null` 이라,
 * 그걸로 예치하면 체인에 안 나가고 성공처럼 보였다 (M5 리뷰 H2). 소유 지갑이 아니면 null.
 */
function useSigner(owner: string) {
  const wallet = useWallet();
  const t = useT();
  return async (): Promise<{account: string} | {error: string}> => {
    const provider = getInjectedProvider();
    if (!provider) return {error: t.auth.wallet.notFound};
    if (!wallet.account) await wallet.connect();
    const accounts = (await provider.request({method: "eth_accounts"}).catch(() => [])) as string[];
    const account = accounts?.[0];
    if (!account) return {error: t.auth.wallet.notFound};
    if (account.toLowerCase() !== owner.toLowerCase()) return {error: t.project.admin.wrongWallet(owner)};
    await switchToGiwa(provider).catch(() => {});
    return {account};
  };
}

function ruleCopy(t: ReturnType<typeof useT>): RuleCopy {
  return t.project.admin.rule;
}

/** 우리가 만든 오류 문구만 옮긴다. 나머지는 지갑 · 체인 원문이다 */
function errorText(t: ReturnType<typeof useT>, error: string): string {
  if (error === UNJUDGED_TERM) return t.errors.unjudged_term;
  if (error === STALE_TERMS) return t.project.admin.staleTerms;
  return error;
}

/** 관리 작업은 체인의 실제 토큰 주소로 한다 — 메타의 `tokenAddress` 는 광고주가 적은 값이다 */
const onChainToken = (c: Campaign): Campaign => ({...c, tokenAddress: c.chainToken ?? c.tokenAddress});

/** 시즌 판에서 서명이 필요한 일을 돌리는 공용 틀 — 서명 지갑이 소유 지갑인지 보고, 결과를 한 줄로 */
function useRunner(owner: string, onChanged: () => void) {
  const t = useT();
  const sign = useSigner(owner);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  const run = async (fn: (account: string) => Promise<{ok: boolean; error?: string}>) => {
    setBusy(true);
    setNote(null);
    const s = await sign();
    const r = "error" in s ? {ok: false, error: s.error} : await fn(s.account);
    setBusy(false);
    setNote(r.ok ? {ok: true, text: t.project.admin.saved} : {ok: false, text: errorText(t, r.error ?? "")});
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
  const [subs, setSubs] = useState<number | null>(null);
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
      setSubs(r.items.length);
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
        <span className="tnum text-[13px] text-dim">
          {date(c.createdAt)} – {date(st.end)} · {token.symbol}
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
        <table className="w-full min-w-[640px] text-[14px]">
          <thead>
            <tr className="text-left text-[12px] text-dim">
              <th className="pb-2 font-normal">{D.colMission}</th>
              <th className="pb-2 text-right font-normal">{D.colPrice}</th>
              <th className="pb-2 pl-6 font-normal">{D.colDone}</th>
              <th className="pb-2 text-right font-normal">{D.colLeft}</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody>
            {c.terms.map((term, i) => {
              const x = st.terms[i];
              const name = term.mission ? t.project.template[term.mission.template] : term.label;
              return (
                <tr key={term.id}>
                  <td className="py-2.5">
                    <span className="flex items-center gap-3">
                      {term.mission ? <MissionIcon template={term.mission.template} /> : null}
                      <span className="font-bold text-fg">{name}</span>
                    </span>
                  </td>
                  <td className="tnum py-2.5 text-right text-fg">{numOnly(c, term.unitPrice)}</td>
                  <td className="py-2.5 pl-6">
                    <span className="tnum block text-[13px] font-bold text-fg">
                      {x.done.toLocaleString("en-US")} / {x.cap.toLocaleString("en-US")}
                    </span>
                    <span className="mt-1 block h-1.5 w-44 overflow-hidden rounded-full bg-surface-2">
                      <span className={cx("block h-full rounded-full", x.low ? "bg-lantern" : "bg-tide")} style={{width: `${x.cap ? Math.min(100, (x.done / x.cap) * 100) : 0}%`}} />
                    </span>
                  </td>
                  <td className={cx("tnum py-2.5 text-right", x.low ? "font-bold text-lantern" : "text-fg")}>{numOnly(c, x.left)}</td>
                  <td className="py-2.5 pl-4 text-right">
                    {term.mission?.template === "manual" ? (
                      <button onClick={() => setReview(i)} className="h-9 rounded-full bg-surface-2 px-4 text-[13px] font-bold text-fg hover:bg-fg/10">
                        {D.review(subs ?? 0)}
                      </button>
                    ) : isMission && Date.now() < refundAt ? (
                      /* 충전은 미션 시즌만 — 옛 캠페인은 단가가 원화 환산이라 입력 단위가 갈린다 */
                      <button onClick={() => setTopUp(i)} className="h-9 rounded-full bg-surface-2 px-4 text-[13px] font-bold text-fg hover:bg-fg/10">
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
                <TemplatePicker onPick={(tpl) => setAdding(emptyDraft(tpl, tweetSources[0]?.[0] ?? 0))} />
              </div>
            </details>
          )}
        </div>
      ) : null}
      {note ? <p className={`mt-3 text-[13px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}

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
      {review !== null ? (
        <Modal title={t.project.template.manual} onClose={() => setReview(null)}>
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
function PastSeason({c, owner, onChanged}: {c: Campaign; owner: string; onChanged: () => void}) {
  const t = useT();
  const A = t.project.admin;
  const D = A.dash;
  const {busy, note, run} = useRunner(owner, onChanged);
  const token = resolveToken(c.token, c.tokenRate);
  const refundAt = seasonStats(c).end + c.claimGraceDays * 86_400_000;
  const unreleased = c.funded - c.released;
  return (
    <li id={`season-${c.id}`} className="rounded-[22px] bg-surface-2 px-5 py-4 sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] font-bold text-fg">
          {c.title} <span className="ml-2 text-[12px] font-normal text-dim">{D.ended}</span>
        </p>
        {/* 다 돌려받았으면 버튼을 거둔다 — 다시 누르면 되돌려진다 */}
        {unreleased <= 0 ? (
          <span className="text-[13px] text-dim">{D.refunded}</span>
        ) : Date.now() > refundAt ? (
          <button disabled={busy} onClick={() => run((account) => refundSeason(getInjectedProvider(), account, c))} className="text-[14px] font-bold text-fg hover:text-tide disabled:text-dim">
            {busy ? A.saving : `${A.refund} · ${amountText(unreleased, token)}`}
          </button>
        ) : (
          <span className="text-[13px] text-dim">{A.refundFrom(new Date(refundAt).toLocaleDateString())}</span>
        )}
      </div>
      {note ? <p className={`mt-2 text-[12px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}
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
                  <button
                    type="button"
                    className="shrink-0 font-bold text-tide"
                    onClick={() => {
                      setTo(s.address);
                      setRef(s.url);
                    }}
                  >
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
          onClick={async () => {
            setBusy(true);
            setNote(null);
            const r = await grantMission({campaignId: c.onchainId!, termId, to: to.trim(), ref: ref.trim() || undefined});
            setBusy(false);
            if (r.status === "paid" && r.recipient) {
              setTo("");
              setRef("");
              setNote({ok: true, text: A.granted(r.recipient)});
            } else {
              setNote({ok: false, text: apiErrorText(t, r, r.status)});
            }
          }}
        >
          {busy ? A.granting : A.grant}
        </Button>
        {note ? <p className={`text-[12px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}
      </div>
    </div>
  );
}

/** 예치는 됐는데 메타 발급이 실패한 시즌 — 새로고침해도 다시 올릴 수 있게 남겨 둔다 (M5 리뷰 M1) */
const PENDING_KEY = (owner: string) => `naru:pending-season:${owner.toLowerCase()}`;
type PendingSeason = {campaign: Campaign; onchainId: number};

function readPending(owner: string): PendingSeason | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY(owner));
    return raw ? (JSON.parse(raw) as PendingSeason) : null;
  } catch {
    return null;
  }
}
function writePending(owner: string, p: PendingSeason | null) {
  try {
    if (p) localStorage.setItem(PENDING_KEY(owner), JSON.stringify(p));
    else localStorage.removeItem(PENDING_KEY(owner));
  } catch {
    /* 사생활 보호 모드 — 이 탭에서는 상태로 들고 있다 */
  }
}

function NewSeason({project, onOpened}: {project: Project; onOpened: () => void}) {
  const t = useT();
  const A = t.project.admin;
  const sign = useSigner(project.owner);
  const [title, setTitle] = useState("");
  const [days, setDays] = useState(28);
  const [minFollowers, setMinFollowers] = useState(10);
  const [tokenAddress, setTokenAddress] = useState("");
  const [tokenSymbol, setTokenSymbol] = useState("");
  /* 칸마다 고정 id — 배열 번호를 key 로 쓰면 하나를 뺄 때 텔레그램 그룹 목록 같은 칸 상태가 옆 칸으로 밀린다 */
  const nextId = useRef(0);
  const [drafts, setDrafts] = useState<{id: number; d: MissionDraft}[]>([]);
  const [step, setStep] = useState<FundStep | null>(null);
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  const [pending, setPending] = useState<PendingSeason | null>(null);
  useEffect(() => setPending(readPending(project.owner)), [project.owner]);

  const list = drafts.map((x) => x.d);
  const campaign = useMemo(
    () =>
      seasonCampaign({
        brand: project.name,
        about: project.about,
        site: project.links.site,
        title,
        token: {symbol: tokenSymbol.trim() || "TOKEN", address: tokenAddress.trim(), decimals: 18},
        days,
        minFollowers,
        drafts: list,
        copy: ruleCopy(t),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, title, tokenSymbol, tokenAddress, days, minFollowers, drafts, t],
  );
  const problem = seasonProblem(campaign, list);
  const tweetSources = list.flatMap((d, i): [number, string][] => (d.template === "tweet" ? [[i, t.project.template.tweet]] : []));
  const token = resolveToken(campaign.token, 1);
  const stepText = step === "approve" ? A.stepApprove : step === "deposit" ? A.stepDeposit : step === "publish" ? A.stepPublish : null;

  /*
   * 하나를 빼면 뒤 칸 번호가 당겨진다. 초대 · 유지의 기준(트윗 미션 번호)도 같이 당긴다 — 안 그러면
   * 엉뚱한 트윗을 기준으로 가리킨다 (M5 리뷰 M7). 기준 자체를 뺐으면 남은 첫 트윗으로 옮긴다.
   */
  const remove = (i: number) => {
    const rest = drafts.filter((_, j) => j !== i);
    const firstTweet = rest.findIndex((x) => x.d.template === "tweet");
    setDrafts(
      rest.map((x) => {
        if (x.d.template !== "referral" && x.d.template !== "keep_post") return x;
        const src = x.d.source === i ? firstTweet : x.d.source > i ? x.d.source - 1 : x.d.source;
        return {...x, d: {...x.d, source: src}};
      }),
    );
  };

  if (pending) {
    return (
      <section className="mt-12 rounded-xl bg-alert/6 p-4">
        <p className="text-[13px] text-alert">{A.republishWhy}</p>
        <p className="mt-1 text-[13px] text-fg">
          #{pending.onchainId} {pending.campaign.title}
        </p>
        <Button
          className="mt-3"
          size="sm"
          disabled={!!step}
          onClick={async () => {
            setNote(null);
            const s = await sign();
            if ("error" in s) return setNote({ok: false, text: s.error});
            setStep("publish");
            const r = await publishCampaignMeta(getInjectedProvider(), s.account, pending.campaign, pending.onchainId);
            setStep(null);
            if (r.error) return setNote({ok: false, text: r.error});
            writePending(project.owner, null);
            setPending(null);
            setNote({ok: true, text: A.opened(pending.onchainId)});
            onOpened();
          }}
        >
          {stepText ?? A.republish}
        </Button>
        {note ? <p className={`mt-3 text-[13px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}
      </section>
    );
  }

  return (
    <section className="mt-12">
      <h2 className="text-[18px] font-bold text-fg">{A.newSeason}</h2>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label={A.seasonTitle}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={A.days}>
          <Input type="number" min={7} max={90} value={days} onChange={(e) => setDays(Math.floor(Number(e.target.value) || 0))} />
        </Field>
        <Field label={A.tokenAddress}>
          <Input value={tokenAddress} placeholder="0x…" onChange={(e) => setTokenAddress(e.target.value)} />
        </Field>
        <Field label={A.tokenSymbol}>
          <Input value={tokenSymbol} placeholder="NPT" onChange={(e) => setTokenSymbol(e.target.value)} />
        </Field>
        <Field label={A.minFollowers}>
          <Input type="number" min={0} value={minFollowers} onChange={(e) => setMinFollowers(Math.floor(Number(e.target.value) || 0))} />
        </Field>
      </div>

      <div className="mt-4 space-y-3">
        {drafts.map((x, i) => (
          <MissionEditor
            key={x.id}
            draft={x.d}
            tweetSources={tweetSources}
            onChange={(next) => setDrafts(drafts.map((y, j) => (j === i ? {...y, d: next} : y)))}
            onRemove={() => remove(i)}
          />
        ))}
        <TemplatePicker onPick={(tpl) => setDrafts([...drafts, {id: nextId.current++, d: emptyDraft(tpl, tweetSources[0]?.[0] ?? 0)}])} />
      </div>

      <p className="tnum mt-4 text-[13px] text-muted">{A.total(amountText(campaign.funded, token))}</p>
      {problem && drafts.length > 0 ? <p className="mt-2 text-[12px] text-alert">{A.problem[problem] ?? problem}</p> : null}
      <Button
        className="mt-3"
        disabled={!!problem || !!step}
        onClick={async () => {
          setNote(null);
          const s = await sign();
          if ("error" in s) return setNote({ok: false, text: s.error});
          let funded: number | undefined;
          const r = await runFunding({
            provider: getInjectedProvider(),
            account: s.account,
            campaign: {...campaign, status: "funding"},
            onStep: setStep,
            onFunded: (f) => {
              funded = f.onchainId;
            },
          });
          setStep(null);
          if (r.ok && r.onchainId !== undefined) {
            setNote({ok: true, text: A.opened(r.onchainId)});
            setDrafts([]);
            setTitle("");
            onOpened();
          } else if (!r.ok && r.stage === "publish" && funded !== undefined) {
            /* 돈은 묶였다. 다시 예치하지 않게 버튼을 "다시 올리기" 로 바꾼다 */
            const p = {campaign: {...campaign, status: "active" as const}, onchainId: funded};
            writePending(project.owner, p);
            setPending(p);
          } else {
            /* 체인에 안 나갔다 (지갑 · 설정). 성공처럼 보이게 두지 않는다 */
            setNote({ok: false, text: r.ok ? t.auth.wallet.notFound : errorText(t, r.error)});
          }
        }}
      >
        {stepText ?? A.fund}
      </Button>
      {note ? <p className={`mt-3 text-[13px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}
    </section>
  );
}
