import Head from "next/head";
import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useMemo, useState} from "react";
import Header from "@/components/Header";
import {OwnerGate, useOwnedProject} from "@/components/project/OwnerGate";
import {errorText, ruleCopy, useSigner, writePending} from "@/components/project/admin";
import {emptyDraft, MissionEditor} from "@/components/project/MissionEditor";
import {Glyph, MissionIcon} from "@/components/project/MissionIcon";
import {cx} from "@/components/ui";
import {deployedTokenAddress, getInjectedProvider, GIWA_SEPOLIA, MOCK_KRW_ADDRESS, NPT_ADDRESS} from "@/lib/chain";
import {WALLET_REJECTED, depositRaw} from "@/lib/chain/fund";
import {readTokenBalance, readTokenInfo, type TokenInfo} from "@/lib/chain/tokenInfo";
import {seasonCampaign, seasonProblem, type MissionDraft} from "@/lib/core/catalog";
import {isProjectBrand} from "@/lib/core/project";
import {amountText, formatUnits, resolveToken} from "@/lib/core/tokens";
import type {Campaign, MissionTemplateId} from "@/lib/core/types";
import {runFunding, type FundStep} from "@/lib/flows/funding";
import {useT} from "@/lib/i18n";
import {fetchChainCampaigns} from "@/remotes";

/**
 * 새 캠페인 — 3단계 · 오른쪽에 합계 고정 (SCREENS-PROJECT.md §2.3 · 피그마 89:99 · 89:302 · 89:493).
 *
 * ① 미션 고르기(확인 방식별 세 묶음) → ② 보상 · 건수(미션마다 카드) → ③ 토큰 · 기간 · 예치.
 * 돈이 나가는 버튼에는 금액과 서명 수를 붙인다(§1 원칙 2). 서명은 소유자의 브라우저 지갑이 한다.
 * 예치는 됐는데 메타 발급이 실패하면 대시보드에 "다시 올리기" 를 남긴다 (`writePending`).
 */

const GROUPS: {key: "chain" | "public" | "bot"; list: MissionTemplateId[]}[] = [
  {key: "chain", list: ["join", "onchain_tx", "hold"]},
  {key: "public", list: ["tweet", "referral", "keep_post", "farcaster"]},
  {key: "bot", list: ["daily_checkin", "daily_streak", "telegram_join", "discord_join", "quiz", "manual"]},
];
/* 항목 순서 — 트윗이 초대 · 유지보다 앞이어야 그 번호를 기준으로 가리킨다 */
const ORDER: MissionTemplateId[] = ["join", "daily_checkin", "daily_streak", "tweet", "referral", "keep_post", "telegram_join", "discord_join", "farcaster", "onchain_tx", "hold", "quiz", "manual"];
const NEEDS_TWEET = new Set<MissionTemplateId>(["referral", "keep_post"]);

type TokenChoice = "KRWx" | "NPT" | "custom";
const DAY = 86_400_000;

