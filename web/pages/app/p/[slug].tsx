import Head from "next/head";
import Link from "next/link";
import {useRouter} from "next/router";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import Header from "@/components/Header";
import {emptyDraft, MissionEditor, TemplatePicker} from "@/components/project/MissionEditor";
import {Button, Field, Input, Select} from "@/components/ui";
import {useWallet} from "@/hooks/useWallet";
import {getInjectedProvider, switchToGiwa} from "@/lib/chain";
import {addMissionTerm, publishCampaignMeta, refundSeason, STALE_TERMS, topUpTerm, UNJUDGED_TERM} from "@/lib/chain/fund";
import {draftToTerm, seasonCampaign, seasonProblem, type MissionDraft, type RuleCopy} from "@/lib/core/catalog";
import type {Project} from "@/lib/core/project";
import {amountText, resolveToken} from "@/lib/core/tokens";
import type {Campaign, Term} from "@/lib/core/types";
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
  const router = useRouter();
  const slug = typeof router.query.slug === "string" ? router.query.slug : "";
  const [state, setState] = useState<{status: "loading" | "unreadable" | "not_owner"} | {status: "ok"; project: Project}>({status: "loading"});
  const [seasons, setSeasons] = useState<Campaign[]>([]);
  const [tick, setTick] = useState(0);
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
    });
  }, [slug, tick]);

  const project = state.status === "ok" ? state.project : null;
  return (
    <>
      <Head>
        <title>{project ? A.dashboardTitle(project.name) : "NARU"}</title>
      </Head>
      <Header />
      <main className="mx-auto max-w-3xl px-6 py-12">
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
            <h1 className="text-[24px] font-bold text-fg">{A.dashboardTitle(project.name)}</h1>
            <div className="mt-2 flex gap-4 text-[13px]">
              <Link href={`/${project.slug}`} className="font-bold text-tide">
                {A.viewPage} ↗
              </Link>
              {/* 정보는 공개 페이지에서 그 자리에서 고친다 (SCREENS-PROJECT.md §2.7) */}
              <Link href={`/${project.slug}?edit`} className="text-muted hover:text-tide">
                {A.editInfo}
              </Link>
            </div>

            <h2 className="mt-10 text-[18px] font-bold text-fg">{A.seasons}</h2>
            {seasons.length === 0 ? <p className="mt-3 text-[14px] text-muted">{A.noSeasons}</p> : null}
            <div className="mt-4 space-y-6">
              {seasons.map((c) => (
                <SeasonCard key={c.id} c={c} owner={project.owner} onChanged={refresh} />
              ))}
            </div>

            <NewSeason project={project} onOpened={refresh} />
          </>
        )}
      </main>
    </>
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

