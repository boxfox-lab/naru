import {evmChain} from "@/lib/chain/evmChains";
import Head from "next/head";
import {useRouter} from "next/router";
import {useEffect, useRef, useState} from "react";
import {ClaimBanner, MissionActions, SeasonGate, type Viewer} from "@/components/project/MissionActions";
import {readMissionStatus, readSession, type MissionStatusResponse} from "@/remotes";
import Link from "next/link";
import type {GetStaticPaths, GetStaticProps} from "next";
import Header from "@/components/Header";
import {Footer} from "@/components/landing/Page";
import {Tag, cx} from "@/components/ui";
import {daysLeft} from "@/lib/landing/campaigns";
import {slugProblem} from "@/lib/core/project";
import {referralGroup} from "@/lib/core/mission";
import {amountText, resolveToken} from "@/lib/core/tokens";
import type {Campaign, Term} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {safeHttpUrl} from "@/lib/utils/url";
import type {Leaderboard, ProjectPageData} from "@/lib/server/projectPage";

/**
 * 프로젝트 페이지 — `narupay.com/[slug]` (PROJECT-PAGES.md §6.1).
 *
 * 로그인 없이 그린다. 초대 링크가 꽂히는 자리라, 들어온 사람이 무엇을 하면 얼마를 받는지
 * 로그인 전에 보여야 한다. 행동(참여)할 때만 로그인으로 보낸다.
 *
 * 숫자는 전부 체인에서 온다 — 레코드(EAS) · 예산(에스크로) · 순위(`Paid`).
 * 프로젝트 이름 · 소개 · 규칙 문장은 소유자가 체인에 적은 값이라 번역하지 않는다.
 */

type Props = {status: "ok"; data: ProjectPageData} | {status: "unreadable"};

export const getStaticPaths: GetStaticPaths = async () => ({paths: [], fallback: "blocking"});

/**
 * 이 프로세스가 한 번이라도 제대로 그린 slug.
 *
 * 읽기가 깨졌을 때 이미 그린 페이지를 "못 읽음" 으로 덮지 않으려고 쓴다. ISR 은 갱신 중에
 * 던지면 마지막 페이지를 계속 주지만, props 를 돌려주면 그걸로 덮는다 (코드 리뷰 M4).
 * 처음 그리는 페이지는 던지면 500 이 되므로 그때만 "못 읽음" 을 돌려준다.
 */
const rendered = new Set<string>();

export const getStaticProps: GetStaticProps<Props> = async ({params}) => {
  const slug = typeof params?.slug === "string" ? params.slug : "";
  /* 형식이 틀리면 체인을 묻지 않는다. 예약어(`naru` 포함)는 읽는다 — 운영 도구가 발급한다 */
  if (slugProblem(slug, {allowReserved: true})) return {notFound: true, revalidate: 300};

  const {loadProjectPage} = await import("@/lib/server/projectPage");
  let r: Awaited<ReturnType<typeof loadProjectPage>>;
  try {
    /*
     * 배포 직후 첫 요청은 캐시가 비어 있어 캠페인 · 지급 로그 · 신원을 전부 훑는다. 그게 nginx 한도(60초)를
     * 넘어 504 가 났다 (2026-10-06 실측). 25초 안에 안 끝나면 "못 읽음" 으로 먼저 그리고 10초 뒤 다시
     * 만든다 — 읽기는 뒤에서 계속 돌아 캐시를 채운다.
     */
    r = await Promise.race([
      loadProjectPage(slug),
      new Promise<{status: "unreadable"}>((resolve) => setTimeout(() => resolve({status: "unreadable"}), 25_000)),
    ]);
  } catch {
    r = {status: "unreadable"};
  }
  if (r.status === "not_found") return {notFound: true, revalidate: 60};
  if (r.status === "unreadable") {
    if (rendered.has(slug)) throw new Error(`project page ${slug}: read failed, keeping the last page`);
    return {props: {status: "unreadable"}, revalidate: 10};
  }
  rendered.add(slug);
  /* `undefined` 는 props 로 못 넘어간다 */
  return {props: {status: "ok", data: JSON.parse(JSON.stringify(r.data)) as ProjectPageData}, revalidate: 30};
};

