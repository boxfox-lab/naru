import Head from "next/head";
import {useRouter} from "next/router";
import {useEffect, useRef, useState} from "react";
import Link from "next/link";
import type {GetStaticPaths, GetStaticProps} from "next";
import {ProjectHeader} from "@/components/project/ProjectHeader";
import {Footer} from "@/components/landing/Page";
import {cx} from "@/components/ui";
import {Glyph} from "@/components/project/MissionIcon";
import {MissionModal, splitAmount, type Viewer} from "@/components/project/MissionModal";
import {daysUntil, isSettled, missionKey, missionRefs, missionState, seasonName, type MissionRef, type MissionState} from "@/components/project/missionState";
import {AccountCard, LoginButton, LoginCard, RankCard, SeasonBonusCard} from "@/components/project/ProjectSide";
import {EditableHead, EditBar, useProjectEditor} from "@/components/project/ProjectEditor";
import {readMissionStatus, readSession, type MissionStatusResponse} from "@/remotes";
import {daysLeft} from "@/lib/landing/campaigns";
import {slugProblem, type Project} from "@/lib/core/project";
import {amountText, resolveToken} from "@/lib/core/tokens";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {safeHttpUrl} from "@/lib/utils/url";
import type {Leaderboard, ProjectPageData} from "@/lib/server/projectPage";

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
        <ProjectHeader />
        <p className="py-24 text-center text-muted">{t.project.unreadable}</p>
        <Footer width="narrow" links={[{href: "/", label: "NARU"}]} />
      </>
    );
  }
  const {project, open, past, leaderboards, rankUnreadable} = props.data;
  const P = t.project;

  return (
    <>
      <Head>
        <title>{P.metaTitle(project.name)}</title>
        <meta name="description" content={P.metaDescription(project.name)} />
      </Head>
      {/* 헤더는 ProjectBody 안에서 그린다 — 로그인 버튼이 이 페이지의 세션(`viewer`)과 같이 움직여야 한다 */}
      <ProjectBody project={project} open={open} past={past} leaderboards={leaderboards} rankUnreadable={rankUnreadable} />
      <Footer width="narrow" links={[{href: "/", label: "NARU"}]} />
    </>
  );
}

/**
 * 히어로 — eyebrow(프로젝트 이름 · 공식 X) + 제목 + 통계 + 3D 나루터 아트 (🖥 대시보드 v2 시안 §7).
 * 통계는 열린 시즌 전체에서 센다: 미션 수 · 가장 가까운 마감 · 보상 풀 합계.
 */
function Hero({project, season, missions, participants, deadline, reward}: {project: Project; season: string | null; missions: number; participants: number | null; deadline: number | null; reward: string | null}) {
  const P = useT().project;
  const site = safeHttpUrl(project.links.site);
  const telegram = safeHttpUrl(project.links.telegram);
  const xUrl = `https://x.com/i/user/${project.xAuthorId}`;
  const meta: {href: string; label: string; arrow: boolean}[] = [{href: xUrl, label: `@${project.xHandle}`, arrow: false}];
  if (site) meta.push({href: site, label: new URL(site).host.replace(/^www\./, ""), arrow: true});
  if (telegram) meta.push({href: telegram, label: P.telegram, arrow: true});

  const stats: {k: string; v: React.ReactNode}[] = [];
  stats.push({k: P.page.statMissions, v: <>{missions}<span className="ml-1 font-sans text-[12px] font-bold text-dim">{P.page.statMissionsUnit}</span></>});
  /* 참여자 — 체인 `Joined` 로그를 센 값. 못 셌으면(null) 통계에서 뺀다 (0 으로 지어내지 않는다) */
  if (participants !== null)
    stats.push({
      k: P.page.statParticipants,
      v: (
        <>
          {participants.toLocaleString("en-US")}
          <span className="ml-1 font-sans text-[12px] font-bold text-dim">{P.page.statParticipantsUnit}</span>
        </>
      ),
    });
  if (deadline !== null) stats.push({k: P.page.statDeadline, v: <span className="text-acc-deep">{P.deadline(deadline)}</span>});
  if (reward) stats.push({k: P.page.statReward, v: reward});

  return (
    <section className="relative pt-12 pb-7 sm:pt-[54px]">
      {/* eyebrow — 프로젝트 · 시즌 (🖥 v2 시안). 공식 X 검증은 slug 자체가(핸들에서 발급) 보증하므로 시안엔 배지가 없다 */}
      <p className="text-[12px] font-bold tracking-[0.07em] text-dim uppercase">
        {project.name}
        {season ? ` · ${season}` : ""}
      </p>
      <h1 className="mt-2 text-[40px] leading-[1.02] font-extrabold tracking-[-0.02em] text-fg sm:text-[50px]">{P.page.heroTitle}</h1>
      {project.about ? <p className="mt-2.5 max-w-[560px] text-[14px] text-muted">{project.about}</p> : null}

      {stats.length > 0 ? (
        <div className="mt-6 flex max-w-[560px] flex-wrap gap-y-4">
          {stats.map((s) => (
            <div key={s.k} className="a-stat">
              <p className="text-[11px] font-bold tracking-wide text-dim uppercase">{s.k}</p>
              <p className="tnum mt-1.5 flex items-baseline gap-1 font-mono text-[21px] font-extrabold tracking-[-0.01em] text-fg">{s.v}</p>
            </div>
          ))}
        </div>
      ) : null}

      <p className="mt-4 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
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

      {/* 3D 나루터 — 가장자리를 radial 마스크로 녹인다 (시안 .heroimg) */}
      <img
        src="/naru-hero.png"
        alt=""
        aria-hidden
        className="pointer-events-none absolute top-0 right-0 hidden size-[300px] object-contain lg:block"
        style={{
          WebkitMaskImage: "radial-gradient(circle at 50% 49%, #000 55%, transparent 73%)",
          maskImage: "radial-gradient(circle at 50% 49%, #000 55%, transparent 73%)",
        }}
      />
    </section>
  );
}

