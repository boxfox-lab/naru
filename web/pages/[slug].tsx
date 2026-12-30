import Head from "next/head";
import {useRouter} from "next/router";
import {useEffect, useRef, useState} from "react";
import Link from "next/link";
import type {GetStaticPaths, GetStaticProps} from "next";
import {ProjectHeader} from "@/components/project/ProjectHeader";
import {Footer} from "@/components/landing/Page";
import {cx} from "@/components/ui";
import {Glyph, MissionIcon} from "@/components/project/MissionIcon";
import {MissionModal, splitAmount, type Viewer} from "@/components/project/MissionModal";
import {daysUntil, earnedUnits, isSettled, kstClosesLabel, kstDateLabel, missionKey, missionRefs, missionState, nextOpening, pageClock, pageRevalidate, reopenDelay, visibleMissionCampaigns, orderForVisitor, seasonLabel, type MissionRef, type MissionState} from "@/components/project/missionState";
import {AccountCard, LoginButton, LoginCard, RankCard, type ClaimDone} from "@/components/project/ProjectSide";
import {EarningsSheet} from "@/components/project/EarningsSheet";
import {EditableHead, EditBar, useProjectEditor} from "@/components/project/ProjectEditor";
import {readMissionStatus, readSession, type MissionStatusResponse} from "@/remotes";
import {daysLeft} from "@/lib/landing/campaigns";
import {slugProblem, type Project} from "@/lib/core/project";
import {missionTitle, missionWindow} from "@/lib/core/mission";
import {chainText, partnerPage, partnerPageOf, projectAbout} from "@/lib/core/partnerPages";
import {amountText, resolveToken} from "@/lib/core/tokens";
import type {Campaign} from "@/lib/core/types";
import {isRetiredTerm} from "@/lib/chain";
import {useLocale, useT} from "@/lib/i18n";
import {safeHttpUrl} from "@/lib/utils/url";
import type {Leaderboard, PartnerMissions, ProjectPageData} from "@/lib/server/projectPage";
import {NaruMark} from "@/components/NaruMark";

/** NARU 자체 페이지의 slug — 서버의 `HUB_SLUG`(lib/server/projectPage.ts)와 같은 값. 서버 모듈을 화면에 끌어오지 않으려고 따로 둔다 */
const HUB_SLUG = "naru";

/**
 * 프로젝트 페이지 — `narupay.com/[slug]` (PROJECT-PAGES.md §6.1 · 🖥 대시보드 v2 앰버 시안).
 *
 * 로그인 없이 그린다. 초대 링크가 꽂히는 자리라, 들어온 사람이 무엇을 하면 얼마를 받는지
 * 로그인 전에 보여야 한다. 행동(참여)할 때만 로그인으로 보낸다.
 *
 * 색은 이 페이지에서만 앰버다 — 바깥 `.amber` 스코프가 중립색을 중성 회색으로 바꾸고
 * `--color-acc*` 를 강조에 쓴다. 랜딩(초록)과 섞지 않는다 (globals.css).
 *
 * 숫자는 전부 체인에서 온다 — 레코드(EAS) · 예산(에스크로) · 순위(`Paid`).
 * 프로젝트 이름 · 소개 · 규칙 문장은 소유자가 체인에 적은 값이라 번역하지 않는다.
 */

/** `builtAt` — 이 페이지를 만들기 시작한 시각(초). 그 뒤에 열린 미션은 내용이 빠져 있다 (`pageClock`) */
type Props = {status: "ok"; data: ProjectPageData; builtAt: number} | {status: "unreadable"};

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

  const builtAt = Math.floor(Date.now() / 1000);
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
  return {props: {status: "ok", data: JSON.parse(JSON.stringify(r.data)) as ProjectPageData, builtAt}, revalidate: pageRevalidate(r.data.open, builtAt)};
};

/** 아직 줄 수 있는 예산 — 내린 항목(`RETIRED_TERMS`)에 묶인 돈은 빼고 센다 */
function openLeft(c: Campaign): number {
  return c.terms.reduce((sum, term, termId) => (c.onchainId !== undefined && isRetiredTerm(c.onchainId, termId) ? sum : sum + Math.max(0, term.budget - term.spent)), 0);
}