export default function ProjectPage(props: Props) {
  const t = useT();
  if (props.status !== "ok") {
    return (
      <>
        <Header />
        <Block>
          <p className="py-24 text-center text-muted">{t.project.unreadable}</p>
        </Block>
      </>
    );
  }
  const {project, open, past, leaderboards, rankUnreadable} = props.data;
  const P = t.project;
  const site = safeHttpUrl(project.links.site);
  const telegram = safeHttpUrl(project.links.telegram);
  /*
   * 로고를 안 올렸으면 이름 첫 글자를 그린다. 핸들로 외부 아바타를 끌어오지 않는다 —
   * 핸들은 바뀌고 남이 가져가므로 그 사람 얼굴이 뜰 수 있고, 방문자 IP 가 제3자에게 간다.
   */
  const logo = safeHttpUrl(project.logo);
  /* 핸들이 아니라 불변 식별자로 연결한다 — 같은 이유 (코드 리뷰 H4) */
  const xUrl = `https://x.com/i/user/${project.xAuthorId}`;

  return (
    <>
      <Head>
        <title>{P.metaTitle(project.name)}</title>
        <meta name="description" content={P.metaDescription(project.name)} />
      </Head>
      <Header />
      <main>
        <Block>
          <div className="flex items-start gap-4 pt-10">
            {logo ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={logo} alt="" className="h-14 w-14 shrink-0 rounded-2xl border border-line-soft object-cover" />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-line-soft text-[22px] font-bold text-muted">
                {project.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-[24px] leading-tight font-bold text-fg">{project.name}</h1>
              {project.about ? <p className="mt-1.5 text-[14px] text-muted">{project.about}</p> : null}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
                <a href={xUrl} target="_blank" rel="noreferrer" className="text-muted hover:text-tide">
                  @{project.xHandle} ↗
                </a>
                <Tag tone="chain">{P.officialX}</Tag>
                {site ? (
                  <a href={site} target="_blank" rel="noreferrer" className="text-muted hover:text-tide">{P.site} ↗</a>
                ) : null}
                {telegram ? (
                  <a href={telegram} target="_blank" rel="noreferrer" className="text-muted hover:text-tide">{P.telegram} ↗</a>
                ) : null}
              </div>
            </div>
          </div>
        </Block>

        <ProjectBody open={open} slug={project.slug} leaderboards={leaderboards} rankUnreadable={rankUnreadable} />

        {past.length > 0 ? (
          <Block>
            <details className="mt-10">
              <summary className="cursor-pointer text-[14px] font-bold text-muted">
                {P.pastTitle} ({past.length})
              </summary>
              <ul className="mt-3 space-y-2">
                {past.map((c) => (
                  <li key={c.id} className="text-[13px] text-dim">
                    {c.title}
                  </li>
                ))}
              </ul>
            </details>
          </Block>
        ) : null}
        <div className="h-20" />
      </main>
      <Footer width="narrow" links={[{href: "/", label: "NARU"}]} />
    </>
  );
}

/** 한 단짜리 본문 폭. 랜딩의 `Section` 은 위아래 여백이 커서 목록 페이지에 맞지 않는다 */
function Block({children}: {children: React.ReactNode}) {
  return <section className="mx-auto max-w-3xl px-6">{children}</section>;
}

const HANDLE = /^[A-Za-z0-9_]{1,15}$/;

/**
 * 열린 캠페인들 + 보는 사람의 상태.
 *
 * 훅은 여기서만 쓴다 — 페이지 본체는 "못 읽음" 일 때 일찍 돌아가서 훅을 둘 수 없다.
 * 초대 링크(`?ref=핸들`)는 세션 저장소에 넣어 둔다. 로그인하러 나갔다 와도 남는다.
 */
function ProjectBody({
  open,
  slug,
  leaderboards,
  rankUnreadable,
}: {
  open: Campaign[];
  slug: string;
  leaderboards: Leaderboard[];
  rankUnreadable: boolean;
}) {
  const P = useT().project;
  const router = useRouter();
  const [status, setStatus] = useState<MissionStatusResponse | null>(null);
  const [xHandle, setXHandle] = useState<string | null>(null);
  const [inviter, setInviter] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  /* 방금 행동한 항목 — 그 항목만 체인에서 다시 읽게 한다 (`/api/mission/status` 의 fc · ft) */
  const focus = useRef<{campaignId: number; termId?: number} | null>(null);
  const ids = open.filter((c) => c.terms.some((t) => t.mission)).map((c) => c.onchainId!);
  const idsKey = ids.join(",");

  useEffect(() => {
    if (!router.isReady) return;
    const key = `naru:ref:${slug}`;
    const ref = typeof router.query.ref === "string" ? router.query.ref.replace(/^@/, "") : "";
    try {
      if (HANDLE.test(ref)) sessionStorage.setItem(key, ref);
      const saved = sessionStorage.getItem(key);
      setInviter(saved && HANDLE.test(saved) ? saved : null);
    } catch {
      setInviter(HANDLE.test(ref) ? ref : null);
    }
  }, [router.isReady, router.query.ref, slug]);

  useEffect(() => {
    if (!idsKey) return;
    let live = true;
    void Promise.all([readMissionStatus(idsKey.split(",").map(Number), tick > 0, slug, focus.current ?? undefined), readSession()]).then(([st, session]) => {
      if (!live) return;
      setStatus(st);
      const x = session?.links?.find((l) => l.platform === "x")?.handle ?? session?.xHandle ?? null;
      setXHandle(x ? x.replace(/^@/, "") : null);
    });
    return () => {
      live = false;
    };
  }, [idsKey, tick, slug]);

  const viewer: Viewer = {status, xHandle, inviter, slug, refresh: (f) => {
      focus.current = f ?? null;
      setTick((n) => n + 1);
    }};
  return (
    <>
      <Block>
        <ClaimBanner viewer={viewer} campaigns={open} />
        <h2 className="mt-10 text-[18px] font-bold text-fg">{P.openTitle}</h2>
        {open.length === 0 ? (
          <p className="mt-4 text-[14px] text-muted">{P.openEmpty}</p>
        ) : (
          <div className="mt-4 space-y-6">
            {open.map((c) => (
              <CampaignBlock key={c.id} c={c} viewer={viewer} />
            ))}
          </div>
        )}
      </Block>
      <Block>
        <Ranking leaderboards={leaderboards} unreadable={rankUnreadable} status={status} />
      </Block>
    </>
  );
}

/** 캠페인(시즌) 하나. 미션 캠페인은 미션 카드를, 옛 캠페인은 캠페인 카드 하나를 그린다 */
function CampaignBlock({c, viewer}: {c: Campaign; viewer: Viewer}) {
  const t = useT();
  const P = t.project;
  const token = resolveToken(c.token, c.tokenRate);
  const left = c.terms.reduce((sum, term) => sum + Math.max(0, term.budget - term.spent), 0);
  const href = `/me/login?next=/me/c/${c.id}`;
  /*
   * 같은 기준의 초대 항목은 카드 하나로 묶는다. 상한이 체인에 고정돼 있어 상한을 풀려고 무제한 항목을
   * 더 붙였다 (#15) — 따로 그리면 같은 "친구 초대" 가 두 장 뜨고 한 장은 "1인 최대 10회" 라고 말한다.
   */
  const missions = c.terms.filter((term, i) => {
    if (!term.mission) return false;
    if (term.mission.template !== "referral") return true;
    return referralGroup(c.terms, term.mission.params.source as number)[0] === i;
  });

  return (
    <article className="plate p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[16px] leading-snug font-bold text-fg">{c.title}</p>
        {/* 낡은 ISR 페이지가 날짜 경계에서 하이드레이션되면 하루 차이가 난다 — 경고만 끈다 */}
        <span suppressHydrationWarning className="tnum shrink-0 text-[12px] font-bold text-fg">
          {P.deadline(daysLeft(c))}
        </span>
      </div>
      <p className="tnum mt-1 text-[12px] text-dim">{P.budgetLeft(amountText(left, token))}</p>

      {missions.length > 0 ? <SeasonGate viewer={viewer} /> : null}
      {missions.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {missions.map((term) => (
            <MissionCard key={term.id} term={term} termId={c.terms.indexOf(term)} campaign={c} viewer={viewer} />
          ))}
        </ul>
      ) : (
        <Link href={href} className="mt-4 inline-block text-[13px] font-bold text-tide">
          {P.details} →
        </Link>
      )}
    </article>
  );
}

function MissionCard({term, termId, campaign, viewer}: {term: Term; termId: number; campaign: Campaign; viewer: Viewer}) {
  const P = useT().project;
  const mission = term.mission!;
  const token = resolveToken(campaign.token, campaign.tokenRate);
  const group = mission.template === "referral" ? referralGroup(campaign.terms, mission.params.source as number) : [termId];
  const members = group.map((i) => campaign.terms[i]);
  /* 묶인 항목 중 하나라도 남았으면 열려 있다. 무제한 항목이 있으면 1인 제한 없음 */
  const exhausted = members.every((t) => t.budget - t.spent < t.unitPrice);
  const perPerson = members.some((t) => t.perPerson === 0) ? 0 : term.perPerson;
  const keepReferral = mission.template === "referral" && campaign.terms[mission.params.source as number]?.mission?.template === "keep_post";
  const conditions = mission.rules.filter((r) => r.kind === "must" || r.kind === "forbid");

  return (
    <li className={cx("rounded-xl border border-line-soft p-4", exhausted && "opacity-60")}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[14px] font-bold text-fg">{keepReferral ? P.referralKeep.title : P.template[mission.template]}</p>
        <p className="tnum text-[16px] font-bold text-fg">{amountText(term.unitPrice, token)}</p>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-2 text-[12px] text-dim">
        <span>{P.perPerson(perPerson)}</span>
        <span>·</span>
        <span>{keepReferral ? P.referralKeep.grade : P.grade[mission.template]}</span>
      </div>
      {/* 프로젝트 확인 미션의 할 일 — 만든 사람이 적은 그대로 (체인 메타 · 번역하지 않는다) */}
      {/* 기준 — 체인 · 양. 양은 만든 사람이 적은 표기("100 NPT")고, 판정은 최소 단위로 한다 */}
      {mission.template === "hold" || (mission.template === "onchain_tx" && (mission.params.chain !== undefined || mission.params.spendLabel)) ? (
        <p className="mt-3 text-[13px] text-muted">
          {evmChain(mission.params.chain)?.name}
          {mission.template === "hold" && mission.params.label ? ` · ≥ ${mission.params.label}` : ""}
          {mission.template === "onchain_tx" && mission.params.spendLabel ? ` · ≥ ${mission.params.spendLabel}` : ""}
        </p>
      ) : null}
      {mission.template === "manual" && typeof mission.params.task === "string" ? (
        <p className="mt-3 whitespace-pre-line text-[13px] text-muted">{mission.params.task}</p>
      ) : null}
      {conditions.length > 0 ? (
        <div className="mt-3">
          <p className="text-[12px] font-bold text-muted">{P.conditions}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[13px] text-muted">
            {conditions.map((r) => (
              <li key={r.id}>{r.text}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {/* 흐리게만 두면 왜 못 누르는지 모른다. 이유를 적는다 */}
      {exhausted ? (
        <p className="mt-3 text-[13px] font-bold text-dim">{P.exhausted}</p>
      ) : (
        <MissionActions campaign={campaign} term={term} termId={termId} viewer={viewer} group={group} />
      )}
    </li>
  );
}

function Ranking({
  leaderboards,
  unreadable,
  status,
}: {
  leaderboards: Leaderboard[];
  unreadable: boolean;
  /** 로그인한 사람의 상태 — 내 줄을 표시하고, 상위 20명 밖이면 내 자리를 따로 보여 준다 */
  status: MissionStatusResponse | null;
}) {
  const P = useT().project;
  const me = status?.session?.address?.toLowerCase() ?? null;
  return (
    <div className="mt-12">
      <h2 className="text-[18px] font-bold text-fg">{P.rankTitle}</h2>
      <p className="mt-1 text-[12px] text-dim">{P.rankNote}</p>
      {unreadable ? (
        <p className="mt-4 text-[14px] text-muted">{P.rankUnreadable}</p>
      ) : leaderboards.length === 0 ? (
        <p className="mt-4 text-[14px] text-muted">{P.rankEmpty}</p>
      ) : (
        leaderboards.map((board) => {
          const mine = status?.ranks?.find((r) => r.tokenAddress === board.tokenAddress) ?? null;
          const amount = (n: number) => `${n.toLocaleString("en-US", {maximumFractionDigits: 2})} ${board.token}`;
          return (
            <div key={board.tokenAddress}>
              {me && mine ? (
                <p className="mt-4 text-[13px] font-bold text-fg">
                  {mine.rank ? P.rankMine(mine.rank, amount(mine.amount)) : P.rankMineNone}
                  {mine.gap !== null ? <span className="ml-2 font-normal text-dim">{P.rankGap(amount(mine.gap))}</span> : null}
                </p>
              ) : null}
              <ol className="mt-3 divide-y divide-line-soft rounded-xl border border-line-soft">
                {board.rows.map((row, i) => (
                  <RankLine key={row.address} rank={i + 1} row={row} amount={amount(row.amount)} isMe={row.address === me} you={P.rankYou} />
                ))}
                {/* 상위 20명 밖이면 맨 아래에 내 줄 — 정적 페이지라 내 줄은 로그인 요청이 따로 가져온다 */}
                {me && mine?.rank && !board.rows.some((r) => r.address === me) ? (
                  <RankLine
                    rank={mine.rank}
                    row={{address: me, handle: status?.session?.xHandle?.replace(/^@/, "") ?? null, amount: mine.amount}}
                    amount={amount(mine.amount)}
                    isMe
                    you={P.rankYou}
                  />
                ) : null}
              </ol>
            </div>
          );
        })
      )}
    </div>
  );
}

function RankLine({rank, row, amount, isMe, you}: {rank: number; row: Leaderboard["rows"][number]; amount: string; isMe: boolean; you: string}) {
  return (
    <li className={cx("flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]", isMe && "bg-tide/8")}>
      <span className="tnum w-8 text-dim">{rank}</span>
      <span className="min-w-0 flex-1 truncate text-fg">
        {row.handle ? `@${row.handle}` : `${row.address.slice(0, 6)}…${row.address.slice(-4)}`}
        {isMe ? <span className="ml-2 text-[11px] font-bold text-tide">{you}</span> : null}
      </span>
      <span className="tnum font-bold text-fg">{amount}</span>
    </li>
  );
}