export default function NewSeasonPage() {
  const t = useT();
  const A = t.project.admin;
  const S = A.season;
  const router = useRouter();
  const slug = typeof router.query.slug === "string" ? router.query.slug : "";
  const owned = useOwnedProject(slug);
  const project = owned.state.status === "ok" ? owned.state.project : null;
  const [seasonCount, setSeasonCount] = useState(0);

  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<MissionTemplateId[]>([]);
  const [drafts, setDrafts] = useState<Partial<Record<MissionTemplateId, MissionDraft>>>({});
  const [open, setOpen] = useState<MissionTemplateId | null>(null);
  const [title, setTitle] = useState("");
  const [choice, setChoice] = useState<TokenChoice>("KRWx");
  const [custom, setCustom] = useState("");
  const [info, setInfo] = useState<TokenInfo | null | "unreadable">(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [days, setDays] = useState(28);
  const [minFollowers, setMinFollowers] = useState(10);
  const [funding, setFunding] = useState<FundStep | null>(null);
  /*
   * 초대 보상을 언제 주나 (MISSION-GAPS.md D1 · §6 결정 2). 기본은 지금과 같다 — 친구 글이 지급되면 바로.
   * "7일 남아 있으면" 은 운영자가 고르는 선택지다: 기준을 게시 유지 미션으로 돌리고, 그 미션을 같이 넣는다
   */
  const [refWhen, setRefWhen] = useState<"tweet" | "keep">("tweet");
  /* 서명 취소는 고장이 아니다 — 빨강 대신 회색 (SCREENS-CLAIM.md §3 과 같은 규칙) */
  const [note, setNote] = useState<{text: string; soft?: boolean} | null>(null);

  const owner = project?.owner ?? "";
  const projectSlug = project?.slug ?? "";
  useEffect(() => {
    if (!owner) return;
    void fetchChainCampaigns()
      .catch(() => null)
      .then((list) => setSeasonCount((list?.campaigns ?? []).filter((c) => isProjectBrand({slug: projectSlug, owner}, (c as Campaign).brandAddress)).length));
  }, [owner, projectSlug]);
  const sign = useSigner(owner);

  const address = choice === "KRWx" ? MOCK_KRW_ADDRESS : choice === "NPT" ? NPT_ADDRESS : custom.trim();
  /* 소수 자릿수 · 심볼은 체인에서 읽는다 (전에는 18 고정 · 심볼 손입력) */
  useEffect(() => {
    setInfo(null);
    setBalance(null);
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return;
    let live = true;
    void readTokenInfo(GIWA_SEPOLIA.id, address).then((r) => live && setInfo(r ?? "unreadable"));
    if (owner) void readTokenBalance(GIWA_SEPOLIA.id, address, owner).then((b) => live && setBalance(b));
    return () => {
      live = false;
    };
  }, [address, owner]);

  const ordered = ORDER.filter((x) => picked.includes(x));
  const tweetAt = ordered.indexOf("tweet");
  const keepAt = ordered.indexOf("keep_post");
  const dailyAt = ordered.indexOf("daily_checkin");
  const list: MissionDraft[] = ordered.map((tpl) => {
    const d = drafts[tpl] ?? emptyDraft(tpl, Math.max(0, tweetAt));
    /* 매일 체크인 1인 상한 = 기간(일) — ③ 에서 기간을 바꾸면 다시 맞춘다 */
    if (d.template === "daily_checkin") return {...d, days};
    /* 연속 보너스는 체크인을 기준으로 센다. 마감까지 다 받을 수 있게 1인 상한 = 기간 ÷ 연속 일수 */
    if (d.template === "daily_streak") return {...d, source: Math.max(0, dailyAt), perPerson: Math.max(1, Math.floor(days / d.days))};
    /* 기준(트윗 · 유지 미션 번호)은 고른 순서에 따라 바뀐다 — 늘 지금 번호로 */
    if (tpl === "referral" && refWhen === "keep" && keepAt >= 0) return {...d, source: keepAt} as MissionDraft;
    return NEEDS_TWEET.has(tpl) ? ({...d, source: Math.max(0, tweetAt)} as MissionDraft) : d;
  });
  const symbol = info && info !== "unreadable" ? info.symbol : choice === "custom" ? "TOKEN" : choice;
  const decimals = info && info !== "unreadable" ? info.decimals : 18;
  const name = project;

  const campaign = useMemo(
    () =>
      seasonCampaign({
        brand: name?.name ?? "",
        about: name?.about,
        site: name?.links.site,
        title: title.trim() || S.defaultTitle(seasonCount + 1),
        token: {symbol, address, decimals},
        days,
        minFollowers,
        drafts: list,
        copy: ruleCopy(t),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, title, symbol, address, decimals, days, minFollowers, picked, drafts, seasonCount, t],
  );
  const token = resolveToken(campaign.token, 1);
  const problem = list.length === 0 ? "no_missions" : seasonProblem(campaign, list, deployedTokenAddress(campaign.token));
  const total = campaign.funded;

  if (owned.state.status !== "ok" && owned.state.status !== "loading") return <OwnerGate state={owned.state} onLogin={owned.reload} />;

  const toggle = (tpl: MissionTemplateId) => {
    if (tpl === "keep_post" && picked.includes("keep_post")) setRefWhen("tweet");
    setPicked((p) => {
      if (p.includes(tpl)) return p.filter((x) => x !== tpl && !(tpl === "tweet" && NEEDS_TWEET.has(x)) && !(tpl === "daily_checkin" && x === "daily_streak"));
      /* 연속 보너스는 체크인 기록으로 센다 — 고르면 체크인도 같이 넣는다 */
      if (tpl === "daily_streak" && !p.includes("daily_checkin")) return [...p, tpl, "daily_checkin"];
      /* 초대 · 유지는 트윗 미션을 기준으로 센다 — 고르면 트윗도 같이 넣는다 */
      return NEEDS_TWEET.has(tpl) && !p.includes("tweet") ? [...p, tpl, "tweet"] : [...p, tpl];
    });
  };

  const fund = async () => {
    if (!name) return;
    setNote(null);
    const s = await sign();
    if ("error" in s) return setNote({text: s.error});
    let funded: number | undefined;
    const r = await runFunding({
      provider: getInjectedProvider(),
      account: s.account,
      campaign: {...campaign, status: "funding"},
      onStep: setFunding,
      onFunded: (f) => {
        funded = f.onchainId;
      },
    });
    setFunding(null);
    if (r.ok && r.onchainId !== undefined) return void router.push(`/app/p/${slug}`);
    if (!r.ok && r.stage === "publish" && funded !== undefined) {
      /* 돈은 묶였다. 다시 예치하지 않게 대시보드에 "다시 올리기" 를 남긴다 */
      writePending(name.owner, {campaign: {...campaign, status: "active"}, onchainId: funded});
      return void router.push(`/app/p/${slug}`);
    }
    /* 체인에 안 나갔다 (지갑 · 설정). 성공처럼 보이게 두지 않는다 */
    setNote(r.ok ? {text: t.auth.wallet.notFound} : {text: errorText(t, r.error), soft: r.error === WALLET_REJECTED});
  };

  const fundingText = funding === "approve" ? A.stepApprove : funding === "deposit" ? A.stepDeposit : funding === "publish" ? A.stepPublish : null;
  const need = depositRaw(campaign, decimals);
  /* 잔고가 모자라면 예치 버튼을 막는다 — 누르면 승인까지 받고 예치에서 되돌아간다 (2026-10-22 QA) */
  const short = balance !== null && balance < need;
  const canNext = step === 0 ? picked.length > 0 : step === 1 ? !problem || problem === "title" || problem === "token_address" || problem === "token_symbol" || problem === "days" || problem === "min_followers" : !problem && !!info && info !== "unreadable" && !short;
  const fmt = (krw: number) => {
    const text = formatUnits(krw, token);
    return text.endsWith(` ${token.symbol}`) ? text.slice(0, -token.symbol.length - 1) : text;
  };
  const date = (ms: number) => {
    const d = new Date(ms);
    return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  };

  return (
    <>
      <Head>
        <title>{name ? S.title(name.name) : "NARU"}</title>
      </Head>
      <Header />
      <main className="mx-auto max-w-[1160px] px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-[26px] font-bold text-fg">{name ? S.title(name.name) : ""}</h1>
          <ol className="flex items-center gap-4">
            {S.steps.map((label, i) => (
              <li key={label}>
                <button
                  disabled={i >= step}
                  onClick={() => setStep(i)}
                  className={cx("flex items-center gap-2 text-[13px] font-bold", i === step ? "text-fg" : "text-dim", i < step && "hover:text-fg")}
                >
                  <span className={cx("flex size-6 items-center justify-center rounded-full text-[12px]", i === step ? "bg-fg text-white" : i < step ? "bg-tide/12 text-tide" : "bg-surface-2 text-dim")}>
                    {i < step ? <Glyph name="check" className="size-3.5" /> : i + 1}
                  </span>
                  {label}
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0">
            {step === 0 ? (
              <div className="space-y-8">
                {GROUPS.map((g) => (
                  <section key={g.key}>
                    <h2 className="text-[16px] font-bold text-fg">
                      {S.groups[g.key].title} <span className="ml-1.5 text-[13px] font-normal text-dim">{S.groups[g.key].hint}</span>
                    </h2>
                    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {g.list.map((tpl) => {
                        const on = picked.includes(tpl);
                        return (
                          <li key={tpl}>
                            <button
                              onClick={() => toggle(tpl)}
                              aria-pressed={on}
                              className={cx("flex h-full w-full flex-col rounded-[22px] p-4 text-left transition-colors", on ? "bg-lime/45" : "plate hover:bg-surface-2")}
                            >
                              <span className="flex w-full items-start justify-between">
                                <MissionIcon template={tpl} />
                                {on ? (
                                  <span className="flex size-6 items-center justify-center rounded-full bg-fg text-white">
                                    <Glyph name="check" className="size-3.5" />
                                  </span>
                                ) : null}
                              </span>
                              <span className="mt-4 text-[14px] font-bold text-fg">{t.project.template[tpl]}</span>
                              <span className="mt-1 text-[12px] text-muted">{S.basis[tpl]}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            ) : null}

            {step === 1 ? (
              <ul className="space-y-3">
                {ordered.map((tpl, i) => {
                  const d = list[i];
                  const expanded = open === tpl || (open === null && i === 0);
                  return (
                    <li key={tpl} className="plate p-4 sm:p-5">
                      {expanded && tpl === "referral" ? (
                        <div className="mb-3">
                          <p className="text-[12px] text-muted">{S.refWhen}</p>
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            <button
                              onClick={() => setRefWhen("tweet")}
                              className={cx("h-9 rounded-full px-4 text-[13px] font-bold", refWhen === "tweet" ? "bg-fg text-white" : "bg-surface-2 text-fg hover:bg-fg/10")}
                            >
                              {S.refWhenTweet}
                            </button>
                            <button
                              onClick={() => {
                                setRefWhen("keep");
                                setPicked((p) => (p.includes("keep_post") ? p : [...p, "keep_post"]));
                              }}
                              className={cx("h-9 rounded-full px-4 text-[13px] font-bold", refWhen === "keep" ? "bg-fg text-white" : "bg-surface-2 text-fg hover:bg-fg/10")}
                            >
                              {S.refWhenKeep(drafts.keep_post?.template === "keep_post" ? drafts.keep_post.days : 7)}
                            </button>
                          </div>
                        </div>
                      ) : null}
                      {expanded ? (
                        <MissionEditor
                          draft={d}
                          tweetSources={
                            tpl === "referral" && refWhen === "keep" && keepAt >= 0
                              ? [[keepAt, t.project.template.keep_post]]
                              : tweetAt >= 0
                                ? [[tweetAt, t.project.template.tweet]]
                                : []
                          }
                          dailySources={dailyAt >= 0 ? [[dailyAt, t.project.template.daily_checkin]] : []}
                          officialX={project?.xAuthorId ? {authorId: project.xAuthorId, handle: project.xHandle} : null}
                          onChange={(next) => setDrafts((m) => ({...m, [tpl]: next}))}
                          onRemove={() => toggle(tpl)}
                        />
                      ) : (
                        <button onClick={() => setOpen(tpl)} className="flex w-full items-center gap-3 text-left">
                          <MissionIcon template={tpl} />
                          <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-fg">{t.project.template[tpl]}</span>
                          <span className="tnum hidden text-[13px] text-muted sm:inline">{S.formula(fmt(d.reward), d.slots.toLocaleString("en-US"), fmt(d.reward * d.slots))}</span>
                          <span className="text-[13px] font-bold text-fg">{S.expand}</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {step === 2 ? (
              <div className="space-y-4">
                <section className="plate space-y-5 p-5">
                  <label className="block">
                    <span className="text-[13px] text-muted">{A.seasonTitle}</span>
                    <input value={title} placeholder={S.defaultTitle(seasonCount + 1)} onChange={(e) => setTitle(e.target.value)} className={INPUT} />
                  </label>
                  <div>
                    <span className="text-[13px] text-muted">{S.token}</span>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {(["KRWx", "NPT", "custom"] as const).map((k) => (
                        <button
                          key={k}
                          onClick={() => setChoice(k)}
                          className={cx("h-10 rounded-full px-4 text-[13px] font-bold", choice === k ? "bg-fg text-white" : "bg-surface-2 text-fg hover:bg-fg/10")}
                        >
                          {k === "custom" ? S.custom : k}
                        </button>
                      ))}
                    </div>
                    {choice === "custom" ? <input value={custom} placeholder="0x…" onChange={(e) => setCustom(e.target.value)} className={cx(INPUT, "font-mono")} /> : null}
                    {info === "unreadable" ? (
                      <p className="mt-1.5 text-[12px] text-alert">{A.field.tokenUnreadable}</p>
                    ) : info && choice === "custom" ? (
                      <p className="mt-1.5 text-[12px] text-tide">{A.field.tokenFound(info.symbol, info.decimals)}</p>
                    ) : null}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
                    <label className="block">
                      <span className="text-[13px] text-muted">
                        {S.period} · {S.periodRange(date(Date.now()), date(Date.now() + days * DAY))}
                      </span>
                      <input type="number" min={7} max={90} value={days} onChange={(e) => setDays(Math.floor(Number(e.target.value) || 0))} className={INPUT} />
                    </label>
                    <label className="block">
                      <span className="text-[13px] text-muted">{A.minFollowers}</span>
                      <input type="number" min={0} value={minFollowers} onChange={(e) => setMinFollowers(Math.floor(Number(e.target.value) || 0))} className={INPUT} />
                    </label>
                  </div>
                </section>

                <section className="plate p-5">
                  <h2 className="text-[15px] font-bold text-fg">{S.deposits}</h2>
                  <ul className="mt-3 space-y-3">
                    {list.map((d) => (
                      <li key={d.template} className="flex items-center gap-3 text-[14px]">
                        <MissionIcon template={d.template} />
                        <span className="min-w-0 flex-1 truncate font-bold text-fg">{t.project.template[d.template]}</span>
                        <span className="tnum hidden text-[13px] text-dim sm:inline">
                          {fmt(d.reward)} × {d.slots.toLocaleString("en-US")}
                        </span>
                        <span className="tnum w-28 text-right font-bold text-fg">{fmt(d.reward * d.slots)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="tnum mt-4 flex justify-between border-t border-line-soft pt-4 text-[14px] font-bold text-fg">
                    <span>{S.sum}</span>
                    <span>{amountText(total, token)}</span>
                  </p>
                </section>

                {balance !== null ? (
                  <p className={cx("flex items-center gap-2 rounded-[18px] px-4 py-3 text-[14px] font-bold", balance >= need ? "bg-tide/10 text-fg" : "bg-alert/8 text-alert")}>
                    <Glyph name={balance >= need ? "check" : "alert"} />
                    {balance >= need
                      ? S.wallet(amountText(Number(balance / 10n ** BigInt(decimals)), token), amountText(Number((balance - need) / 10n ** BigInt(decimals)), token))
                      : S.walletShort(amountText(Number(balance / 10n ** BigInt(decimals)), token), amountText(Number((need - balance) / 10n ** BigInt(decimals)), token))}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <aside className="plate p-5 lg:sticky lg:top-24">
            <h2 className="text-[16px] font-bold text-fg">{S.summary}</h2>
            <dl className="mt-4 space-y-4 text-[14px]">
              <div>
                <dt className="text-[12px] text-dim">{S.missions}</dt>
                <dd className="font-bold text-fg">{S.count(picked.length)}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-dim">{S.total}</dt>
                <dd className="tnum font-bold text-fg">{amountText(total, token)}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-dim">{S.signs}</dt>
                <dd className="font-bold text-fg">{S.signsValue}</dd>
              </div>
            </dl>
            <button
              disabled={!canNext || !!funding}
              onClick={() => (step < 2 ? setStep(step + 1) : void fund())}
              className="mt-6 h-12 w-full rounded-full bg-fg text-[15px] font-bold text-white hover:bg-fg/90 disabled:bg-fg/25"
            >
              {fundingText ?? (step < 2 ? S.next : A.fund)}
            </button>
            {step > 0 && problem && (step === 2 || !["title", "token_address", "token_symbol", "days", "min_followers"].includes(problem)) ? (
              <p className="mt-3 text-[12px] text-alert">{problem === "no_missions" ? S.needOne : (A.problem[problem] ?? problem)}</p>
            ) : null}
            {note ? <p className={cx("mt-3 text-[12px]", note.soft ? "text-dim" : "text-alert")}>{note.text}</p> : null}
            <Link href={`/app/p/${slug}`} className="mt-4 block text-center text-[13px] text-dim hover:text-fg">
              {t.project.edit.cancel}
            </Link>
          </aside>
        </div>
      </main>
    </>
  );
}

const INPUT = "mt-1.5 block w-full rounded-[14px] bg-surface-2 px-4 py-3 text-base text-fg outline-none focus:ring-2 focus:ring-tide sm:text-[14px]";