function SeasonCard({c, owner, onChanged}: {c: Campaign; owner: string; onChanged: () => void}) {
  const t = useT();
  const A = t.project.admin;
  const sign = useSigner(owner);
  const [adding, setAdding] = useState<MissionDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  const end = c.createdAt + c.deadlineDays * 86_400_000;
  const refundAt = end + c.claimGraceDays * 86_400_000;
  const isMission = c.terms.some((x) => x.mission);
  const tweetSources = c.terms.flatMap((x, i): [number, string][] => (x.mission?.template === "tweet" ? [[i, t.project.template.tweet]] : []));

  const run = async (fn: (account: string) => Promise<{ok: boolean; error?: string}>) => {
    setBusy(true);
    setNote(null);
    const s = await sign();
    const r = "error" in s ? {ok: false, error: s.error} : await fn(s.account);
    setBusy(false);
    setNote(r.ok ? {ok: true, text: A.saved} : {ok: false, text: errorText(t, r.error ?? "")});
    if (r.ok) onChanged();
    return r.ok;
  };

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

  return (
    <article className="plate p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[16px] font-bold text-fg">
          #{c.onchainId} {c.title}
        </p>
        <span className="text-[12px] text-dim">{new Date(end).toLocaleDateString()}</span>
      </div>
      <ul className="mt-4 space-y-3">
        {c.terms.map((term, i) => (
          <TermStat
            key={term.id}
            c={c}
            term={term}
            termId={i}
            busy={busy}
            /* 충전은 미션 시즌만 — 옛 캠페인은 단가가 원화 환산이라 입력 단위가 갈린다 */
            canTopUp={isMission && Date.now() < refundAt}
            onTopUp={(amount) => run((account) => topUpTerm(getInjectedProvider(), account, onChainToken(c), i, amount))}
          />
        ))}
      </ul>

      {c.terms.some((x) => x.mission?.template === "manual") ? <GrantPanel c={c} /> : null}

      {isMission && c.status === "active" ? (
        <div className="mt-4">
          {adding ? (
            <div className="space-y-3">
              <MissionEditor draft={adding} onChange={setAdding} onRemove={() => setAdding(null)} tweetSources={tweetSources} />
              <Button size="sm" disabled={busy} onClick={() => addMission(adding)}>
                {busy ? A.saving : A.addMission}
              </Button>
            </div>
          ) : (
            <TemplatePicker onPick={(tpl) => setAdding(emptyDraft(tpl, tweetSources[0]?.[0] ?? 0))} />
          )}
        </div>
      ) : null}

      {/* 다 돌려받았으면 버튼을 거둔다 — 다시 누르면 되돌려진다 */}
      {c.status !== "active" && c.funded > c.released ? (
        Date.now() > refundAt ? (
          <Button className="mt-4" size="sm" variant="outline" disabled={busy} onClick={() => run((account) => refundSeason(getInjectedProvider(), account, c))}>
            {A.refund}
          </Button>
        ) : (
          <p className="mt-4 text-[12px] text-dim">{A.refundFrom(new Date(refundAt).toLocaleDateString())}</p>
        )
      ) : null}
      {note ? <p className={`mt-3 text-[12px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}
    </article>
  );
}

/**
 * 프로젝트 확인 미션 지급 — 확인한 참여자에게 준다 (`/api/mission/grant`).
 * 서버가 세션 지갑이 이 시즌을 예치한 지갑인지 본다. 지갑 서명은 필요 없다 — 발급 · 가스는 어테스터가 낸다.
 */
function GrantPanel({c}: {c: Campaign}) {
  const t = useT();
  const A = t.project.admin;
  const manual = c.terms.flatMap((x, i): number[] => (x.mission?.template === "manual" ? [i] : []));
  const [termId, setTermId] = useState(manual[0]);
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
    <div className="mt-4 rounded-xl border border-line-soft p-4">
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

function TermStat({
  c,
  term,
  termId,
  busy,
  canTopUp,
  onTopUp,
}: {
  c: Campaign;
  term: Term;
  termId: number;
  busy: boolean;
  canTopUp: boolean;
  onTopUp: (amount: number) => Promise<boolean>;
}) {
  const t = useT();
  const A = t.project.admin;
  const token = resolveToken(c.token, c.tokenRate);
  const [amount, setAmount] = useState("");
  const done = term.unitPrice > 0 ? Math.round(term.spent / term.unitPrice) : 0;
  const name = term.mission ? t.project.template[term.mission.template] : term.label;
  const n = Number(amount);
  return (
    <li className="rounded-xl border border-line-soft p-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-bold text-fg">
          #{termId + 1} {name}
        </p>
        <p className="tnum text-[13px] text-fg">{amountText(term.unitPrice, token)}</p>
      </div>
      <p className="tnum mt-1 text-[12px] text-dim">
        {A.done(done)} · {A.paid(amountText(term.spent, token))} · {A.left(amountText(Math.max(0, term.budget - term.spent), token))}
      </p>
      {canTopUp ? (
        <div className="mt-2 flex gap-2">
          <Input type="number" min={1} step={1} value={amount} placeholder={`${A.topUpAmount} (${token.symbol})`} aria-label={A.topUpAmount} onChange={(e) => setAmount(e.target.value)} />
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !Number.isSafeInteger(n) || n < 1}
            onClick={async () => {
              if (await onTopUp(n)) setAmount("");
            }}
          >
            {A.topUp}
          </Button>
        </div>
      ) : null}
    </li>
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