/** 돛단배 마크 — NARU 모티프. 프로젝트 탭 타일에 쓴다 (currentColor 로 활성/예시 색이 바뀐다) */
function BoatMark({className}: {className?: string}) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3 7 12h5V3zM13.5 6l3.5 6h-3.5M4.5 15h15l-2.2 4.1a2 2 0 0 1-1.76 1.05H8.46a2 2 0 0 1-1.76-1.05L4.5 15z" />
    </svg>
  );
}

/**
 * 프로젝트 전환 (🖥 v2 시안 `switch`). 지금 프로젝트가 활성(앰버), 나머지는 "예시" 자리로 보여 준다 —
 * 아직 다른 프로젝트로 넘어갈 수 없다는 걸 배지로 정직하게 표시한다 (없는 걸 있는 척하지 않는다).
 */
function ProjectSwitcher({project}: {project: Project}) {
  const P = useT().project.page;
  return (
    <div className="flex flex-wrap items-center gap-2.5 pt-7">
      <span className="mr-1 text-[11px] font-bold tracking-wide text-dim uppercase">{P.projectLabel}</span>
      <span className="a-ptab is-active">
        <span className="a-ptab-mark">
          <BoatMark className="size-[16px]" />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="truncate text-[13px] font-bold text-fg">{project.name}</span>
          <span className="text-[11px] text-acc-deep">{P.projectTabActive}</span>
        </span>
      </span>
      {[P.exampleA, P.exampleB].map((name) => (
        <span key={name} className="a-ptab" aria-disabled>
          <span className="a-ptab-mark">
            <BoatMark className="size-[16px]" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-[13px] font-bold text-dim">{name}</span>
            <span className="text-[11px] text-dim">{P.projectTabExample}</span>
          </span>
          <span className="a-ptab-ex ml-1">{P.exampleBadge}</span>
        </span>
      ))}
    </div>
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
}: {
  project: Project;
  open: Campaign[];
  past: Campaign[];
  leaderboards: Leaderboard[];
  rankUnreadable: boolean;
}) {
  const P = useT().project;
  const router = useRouter();
  const slug = project.slug;
  const [status, setStatus] = useState<MissionStatusResponse | null>(null);
  const [xHandle, setXHandle] = useState<string | null>(null);
  const [inviter, setInviter] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [claimed, setClaimed] = useState<{amount: string; tx: string} | null>(null);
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

  const refs = open.flatMap(missionRefs);
  /* 미션이 없는 옛 캠페인(매체별 글 캠페인)은 시즌처럼 크게 세우지 않고 아래 한 판에 줄로 */
  const seasons = open.filter((c) => c.terms.some((x) => x.mission));
  const legacy = open.filter((c) => !c.terms.some((x) => x.mission));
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
  const shown: Viewer = editing ? {...viewer, status: {session: null}, xHandle: null, inviter: null, open: () => {}} : viewer;

  const states = new Map(refs.map((r) => [missionKey(r), missionState(r, shown.status, shown.xHandle)]));
  const next = current
    ? (refs.find((r) => r.campaign === current.campaign && r !== current && !isSettled(states.get(missionKey(r))!) && states.get(missionKey(r))!.kind !== "locked") ?? null)
    : null;

  /* 히어로 통계 — 열린 시즌 전체에서 */
  const token0 = seasons[0] ? resolveToken(seasons[0].token, seasons[0].tokenRate) : null;
  const totalReward = token0 ? seasons.reduce((s, c) => s + c.terms.reduce((a, t) => a + t.budget, 0), 0) : 0;
  const soonest = seasons.length ? Math.min(...seasons.map((c) => daysLeft(c))) : null;
  /* 참여자 — 체인 `Joined` 로그를 센 값(`Campaign.joined`). 못 셌으면(undefined) 통계에서 뺀다 */
  const joinedVals = seasons.map((c) => c.joined).filter((n): n is number => typeof n === "number");
  const participants = joinedVals.length ? joinedVals.reduce((a, b) => a + b, 0) : null;
  /* 시즌 보너스 카드 — 게시 유지 보너스(M4)가 실제로 걸린 시즌에만 (없는 "상위 N위 보너스" 는 안 쓴다) */
  const hasBonus = seasons.some((c) => c.terms.some((x) => x.mission?.template === "keep_post"));
  /* eyebrow 시즌 라벨 — 열린 첫 시즌의 캠페인 제목에서 프로젝트 이름을 뗀 나머지 ("… · 시즌 1" → "시즌 1") */
  const season = seasons[0] ? seasonName(seasons[0].title, project.name) : null;
  const account = <AccountCard viewer={shown} campaigns={[...open, ...past]} done={claimed} onClaimed={(amount, tx) => setClaimed({amount, tx})} />;

  const head = (
    <Hero
      project={project}
      season={season}
      missions={refs.length}
      participants={participants}
      deadline={soonest}
      reward={token0 ? amountText(totalReward, token0) : null}
    />
  );

  const rankCard = <RankCard leaderboards={leaderboards} unreadable={rankUnreadable} status={shown.status} />;
  const bonusCard = hasBonus ? <SeasonBonusCard /> : null;

  const layout = (headNode: React.ReactNode) => (
    <>
      {/* 프로젝트 전환 · 머리는 전체 폭 (🖥 v2 시안: switch → hero → cols) */}
      <ProjectSwitcher project={project} />
      {headNode}

      <div className={cx(editing && "pointer-events-none opacity-40 select-none")} aria-hidden={editing || undefined}>
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-[26px]">
          <div className="min-w-0">
            {/* 모바일은 내 계정 · 받기 판을 머리 바로 아래에 */}
            <div className="mt-4 lg:hidden">
              <LoginCard viewer={shown} />
              {account}
            </div>

            {open.length === 0 ? <p className="mt-6 text-[14px] text-muted">{P.openEmpty}</p> : null}
            {seasons.map((c) => (
              <SeasonSection key={c.id} c={c} refs={refs.filter((r) => r.campaign === c)} states={states} viewer={shown} showHeader={seasons.length > 1} />
            ))}
            {legacy.length > 0 ? <LegacyCampaigns list={legacy} /> : null}

            <PartnershipSection />

            {past.length > 0 ? (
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
            ) : null}

            <div data-rank className="mt-12 space-y-4 scroll-mt-20 lg:hidden">
              {rankCard}
              {bonusCard}
            </div>
          </div>

          <aside className="hidden lg:block lg:sticky lg:top-20 lg:space-y-4">
            <LoginCard viewer={shown} />
            {account}
            <div data-rank className="scroll-mt-20">
              {rankCard}
            </div>
            {bonusCard}
          </aside>
        </div>
      </div>

      {current && !editing ? <MissionModal key={openKey} mission={current} viewer={viewer} next={next} /> : null}
      {toast ? (
        <p role="status" className="rise fixed bottom-8 left-1/2 z-50 -translate-x-1/2 rounded-full bg-fg px-5 py-3 text-[14px] font-bold text-white shadow-lg">
          {P.edit.saved}
        </p>
      ) : null}
    </>
  );

  return (
    <>
      <ProjectHeader viewer={shown} />
      <main className="amber mx-auto max-w-[1180px] px-5 pb-8 sm:px-7">
        {editing ? <EditMode project={project} onExit={exitEdit} layout={layout} /> : layout(head)}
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
 * 시즌 하나 — 그 시즌의 미션 카드 전부(잠김·소진 포함, 흐리게).
 *
 * `showHeader` 는 시즌이 둘 이상일 때만 켠다. 시즌이 하나면(🖥 v2 시안) 마감·보상은 이미 히어로
 * 통계에 있어, 그리드 위에 제목·마감·예산 줄을 또 두지 않는다 — 시안에는 그 줄이 없다.
 */
function SeasonSection({c, refs, states, viewer, showHeader}: {c: Campaign; refs: MissionRef[]; states: Map<string, MissionState>; viewer: Viewer; showHeader: boolean}) {
  const t = useT();
  const P = t.project;
  const A = P.act;
  const token = resolveToken(c.token, c.tokenRate);
  const left = c.terms.reduce((sum, term) => sum + Math.max(0, term.budget - term.spent), 0);
  /* 상태를 아직 못 읽었으면(null) 로그인 안내를 띄우지 않는다 — 로그인한 사람에게 깜빡이지 않게 */
  const loggedOut = viewer.status !== null && !viewer.status.session;

  return (
    <section className={showHeader ? "mt-9" : "mt-6"}>
      {showHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[17px] font-extrabold tracking-[-0.02em] text-fg">{P.page.seasonOpen(seasonName(c.title, viewer.projectName))}</h2>
          <div className="flex gap-2">
            {/* 낡은 ISR 페이지가 날짜 경계에서 하이드레이션되면 하루 차이가 난다 — 경고만 끈다 */}
            <span suppressHydrationWarning className="tnum inline-flex h-7 items-center rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted">
              {P.deadline(daysLeft(c))}
            </span>
            <span className="tnum inline-flex h-7 items-center rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted">{P.budgetLeft(amountText(left, token))}</span>
          </div>
        </div>
      ) : null}

      {viewer.inviter || loggedOut ? (
        /* 초대 없이 로그인만 안내할 때는 모바일에서만 — 데스크톱은 오른쪽 열 맨 위가 같은 말을 한다 */
        <div className={cx("mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-[14px] bg-acc-weak px-5 py-4", !viewer.inviter && "justify-start lg:hidden")}>
          {viewer.inviter ? <p className="text-[13px] text-fg">{A.invitedBy(viewer.inviter)}</p> : null}
          {loggedOut ? <LoginButton viewer={viewer} label={`${A.login} →`} className="text-[13px] font-bold text-acc-deep disabled:text-dim" /> : null}
        </div>
      ) : null}

      <ul className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {refs.map((r) => (
          <MissionCard key={missionKey(r)} mission={r} state={states.get(missionKey(r))!} viewer={viewer} />
        ))}
      </ul>
    </section>
  );
}

/** 상태 태그 — Figma 시안: 보상 pill 옆, 배경 없는 테두리형 */
function MissionTag({state}: {state: MissionState}) {
  const C = useT().project.page.chip;
  if (state.kind === "done")
    return (
      <span className="a-tag a-tag-ok">
        <Check />
        {C.completed}
      </span>
    );
  if (state.kind === "progress" || state.kind === "invited")
    return (
      <span className="a-tag a-tag-prog">
        <span className="size-1.5 rounded-full bg-current" />
        {state.kind === "invited" ? C.invited(state.n) : C.progress(state.n, state.max)}
      </span>
    );
  if (state.kind === "wait") return <span suppressHydrationWarning className="a-tag a-tag-prog">{C.wait(daysUntil(state.at))}</span>;
  if (state.kind === "locked") return <span className="a-tag a-tag-mut">{C.locked}</span>;
  if (state.kind === "exhausted") return <span className="a-tag a-tag-mut">{C.soldOut}</span>;
  return <span className="a-tag a-tag-prog">{C.open}</span>;
}

function Check() {
  return (
    <svg viewBox="0 0 16 16" className="size-3" fill="none" aria-hidden>
      <path d="m3.5 8.5 3 3 6-6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * 미션 카드 — 아이콘 없이 제목 · 설명 · 하단 줄(보상 pill + 상태 태그 + 화살표) (🖥 대시보드 v2 §8).
 * 잠김·소진은 inset 배경 + 글자 흐림으로 가라앉힌다. 행동은 누르면 뜨는 모달에서 한다.
 */
function MissionCard({mission: ref, state, viewer}: {mission: MissionRef; state: MissionState; viewer: Viewer}) {
  const P = useT().project;
  const mission = ref.term.mission!;
  const keepReferral = mission.template === "referral" && ref.campaign.terms[mission.params.source as number]?.mission?.template === "keep_post";
  const {num, unit} = splitAmount(ref.term.unitPrice, ref);
  const name = keepReferral ? P.referralKeep.title : P.template[mission.template];
  /* 카드 본문은 "무엇을 하면 되는지" 한 줄 (🖥 v2 시안). 1인 한도는 상태 태그·모달이 말한다 */
  const desc = keepReferral ? P.referralKeep.desc : P.cardDesc[mission.template];
  const off = state.kind === "locked" || state.kind === "exhausted";

  return (
    <li>
      <button
        onClick={() => viewer.open(missionKey(ref))}
        className={cx("a-card a-quest flex h-full min-h-[150px] w-full flex-col px-[18px] pt-5 pb-4 text-left", off && "is-off")}
      >
        <p className={cx("text-[16px] font-extrabold tracking-[-0.01em]", off ? "text-dim" : "text-fg")}>{name}</p>
        <p className={cx("mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed", off ? "text-dim" : "text-muted")}>{desc}</p>
        <div className="mt-auto flex items-center gap-2 pt-4">
          <span className="a-pill">
            <span>
              +{num}
              {mission.template === "referral" ? ` ${P.page.perFriend}` : ""}
            </span>
            <span className="u font-sans text-[10px] font-bold opacity-80">{unit}</span>
          </span>
          <MissionTag state={state} />
          <span className="a-arr ml-auto">
            <Glyph name="chevron" className="size-[15px]" />
          </span>
        </div>
      </button>
    </li>
  );
}

/**
 * 파트너십 미션 (🖥 v2 시안 §파트너십). 제휴 프로젝트가 올린 미션이 뜰 자리.
 * 아직 들어온 파트너가 없어 "예시" 한 줄로 이 자리가 무엇인지 설명한다 (없는 걸 있는 척하지 않는다).
 */
function PartnershipSection() {
  const P = useT().project.page;
  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h2 className="text-[17px] font-extrabold tracking-[-0.02em] text-fg">{P.partnerTitle}</h2>
        <span className="text-[12.5px] text-dim">{P.partnerLead}</span>
      </div>
      <div className="a-card mt-4 flex items-center gap-4 px-5 py-5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-[12px] bg-[var(--color-inset)] text-dim">
          <BoatMark className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold tracking-wide text-acc-deep uppercase">
            {P.exampleA.toUpperCase()} · {P.exampleBadge}
          </p>
          <p className="mt-1 text-[15px] font-bold text-fg">{P.partnerExTitle}</p>
          <p className="mt-1 text-[12.5px] text-muted">{P.partnerExLead}</p>
        </div>
        <span className="a-arr">
          <Glyph name="chevron" className="size-[15px]" />
        </span>
      </div>
    </section>
  );
}

/** 미션이 없는 옛 캠페인 — 글을 올리고 받는 캠페인 상세(`/me/c/[id]`)로 보낸다 */
function LegacyCampaigns({list}: {list: Campaign[]}) {
  const P = useT().project;
  return (
    <section className="mt-12">
      <h2 className="text-[17px] font-extrabold tracking-[-0.02em] text-fg">{P.page.otherCampaigns}</h2>
      <ul className="a-card mt-4 divide-y divide-line px-5">
        {list.map((c) => {
          const token = resolveToken(c.token, c.tokenRate);
          const left = c.terms.reduce((sum, term) => sum + Math.max(0, term.budget - term.spent), 0);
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