export default function ProjectPage(props: Props) {
  const t = useT();
  if (props.status !== "ok") {
    return (
      <>
        <ProjectHeader />
        <p className="py-24 text-center text-muted">{t.project.unreadable}</p>
        <Footer width="narrow" links={[{href: "/", label: "NARU"}]} />
      </>
    );
  }
  const {project, open, past, leaderboards, rankUnreadable, partners} = props.data;
  const P = t.project;
  /* 링크 카드 설명 — 파트너 페이지가 정했으면 사이트 공통 문장 대신(`_app.tsx` 와 같은 key 라 이게 이긴다) */
  const share = partnerPage(project.slug)?.shareDescription;

  return (
    <>
      <Head>
        <title>{P.metaTitle(project.name)}</title>
        <meta name="description" content={P.metaDescription(project.name)} />
        {share ? <meta key="og:description" property="og:description" content={share} /> : null}
        {share ? <meta key="twitter:description" name="twitter:description" content={share} /> : null}
      </Head>
      {/* 헤더는 ProjectBody 안에서 그린다 — 로그인 버튼이 이 페이지의 세션(`viewer`)과 같이 움직여야 한다 */}
      <ProjectBody project={project} open={open} past={past} leaderboards={leaderboards} rankUnreadable={rankUnreadable} partners={partners ?? []} builtAt={props.builtAt} />
      <Footer width="narrow" links={[{href: "/", label: "NARU"}]} />
    </>
  );
}

/**
 * 프로젝트 머리 (MISSION-GAPS.md A7 · 🖥 대시보드 v2). 히어로 문구("미션과 순위 · 성과만큼 에스크로에서…")는 프로토콜 소개라 뺐다 —
 * 들어온 사람에게는 **누구의 미션인가**가 먼저다. 로고 · 이름 · 공식 X · 한 줄 소개 · 링크. 편집 모드의 머리(`EditableHead`)와 모양이 같다.
 * 모바일은 마감 · 남은 예산을 이름 밑 한 줄로 (데스크톱은 미션 머리의 칩).
 */
function ProjectHead({project, sub}: {project: Project; sub: string | null}) {
  const P = useT().project;
  const locale = useLocale();
  const about = projectAbout(project.slug, project.about, locale);
  const logo = safeHttpUrl(project.logo);
  const site = safeHttpUrl(project.links.site);
  const telegram = safeHttpUrl(project.links.telegram);
  const meta: {href: string; label: string; arrow: boolean}[] = [
    /* 파트너 페이지(`lib/core/partnerPages.ts`)는 체인 레코드가 없어 불변 식별자가 없다 — 핸들 주소로 */
    {href: project.xAuthorId ? `https://x.com/i/user/${project.xAuthorId}` : `https://x.com/${project.xHandle}`, label: `@${project.xHandle}`, arrow: false},
  ];
  if (site) meta.push({href: site, label: new URL(site).host.replace(/^www\./, ""), arrow: true});
  if (telegram) meta.push({href: telegram, label: P.telegram, arrow: true});
  return (
    <section className="flex items-start gap-4 pt-8 sm:gap-5 sm:pt-12">
      {logo ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={logo} alt="" className="size-14 shrink-0 rounded-[18px] object-cover sm:size-[72px] sm:rounded-[22px]" />
      ) : project.slug === HUB_SLUG ? (
        /* NARU 자체 페이지 — 기록에 로고가 없어도 확정 로고를 쓴다 ("N" 첫 글자가 아니라) */
        <span className="flex size-14 shrink-0 items-center justify-center rounded-[18px] bg-[#0d2818] text-[#c5ee8c] sm:size-[72px] sm:rounded-[22px]">
          <NaruMark className="size-7 sm:size-9" />
        </span>
      ) : (
        <span className="flex size-14 shrink-0 items-center justify-center rounded-[18px] bg-acc-weak text-[22px] font-bold text-acc-deep sm:size-[72px] sm:rounded-[22px] sm:text-[26px]">
          {project.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[22px] leading-tight font-bold text-fg sm:text-[26px]">{project.name}</h1>
          {/* slug 는 공식 X 핸들에서 발급된다 — 그 계정이 프로젝트 소유 증명이다 */}
          <span className="inline-flex h-6 items-center rounded-full bg-acc-weak px-2.5 text-[11px] font-bold text-acc-deep">{P.officialX}</span>
        </div>
        {sub ? (
          <p suppressHydrationWarning className="tnum mt-1 text-[13px] text-muted sm:hidden">
            {sub}
          </p>
        ) : null}
        {about ? <p className="mt-1.5 hidden text-[14px] text-muted sm:block">{about}</p> : null}
        <p className="mt-1.5 hidden flex-wrap items-center gap-x-1.5 text-[13px] text-muted sm:flex">
          {meta.map((m, i) => (
            <span key={m.href} className="inline-flex items-center gap-1.5">
              {i > 0 ? <span className="text-dim">·</span> : null}
              <a href={m.href} target="_blank" rel="noreferrer" className="hover:text-acc-deep">
                {m.label}
                {m.arrow ? " ↗" : ""}
              </a>
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}

const HANDLE = /^[A-Za-z0-9_]{1,15}$/;

/**
 * 머리 아래 전부 + 보는 사람의 상태.
 *
 * 훅은 여기서만 쓴다 — 페이지 본체는 "못 읽음" 일 때 일찍 돌아가서 훅을 둘 수 없다.
 * 초대 링크(`?ref=핸들`)는 세션 저장소에 넣어 둔다. 로그인하러 나갔다 와도 남는다.
 * 미션 모달은 주소(`?m=<캠페인>-<항목>`)로 연다 — 새로고침 · 공유 · 로그인 뒤 돌아오기에 그대로 열린다.
 */
function ProjectBody({
  project,
  open,
  past,
  leaderboards,
  rankUnreadable,
  partners,
  builtAt,
}: {
  project: Project;
  open: Campaign[];
  past: Campaign[];
  leaderboards: Leaderboard[];
  rankUnreadable: boolean;
  partners: PartnerMissions[];
  builtAt: number;
}) {
  const P = useT().project;
  const locale = useLocale();
  const router = useRouter();
  const slug = project.slug;
  const [status, setStatus] = useState<MissionStatusResponse | null>(null);
  const [xHandle, setXHandle] = useState<string | null>(null);
  const [inviter, setInviter] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [claimed, setClaimed] = useState<ClaimDone | null>(null);
  /* 방금 행동한 항목 — 그 항목만 체인에서 다시 읽게 한다 (`/api/mission/status` 의 fc · ft) */
  const focus = useRef<{campaignId: number; termId?: number} | null>(null);
  const ids = open.filter((c) => c.terms.some((t) => t.mission)).map((c) => c.onchainId!);
  const idsKey = ids.join(",");

  /* 파트너 페이지로 나눈 미션의 옛 주소(`/naru?m=1000026-1`)는 그 파트너 페이지의 같은 미션으로 보낸다. 다른 쿼리(ref 등)는 그대로 */
  useEffect(() => {
    if (!router.isReady || slug !== HUB_SLUG) return;
    const m = typeof router.query.m === "string" ? /^(\d+)-(\d+)$/.exec(router.query.m) : null;
    const page = m ? partnerPageOf(Number(m[1]), Number(m[2])) : undefined;
    if (!page) return;
    const {slug: _slug, ...query} = router.query;
    void router.replace({pathname: `/${page.slug}`, query}, undefined, {scroll: false});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.m, slug]);

  useEffect(() => {
    if (!router.isReady) return;
    const key = `naru:ref:${slug}`;
    const ref = typeof router.query.ref === "string" ? router.query.ref.replace(/^@/, "") : "";
    try {
      if (HANDLE.test(ref)) sessionStorage.setItem(key, ref);
      let saved = sessionStorage.getItem(key);
      /*
       * 파트너 페이지로 나눈 미션(`lib/core/partnerPages.ts`)의 옛 초대 링크는 `/naru?ref=` 다 — 파트너 페이지만 거기서 받은 초대를
       * 이어받는다. 자기 자리에 옮겨 둬야 지갑 앱으로 넘길 때(`WalletSheet` linkWithInvite)도 남는다
       */
      const hubRef = !saved && partnerPage(slug) ? sessionStorage.getItem(`naru:ref:${HUB_SLUG}`) : null;
      if (hubRef && HANDLE.test(hubRef)) {
        sessionStorage.setItem(key, hubRef);
        saved = hubRef;
      }
      setInviter(saved && HANDLE.test(saved) ? saved : null);
    } catch {
      setInviter(HANDLE.test(ref) ? ref : null);
    }
  }, [router.isReady, router.query.ref, slug]);

  useEffect(() => {
    if (!idsKey) {
      /* 미션이 없어도 로그인 여부는 오른쪽 열이 쓴다 */
      void readSession().then((session) => setStatus({session: session?.address ? {address: session.address, xHandle: session.xHandle ?? null} : null}));
      return;
    }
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

  /* 함수를 그대로 넘기면 flatMap 의 순번이 `now` 자리로 들어가, 시작 시각이 있는 미션이 전부 「공개 전」으로 숨는다 */
  const clock = pageClock(open, builtAt);
  const refs = open.flatMap((c) => missionRefs(c, clock));
  /* 미션이 없는 옛 캠페인(매체별 글 캠페인)은 미션처럼 크게 세우지 않고 아래 한 판에 줄로 */
  /* 미션이 전부 공개 전인 캠페인은 세우지 않는다 — 카드 없는 빈 섹션이 된다 (`visibleMissionCampaigns`) */
  const missionCampaigns = visibleMissionCampaigns(open, clock);
  const legacy = open.filter((c) => !c.terms.some((x) => x.mission));
  /* 시작 전 파트너 페이지는 여는 날짜를 알린다 — 소개 글을 보고 미리 온 사람이 다시 올 수 있게 */
  const opening = missionCampaigns.length === 0 && partnerPage(slug) ? nextOpening(open, clock) : null;
  const opensAt = opening?.opensAt ?? null;
  /* 여는 시각이 되면 다시 불러온다. 횟수는 탭에 적어 두어, 서버가 새 화면을 못 만들 때 끝없이 되풀이하지 않는다 */
  useEffect(() => {
    if (opensAt === null) return;
    const key = `naru:reopen:${slug}:${opensAt}`;
    let tries = 0;
    try {
      tries = Number(sessionStorage.getItem(key)) || 0;
    } catch {
      return;
    }
    const wait = reopenDelay(opensAt, tries);
    if (wait === null) return;
    const id = setTimeout(() => {
      try {
        sessionStorage.setItem(key, String(tries + 1));
      } catch {
        return;
      }
      window.location.reload();
    }, wait);
    return () => clearTimeout(id);
  }, [opensAt, slug]);
  const openKey = typeof router.query.m === "string" ? router.query.m : null;
  const current = refs.find((r) => missionKey(r) === openKey) ?? null;

  const viewer: Viewer = {
    status,
    xHandle,
    inviter,
    slug,
    projectName: project.name,
    refresh: (f) => {
      focus.current = f ?? null;
      setTick((n) => n + 1);
    },
    open: (key) => {
      /* 모달 결과 쿼리(디스코드 `dc` · `dct`)는 닫을 때 같이 지운다 — 다시 열면 지난 결과가 뜬다 */
      const {m: _m, dc: _dc, dct: _dct, ...rest} = router.query;
      void router.replace({pathname: router.pathname, query: key ? {...rest, m: key} : rest}, undefined, {shallow: true, scroll: false});
    },
  };

  /*
   * 편집 모드 — 소유자 세션일 때만. 남들에게 어떻게 보이나를 고치는 화면이라 머리 아래는 로그인 전 방문자가 보는
   * 그대로(내 계정 · 받을 보상 대신 로그인 안내 · 순위) 흐리게 깐다 (SCREENS-PROJECT.md §2.7)
   */
  const editing = router.query.edit !== undefined && !!status?.session && status.session.address.toLowerCase() === project.owner.toLowerCase();
  const [toast, setToast] = useState(false);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(false), 2600);
    return () => clearTimeout(id);
  }, [toast]);
  const exitEdit = (saved: boolean) => {
    const {edit: _edit, ...rest} = router.query;
    if (saved) setToast(true);
    /* 얕게 바꾸지 않는다 — 서버가 저장 직후 페이지를 다시 만들었으니(`revalidate`) 새 props 를 받아 온다 */
    void router.replace({pathname: router.pathname, query: rest}, undefined, {scroll: false});
  };
  const hub = project.slug === HUB_SLUG;
  const shown: Viewer = editing ? {...viewer, status: {session: null}, xHandle: null, inviter: null, open: () => {}} : viewer;

  const states = new Map(refs.map((r) => [missionKey(r), missionState(r, shown.status, shown.xHandle)]));
  const next = current
    ? (refs.find((r) => r.campaign === current.campaign && r !== current && !isSettled(states.get(missionKey(r))!) && states.get(missionKey(r))!.kind !== "locked") ?? null)
    : null;

  /* 모바일 머리 아래 한 줄 — 첫 미션 캠페인의 마감 · 남은 예산 */
  const lead = missionCampaigns[0] ?? null;
  const leadToken = lead ? resolveToken(lead.token, lead.tokenRate) : null;
  /* 같은 토큰의 미션 캠페인을 합친다 — 「NARU 데일리」를 따로 연 뒤 첫 캠페인 몫만 보였다 (2026-11-02) */
  const leadLeft = lead
    ? missionCampaigns.filter((c) => (c.tokenAddress ?? c.token) === (lead.tokenAddress ?? lead.token)).reduce((sum, c) => sum + openLeft(c), 0)
    : 0;
  const sub = lead && leadToken ? `${P.deadline(daysLeft(lead))} · ${P.budgetLeft(amountText(leadLeft, leadToken))}` : null;
  /*
   * 순위는 한 표 — 지금 미션 캠페인의 정산 토큰 (A4). 옛 글 캠페인(다른 토큰)의 표는 이 페이지에 세우지 않는다.
   * 미션 캠페인이 없으면 표가 하나뿐일 때만 그 표를 쓴다
   */
  const leadTokenAddress = (lead?.chainToken ?? "").toLowerCase();
  const board = leaderboards.find((b) => b.tokenAddress === leadTokenAddress) ?? (lead ? null : leaderboards.length === 1 ? leaderboards[0] : null);
  /* 참여 번호는 순위표와 같은 토큰 묶음에서 센다 — 표가 없으면 번호도 없다 */
  const member = board ? (shown.status?.ranks?.find((r) => r.tokenAddress === board.tokenAddress)?.member ?? null) : null;
  const account = <AccountCard viewer={shown} campaigns={[...open, ...past]} done={claimed} onClaimed={setClaimed} member={member} />;
  /* 적립 내역 — 받기 판 밖 (피그마 N1). 주소(`?earnings=1`)로 연다: 새로고침 · 뒤로 가기에 그대로 */
  const showEarnings = router.query.earnings !== undefined && !!status?.session && !editing;
  const setEarnings = (on: boolean) => {
    const {earnings: _e, ...rest} = router.query;
    void router.replace({pathname: router.pathname, query: on ? {...rest, earnings: "1"} : rest}, undefined, {shallow: true, scroll: false});
  };
  const earningsLink = shown.status?.session ? (
    <button onClick={() => setEarnings(true)} className="inline-flex items-center gap-1 px-1 text-[14px] font-bold text-fg hover:text-acc-deep">
      {P.page.earningsLink}
      <Glyph name="chevron" className="size-4" />
    </button>
  ) : null;
  /* 순위표(전체)의 적립자 수 + 1 — 지금 시작하면 몇 번째 멤버인가. 못 읽었으면 안 보인다 */
  /* 미션 캠페인은 있는데 그 토큰의 표가 없으면 아직 아무도 적립 전이다 — 첫 멤버 자리다 (새 NPT 로 다시 시작한 직후) */
  const nextMember = rankUnreadable ? null : board ? board.total + 1 : lead ? 1 : null;
  const rankCard = <RankCard board={board} unreadable={rankUnreadable} status={shown.status} />;

  const layout = (headNode: React.ReactNode) => (
    <>
      {headNode}

      <div className={cx(editing && "pointer-events-none opacity-40 select-none")} aria-hidden={editing || undefined}>
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
          <div className="min-w-0">
            {/* 모바일은 내 계정 · 받기 판을 머리 바로 아래에 */}
            <div className="mt-5 space-y-3 lg:hidden">
              <LoginCard viewer={shown} nextMember={nextMember} />
              {account}
              {earningsLink}
            </div>

            {opening ? (
              <section className="a-card mt-8 px-5 py-6 sm:px-6">
                <h2 className="tnum text-[20px] leading-snug font-bold text-fg sm:text-[22px]">{P.opensOn(kstDateLabel(opening.opensAt, locale, true))}</h2>
                <p className="tnum mt-2 text-[14px] text-muted">{opening.closesAt === null ? P.opensKst : P.opensUntil(kstDateLabel(opening.closesAt, locale))}</p>
              </section>
            ) : missionCampaigns.length === 0 && legacy.length === 0 ? (
              <p className="mt-8 text-[14px] text-muted">{P.openEmpty}</p>
            ) : null}
            {missionCampaigns.map((c) => (
              <MissionSection
                key={c.id}
                c={c}
                refs={refs.filter((r) => r.campaign === c)}
                states={states}
                viewer={shown}
                named={missionCampaigns.length > 1}
              />
            ))}
            {partners.length > 0 ? <PartnerMissionList list={partners} /> : null}
            {legacy.length > 0 ? <LegacyCampaigns list={legacy} /> : null}

            {past.length > 0 ? (
              <details className="mt-10">
                <summary className="cursor-pointer text-[14px] font-bold text-muted">
                  {P.pastTitle} ({past.length})
                </summary>
                <ul className="mt-3 space-y-2">
                  {past.map((c) => (
                    <li key={c.id} className="text-[13px] text-dim">
                      {chainText(c.title, locale)}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}

            <div data-rank className="mt-12 scroll-mt-20 lg:hidden">
              {rankCard}
            </div>
          </div>

          <aside className="hidden lg:sticky lg:top-20 lg:mt-8 lg:block lg:space-y-4 lg:self-start">
            <LoginCard viewer={shown} nextMember={nextMember} />
            {account}
            {earningsLink}
            <div data-rank className="scroll-mt-20">
              {rankCard}
            </div>
          </aside>
        </div>
      </div>

      {current && !editing ? <MissionModal key={openKey} mission={current} viewer={viewer} next={next} /> : null}
      {showEarnings && !current ? <EarningsSheet viewer={viewer} campaigns={[...open, ...past]} done={claimed} onClose={() => setEarnings(false)} onClaimed={setClaimed} /> : null}
      {toast ? (
        <p role="status" className="rise fixed bottom-8 left-1/2 z-50 -translate-x-1/2 rounded-full bg-fg px-5 py-3 text-[14px] font-bold text-white shadow-lg">
          {P.edit.saved}
        </p>
      ) : null}
    </>
  );

  return (
    <>
      <ProjectHeader viewer={shown} hub={hub} />
      <main className={`amber ${hub ? "naru-theme " : ""}mx-auto max-w-[1180px] px-5 pb-8 sm:px-7`}>
        {editing ? <EditMode project={project} onExit={exitEdit} layout={layout} /> : layout(<ProjectHead project={project} sub={sub} />)}
        <div className="h-16" />
      </main>
    </>
  );
}

/** 편집 상태는 편집할 때만 산다 — 저장 뒤 새 props 로 다시 들어오면 처음부터 */
function EditMode({project, onExit, layout}: {project: Project; onExit: (saved: boolean) => void; layout: (head: React.ReactNode) => React.ReactNode}) {
  const editor = useProjectEditor(project, onExit);
  return (
    <>
      <EditBar editor={editor} onCancel={() => onExit(false)} />
      {layout(<EditableHead project={project} editor={editor} />)}
    </>
  );
}

/**
 * 미션 캠페인 하나 — 머리(지금 할 수 있는 미션 · 마감 · 남은 예산) → 진척 → [초대 · 로그인 안내] → 할 수 있는 미션 카드 →
 * 끝냈거나 닫힌 미션 (🖥 대시보드 v2 · 피그마 N1).
 *
 * 진척(A5)은 로그인한 사람에게만 — `N개 중 M개 적립`. 로그인 전 카드에는 "진행 가능" 같은 정보 없는 칩을 달지 않는다.
 * 캠페인이 둘 이상이면 머리에 캠페인 이름을 붙인다 (체인에 적힌 제목이라 번역하지 않는다).
 */
function MissionSection({c, refs, states, viewer, named}: {c: Campaign; refs: MissionRef[]; states: Map<string, MissionState>; viewer: Viewer; named: boolean}) {
  const t = useT();
  const P = t.project;
  const A = P.act;
  const locale = useLocale();
  const sectionName = seasonLabel(c, viewer.projectName, locale, P.page.seasonLabel);
  const token = resolveToken(c.token, c.tokenRate);
  const left = openLeft(c);
  /* 상태를 아직 못 읽었으면(null) 로그인 안내를 띄우지 않는다 — 로그인한 사람에게 깜빡이지 않게 */
  const loggedOut = viewer.status !== null && !viewer.status.session;
  const loggedIn = !!viewer.status?.session;
  const stateOf = (r: MissionRef) => states.get(missionKey(r))!;
  const active = orderForVisitor(refs.filter((r) => !isSettled(stateOf(r))), viewer.status);
  const settled = refs.filter((r) => isSettled(stateOf(r)));
  const earned = refs.filter((r) => earnedUnits(r, viewer.status) > 0).length;

  /* 메인의 파트너 카드가 `/naru#c<번호>` 로 이 자리에 보낸다 */
  return (
    <section id={c.onchainId !== undefined ? `c${c.onchainId}` : undefined} className="mt-9 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[18px] font-bold tracking-[-0.01em] text-fg">{named && sectionName ? P.page.namedOpen(sectionName) : P.openTitle}</h2>
        <div className="hidden gap-2 sm:flex">
          {/* 낡은 ISR 페이지가 날짜 경계에서 하이드레이션되면 하루 차이가 난다 — 경고만 끈다 */}
          <span suppressHydrationWarning className="tnum inline-flex h-7 items-center rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted">
            {P.deadline(daysLeft(c))}
          </span>
          <span className="tnum inline-flex h-7 items-center rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted">{P.budgetLeft(amountText(left, token))}</span>
        </div>
      </div>

      {loggedIn && refs.length > 0 ? (
        <div className="mt-4">
          {/* "Earned on N of M" 문구는 뺐다(2026-11-01 사용자) — 막대만 남기고 읽는 문장은 스크린리더에 */}
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={P.page.progress(refs.length, earned)} aria-valuemin={0} aria-valuemax={refs.length} aria-valuenow={earned}>
            <div className="h-full rounded-full bg-acc transition-[width] duration-500" style={{width: `${(earned / refs.length) * 100}%`}} />
          </div>
        </div>
      ) : null}

      {viewer.inviter || loggedOut ? (
        /* 초대 없이 로그인만 안내할 때는 모바일에서만 — 데스크톱은 오른쪽 열 맨 위가 같은 말을 한다 */
        <div className={cx("mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-[14px] bg-acc-weak px-5 py-4", !viewer.inviter && "justify-start lg:hidden")}>
          {viewer.inviter ? (
            <div>
              <p className="text-[14px] font-bold text-fg">{A.invitedTitle(viewer.inviter)}</p>
              <p className="mt-0.5 text-[12px] text-muted">{A.invitedLead}</p>
            </div>
          ) : null}
          {loggedOut ? <LoginButton viewer={viewer} label={`${A.login} →`} className="text-[13px] font-bold text-acc-deep disabled:text-dim" /> : null}
        </div>
      ) : null}

      {/* 2열 (🖥 대시보드 v2). 3열이면 `+500 / 명 NPT` 배지가 칩을 밀어 화살표와 겹쳤다 (MISSION-GAPS.md A1) */}
      {active.length > 0 ? (
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
          {active.map((r) => (
            <MissionCard key={missionKey(r)} mission={r} state={stateOf(r)} viewer={viewer} />
          ))}
        </ul>
      ) : null}

      {settled.length > 0 ? (
        <>
          <h3 className="mt-9 text-[15px] font-bold text-fg">{loggedIn ? P.page.closedTitle : P.page.closedTitleOut}</h3>
          <ul className="mt-3 divide-y divide-line rounded-[14px] border border-line bg-surface-2 px-4 sm:px-5">
            {settled.map((r) => (
              <ClosedRow key={missionKey(r)} mission={r} state={stateOf(r)} viewer={viewer} />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

/** 카드 칩 — 정보가 있을 때만. "진행 가능" 은 달지 않는다 (A5) */
function CardChip({state}: {state: MissionState}) {
  const C = useT().project.page.chip;
  if (state.kind === "progress") return <span className="a-tag a-tag-prog tnum"><Dot />{C.progress(state.n, state.max)}</span>;
  if (state.kind === "invited") return <span className="a-tag a-tag-prog"><Dot />{C.invited(state.n)}</span>;
  if (state.kind === "daily") return <span className={cx("a-tag", state.today ? "a-tag-ok" : "a-tag-prog")}><Dot />{state.today ? C.todayDone : C.todayOpen}</span>;
  if (state.kind === "streak" && state.count !== null) return <StreakChip count={state.count} days={state.days} />;
  if (state.kind === "locked") return <span className="a-tag a-tag-mut">{C.locked}</span>;
  return null;
}

function StreakChip({count, days}: {count: number; days: number}) {
  const S = useT().project.streak;
  return <span className="a-tag a-tag-prog tnum"><Dot />{S.chip(count, days)}</span>;
}

function Dot() {
  return <span className="size-1.5 rounded-full bg-current" />;
}

/** 카드 둘째 줄 — 몇 번 받을 수 있나 (초대는 1인 상한, 체크인은 하루 한 번) */
function cardSub(P: ReturnType<typeof useT>["project"], ref: MissionRef): string {
  const m = ref.term.mission!;
  if (m.template === "daily_checkin") return P.page.dailySub(ref.term.perPerson);
  if (m.template === "daily_streak") return P.streak.sub(Number(m.params.days));
  if (m.template === "referral") {
    const caps = ref.group.map((i) => ref.campaign.terms[i].perPerson);
    return caps.includes(0) ? P.perPerson(0) : P.page.inviteCap(caps.reduce((a, b) => a + b, 0));
  }
  return P.perPerson(ref.term.perPerson);
}

/**
 * 미션 카드 — 아이콘 · 칩 → 이름 → 몇 번 → 보상 · 화살표 (🖥 대시보드 v2 · A6). 모바일은 한 줄(아이콘 · 이름+보상 · 칩 · 화살표).
 * 행동은 누르면 뜨는 모달에서 한다. 잠김 · 소진은 inset 배경 + 글자 흐림.
 */
function MissionCard({mission: ref, state, viewer}: {mission: MissionRef; state: MissionState; viewer: Viewer}) {
  const P = useT().project;
  const mission = ref.term.mission!;
  const keepReferral = mission.template === "referral" && ref.campaign.terms[mission.params.source as number]?.mission?.template === "keep_post";
  const {num, unit} = splitAmount(ref.term.unitPrice, ref);
  const locale = useLocale();
  const name = keepReferral ? P.referralKeep.title : (missionTitle(mission, locale) ?? P.template[mission.template]);
  const per = mission.template === "referral" ? ` ${P.page.perFriend}` : mission.template === "daily_checkin" ? ` ${P.page.perDay}` : "";
  const off = state.kind === "locked" || state.kind === "exhausted";
  const closes = missionWindow(mission).closesAt;

  return (
    <li>
      <button onClick={() => viewer.open(missionKey(ref))} className={cx("a-card a-quest flex h-full w-full items-center gap-3 px-4 py-4 text-left sm:flex-col sm:items-stretch sm:gap-0 sm:px-5 sm:py-5", off && "is-off")}>
        <span className="flex items-start justify-between sm:w-full">
          <MissionIcon template={mission.template} />
          <span className="hidden sm:inline-flex">
            <CardChip state={state} />
          </span>
        </span>
        <span className="min-w-0 flex-1 sm:mt-4">
          <span className={cx("block truncate text-[15px] font-bold sm:text-[16px]", off ? "text-dim" : "text-fg")}>{name}</span>
          <span className="mt-1 hidden text-[12.5px] text-dim sm:block">{cardSub(P, ref)}</span>
          {closes !== null && state.kind === "open" ? (
            <span suppressHydrationWarning className="mt-1.5 inline-flex a-tag a-tag-prog tnum">
              <Dot />
              {P.page.chip.closes(kstClosesLabel(closes, locale))}
            </span>
          ) : null}
          <span className={cx("tnum mt-0.5 block text-[14px] font-bold sm:mt-4 sm:text-[15px]", off ? "text-dim" : "text-fg")}>
            +{num}
            {per}
            <span className="ml-1 text-[12px] font-medium text-dim">{unit}</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 sm:hidden">
          <CardChip state={state} />
        </span>
        <Glyph name="chevron" className={cx("size-[18px] shrink-0 text-fg sm:absolute sm:right-5 sm:bottom-5", off && "text-dim")} />
      </button>
    </li>
  );
}

/** 끝냈거나 닫힌 미션 한 줄 — 적립됨 · 확인 기다림(D-n) · 예산 소진 */
function ClosedRow({mission: ref, state, viewer}: {mission: MissionRef; state: MissionState; viewer: Viewer}) {
  const P = useT().project;
  const C = P.page.chip;
  const locale = useLocale();
  const mission = ref.term.mission!;
  const keepReferral = mission.template === "referral" && ref.campaign.terms[mission.params.source as number]?.mission?.template === "keep_post";
  const {num} = splitAmount(ref.term.unitPrice, ref);
  const off = state.kind === "exhausted" || state.kind === "ended";
  return (
    <li>
      <button onClick={() => viewer.open(missionKey(ref))} className="flex w-full items-center gap-3 py-3.5 text-left">
        <span className={cx(off && "opacity-50")}>
          <MissionIcon template={mission.template} />
        </span>
        <span className={cx("min-w-0 flex-1 truncate text-[14px] font-bold", off ? "text-dim" : "text-fg")}>{keepReferral ? P.referralKeep.title : (missionTitle(mission, locale) ?? P.template[mission.template])}</span>
        {state.kind === "done" ? (
          <span className="a-tag a-tag-ok"><Dot />{C.accrued}</span>
        ) : state.kind === "wait" ? (
          <span suppressHydrationWarning className="a-tag a-tag-prog"><Dot />{C.wait(daysUntil(state.at))}</span>
        ) : (
          <span className="text-[12px] text-dim">{state.kind === "ended" ? C.ended : C.exhausted}</span>
        )}
        <span className={cx("tnum w-20 text-right text-[14px] font-bold", off ? "text-dim" : "text-fg")}>+{num}</span>
      </button>
    </li>
  );
}

/** 미션이 없는 옛 캠페인 — 글을 올리고 받는 캠페인 상세(`/me/c/[id]`)로 보낸다 */
/** 파트너 대시보드로 보내는 줄 — 허브(`/naru`)에만 (MISSIONS.md §개편 · 파트너) */
function PartnerMissionList({list}: {list: PartnerMissions[]}) {
  const P = useT().project;
  const locale = useLocale();
  return (
    <section className="mt-12">
      <h2 className="text-[17px] font-extrabold tracking-[-0.02em] text-fg">{P.page.partners.title}</h2>
      <p className="mt-1 text-[13px] text-dim">{P.page.partners.sub}</p>
      <ul className="a-card mt-4 divide-y divide-line px-5">
        {list.map((p) => {
          const days = Math.max(0, Math.ceil((p.endsAt - Date.now()) / 86_400_000));
          return (
            <li key={p.slug}>
              <Link href={`/${p.slug}`} className="group flex items-center gap-3 py-4">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold text-fg">{p.name}</span>
                  {p.about ? <span className="mt-0.5 block truncate text-[12px] text-muted">{projectAbout(p.slug, p.about, locale)}</span> : null}
                  <span suppressHydrationWarning className="tnum mt-0.5 block text-[12px] text-dim">
                    {P.page.partners.missions(p.missions)} · {P.deadline(days)}
                  </span>
                </span>
                <Glyph name="chevron" className="text-dim transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LegacyCampaigns({list}: {list: Campaign[]}) {
  const P = useT().project;
  return (
    <section className="mt-12">
      <h2 className="text-[17px] font-extrabold tracking-[-0.02em] text-fg">{P.page.otherCampaigns}</h2>
      <ul className="a-card mt-4 divide-y divide-line px-5">
        {list.map((c) => {
          const token = resolveToken(c.token, c.tokenRate);
          const left = openLeft(c);
          return (
            <li key={c.id}>
              <Link href={`/me/login?next=/me/c/${c.id}`} className="group flex items-center gap-3 py-4">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold text-fg">{c.title}</span>
                  <span suppressHydrationWarning className="tnum mt-0.5 block text-[12px] text-dim">
                    {P.deadline(daysLeft(c))} · {P.budgetLeft(amountText(left, token))}
                  </span>
                </span>
                <Glyph name="chevron" className="text-dim transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
