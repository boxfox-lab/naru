import Head from "next/head";
import {useRouter} from "next/router";
import {useEffect, useRef, useState} from "react";
import Link from "next/link";
import type {GetStaticPaths, GetStaticProps} from "next";
import Header from "@/components/Header";
import {Footer} from "@/components/landing/Page";
import {cx} from "@/components/ui";
import {Glyph, MissionIcon} from "@/components/project/MissionIcon";
import {MissionModal, splitAmount, type Viewer} from "@/components/project/MissionModal";
import {daysUntil, isSettled, missionKey, missionRefs, missionState, seasonName, type MissionRef, type MissionState} from "@/components/project/missionState";
import {AccountCard, ClaimCard, LoginButton, LoginCard, RankCard} from "@/components/project/ProjectSide";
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
        <p className="py-24 text-center text-muted">{t.project.unreadable}</p>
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
      <Header />
      <main className="mx-auto max-w-[1160px] px-4 pt-8 sm:px-6 lg:pt-12">
        <ProjectBody project={project} open={open} past={past} leaderboards={leaderboards} rankUnreadable={rankUnreadable} />
        <div className="h-20" />
      </main>
      <Footer width="narrow" links={[{href: "/", label: "NARU"}]} />
    </>
  );
}

/**
 * 프로젝트 머리 — 로고 · 이름 · 소개 · 회색 한 줄(`@핸들 · 홈페이지 ↗ · 텔레그램 ↗`) (SCREENS-PROJECT.md §2.7).
 * 링크 버튼을 두지 않는다 — 이 페이지에서 할 일(미션)보다 커 보였다. 없는 링크는 줄에서 빠진다.
 */
function ProjectHead({project}: {project: Project}) {
  const P = useT().project;
  const site = safeHttpUrl(project.links.site);
  const telegram = safeHttpUrl(project.links.telegram);
  /*
   * 로고를 안 올렸으면 이름 첫 글자를 그린다. 핸들로 외부 아바타를 끌어오지 않는다 —
   * 핸들은 바뀌고 남이 가져가므로 그 사람 얼굴이 뜰 수 있고, 방문자 IP 가 제3자에게 간다.
   */
  const logo = safeHttpUrl(project.logo);
  /* 핸들이 아니라 불변 식별자로 연결한다 — 같은 이유 (코드 리뷰 H4) */
  const xUrl = `https://x.com/i/user/${project.xAuthorId}`;
  const meta: {href: string; label: string; arrow: boolean}[] = [{href: xUrl, label: `@${project.xHandle}`, arrow: false}];
  if (site) meta.push({href: site, label: new URL(site).host.replace(/^www\./, ""), arrow: true});
  if (telegram) meta.push({href: telegram, label: P.telegram, arrow: true});
  return (
    <div className="flex items-start gap-5">
      {logo ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={logo} alt="" className="size-[72px] shrink-0 rounded-[22px] object-cover" />
      ) : (
        <div className="flex size-[72px] shrink-0 items-center justify-center rounded-[22px] bg-[#fdeedd] text-[26px] font-bold text-lantern">
          {project.name.slice(0, 1).toUpperCase()}
        </div>
      )}
      <div className="min-w-0 pt-0.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[26px] leading-tight font-bold text-fg">{project.name}</h1>
          <span className="inline-flex h-6 items-center rounded-full bg-[#fdeedd] px-2.5 text-[11px] font-bold text-lantern">{P.officialX}</span>
        </div>
        {project.about ? <p className="mt-1.5 text-[14px] text-muted">{project.about}</p> : null}
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
          {meta.map((m, i) => (
            <span key={m.href} className="inline-flex items-center gap-1.5">
              {i > 0 ? <span className="text-dim">·</span> : null}
              <a href={m.href} target="_blank" rel="noreferrer" className="hover:text-tide">
                {m.label}
                {m.arrow ? " ↗" : ""}
              </a>
            </span>
          ))}
        </p>
      </div>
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
  const settled = refs.filter((r) => isSettled(states.get(missionKey(r))!));
  const next = current
    ? (refs.find((r) => r.campaign === current.campaign && r !== current && !isSettled(states.get(missionKey(r))!) && states.get(missionKey(r))!.kind !== "locked") ?? null)
    : null;
  /* 받을 잔고는 끝난 시즌 몫일 수 있다 — 토큰 이름을 지난 시즌에서도 찾는다 */
  const claim = <ClaimCard viewer={shown} campaigns={[...open, ...past]} done={claimed} onClaimed={(amount, tx) => setClaimed({amount, tx})} />;

  const layout = (head: React.ReactNode) => (
    <>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
        <div className="min-w-0">
          {head}
          <div className={cx(editing && "pointer-events-none opacity-40 select-none")} aria-hidden={editing || undefined}>
          {/* 모바일은 받기 판을 머리 바로 아래에 (DESIGN-SYSTEM.md 대시보드 v2 의 3) */}
          <div className="mt-6 lg:hidden">{claim}</div>

          {open.length === 0 ? <p className="mt-10 text-[14px] text-muted">{P.openEmpty}</p> : null}
          {seasons.map((c) => (
            <SeasonSection key={c.id} c={c} refs={refs.filter((r) => r.campaign === c && !isSettled(states.get(missionKey(r))!))} states={states} viewer={shown} />
          ))}
          {legacy.length > 0 ? <LegacyCampaigns list={legacy} /> : null}

          {settled.length > 0 ? (
            <section className="mt-12">
              <h2 className="text-[17px] font-bold text-fg">{shown.status?.session ? P.page.closedTitle : P.page.closedTitleOut}</h2>
              <ul className="mt-4 rounded-[22px] bg-surface-2 px-5 py-2">
                {settled.map((r) => (
                  <SettledRow key={missionKey(r)} mission={r} state={states.get(missionKey(r))!} viewer={shown} />
                ))}
              </ul>
            </section>
          ) : null}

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

          <div className="mt-12 lg:hidden">
            <RankCard leaderboards={leaderboards} unreadable={rankUnreadable} status={shown.status} />
          </div>
          </div>
        </div>

        <aside className={cx("hidden space-y-5 lg:block", editing && "pointer-events-none opacity-40 select-none")} aria-hidden={editing || undefined}>
          <LoginCard viewer={shown} />
          <AccountCard viewer={shown} />
          {claim}
          <RankCard leaderboards={leaderboards} unreadable={rankUnreadable} status={shown.status} />
        </aside>
      </div>

      {current && !editing ? <MissionModal key={openKey} mission={current} viewer={viewer} next={next} /> : null}
      {toast ? (
        <p role="status" className="rise fixed bottom-8 left-1/2 z-50 -translate-x-1/2 rounded-full bg-fg px-5 py-3 text-[14px] font-bold text-white shadow-lg">
          {P.edit.saved}
        </p>
      ) : null}
    </>
  );

  return editing ? <EditMode project={project} onExit={exitEdit} layout={layout} /> : layout(<ProjectHead project={project} />);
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

/** 시즌 하나 — 지금 할 수 있는 미션 카드 */
function SeasonSection({c, refs, states, viewer}: {c: Campaign; refs: MissionRef[]; states: Map<string, MissionState>; viewer: Viewer}) {
  const t = useT();
  const P = t.project;
  const A = P.act;
  const token = resolveToken(c.token, c.tokenRate);
  const left = c.terms.reduce((sum, term) => sum + Math.max(0, term.budget - term.spent), 0);
  /* 상태를 아직 못 읽었으면(null) 로그인 안내를 띄우지 않는다 — 로그인한 사람에게 깜빡이지 않게 */
  const loggedOut = viewer.status !== null && !viewer.status.session;

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[19px] font-bold text-fg">{P.page.seasonOpen(seasonName(c.title, viewer.projectName))}</h2>
        <div className="flex gap-2">
          {/* 낡은 ISR 페이지가 날짜 경계에서 하이드레이션되면 하루 차이가 난다 — 경고만 끈다 */}
          <span suppressHydrationWarning className="tnum inline-flex h-7 items-center rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted">
            {P.deadline(daysLeft(c))}
          </span>
          <span className="tnum inline-flex h-7 items-center rounded-full bg-surface-2 px-3 text-[12px] font-bold text-muted">{P.budgetLeft(amountText(left, token))}</span>
        </div>
      </div>

      {viewer.inviter || loggedOut ? (
        /* 초대 없이 로그인만 안내할 때는 모바일에서만 — 데스크톱은 오른쪽 열 맨 위가 같은 말을 한다 */
        <div className={cx("mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-[18px] bg-tide/10 px-5 py-4", !viewer.inviter && "justify-start lg:hidden")}>
          {viewer.inviter ? <p className="text-[13px] text-fg">{A.invitedBy(viewer.inviter)}</p> : null}
          {loggedOut ? (
            <LoginButton viewer={viewer} label={`${A.login} →`} className="text-[13px] font-bold text-tide disabled:text-dim" />
          ) : null}
        </div>
      ) : null}

      <ul className="mt-4 grid gap-3 sm:grid-cols-2 sm:gap-4">
        {refs.map((r) => (
          <MissionCard key={missionKey(r)} mission={r} state={states.get(missionKey(r))!} viewer={viewer} />
        ))}
      </ul>
    </section>
  );
}

function CardChip({state}: {state: MissionState}) {
  const C = useT().project.page.chip;
  const base = "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-bold";
  if (state.kind === "locked") return <span className={cx(base, "bg-surface-2 text-muted")}>{C.locked}</span>;
  if (state.kind === "progress" || state.kind === "invited")
    return (
      <span className={cx(base, "bg-[#fdeedd] text-lantern")}>
        <span className="size-1.5 rounded-full bg-current" />
        {state.kind === "invited" ? C.invited(state.n) : C.progress(state.n, state.max)}
      </span>
    );
  return null;
}

/**
 * 카드에는 상태 칩만 둔다. 행동은 누르면 뜨는 모달에서 한다 (DESIGN-SYSTEM.md 대시보드 v2).
 * 휴대폰에서는 한 줄(아이콘 · 이름 · 보상 · ›)로 접는다 — 큰 카드가 한 줄에 하나면 미션 두세 개에 화면이 찬다.
 */
function MissionCard({mission: ref, state, viewer}: {mission: MissionRef; state: MissionState; viewer: Viewer}) {
  const P = useT().project;
  const mission = ref.term.mission!;
  const keepReferral = mission.template === "referral" && ref.campaign.terms[mission.params.source as number]?.mission?.template === "keep_post";
  const perPerson = mission.template === "referral" && ref.group.some((i) => ref.campaign.terms[i].perPerson === 0) ? 0 : ref.term.perPerson;
  const {num, unit} = splitAmount(ref.term.unitPrice, ref);
  const name = keepReferral ? P.referralKeep.title : P.template[mission.template];
  const amount = (
    <span className="flex items-baseline gap-1.5">
      <span className="tnum text-[15px] font-bold text-fg sm:text-[16px]">
        +{num}
        {mission.template === "referral" ? ` ${P.page.perFriend}` : ""}
      </span>
      <span className="text-[12px] text-dim">{unit}</span>
    </span>
  );
  return (
    <li>
      <button onClick={() => viewer.open(missionKey(ref))} className="plate group flex h-full w-full items-center gap-3.5 p-4 text-left transition-shadow hover:shadow-[0_12px_32px_-12px_rgba(13,40,24,0.2)] sm:flex-col sm:items-stretch sm:gap-0 sm:p-5">
        <div className="flex shrink-0 items-start justify-between gap-3">
          <MissionIcon template={mission.template} />
          <span className="hidden sm:inline-flex">
            <CardChip state={state} />
          </span>
        </div>
        <div className="min-w-0 flex-1 sm:flex-none">
          <p className="truncate text-[15px] font-bold text-fg sm:mt-4 sm:text-[16px]">{name}</p>
          <p className="mt-1 hidden text-[13px] text-dim sm:block">{P.perPerson(perPerson)}</p>
          <div className="mt-0.5 sm:hidden">{amount}</div>
        </div>
        <span className="sm:hidden">
          <CardChip state={state} />
        </span>
        <p className="flex items-center justify-between gap-3 sm:mt-4">
          <span className="hidden sm:flex">{amount}</span>
          <Glyph name="chevron" className="text-fg transition-transform group-hover:translate-x-0.5" />
        </p>
      </button>
    </li>
  );
}

/** 미션이 없는 옛 캠페인 — 글을 올리고 받는 캠페인 상세(`/me/c/[id]`)로 보낸다 */
function LegacyCampaigns({list}: {list: Campaign[]}) {
  const P = useT().project;
  return (
    <section className="mt-12">
      <h2 className="text-[17px] font-bold text-fg">{P.page.otherCampaigns}</h2>
      <ul className="mt-4 divide-y divide-line-soft rounded-[22px] bg-surface px-5">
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

function SettledRow({mission: ref, state, viewer}: {mission: MissionRef; state: MissionState; viewer: Viewer}) {
  const P = useT().project;
  const C = P.page.chip;
  const mission = ref.term.mission!;
  const {num} = splitAmount(ref.term.unitPrice, ref);
  const off = state.kind === "exhausted";
  return (
    <li>
      <button onClick={() => viewer.open(missionKey(ref))} className="flex w-full items-center gap-3.5 py-3 text-left">
        <span className={cx(off && "opacity-50")}>
          <MissionIcon template={mission.template} />
        </span>
        <span className={cx("min-w-0 flex-1 truncate text-[14px] font-bold", off ? "text-dim" : "text-fg")}>{P.template[mission.template]}</span>
        {state.kind === "done" ? (
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-tide/10 px-3 text-[12px] font-bold text-tide">
            <span className="size-1.5 rounded-full bg-current" />
            {C.accrued}
          </span>
        ) : state.kind === "wait" ? (
          <span suppressHydrationWarning className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[#e6eefe] px-3 text-[12px] font-bold text-[#2f5fd0]">
            <span className="size-1.5 rounded-full bg-current" />
            {C.wait(daysUntil(state.at))}
          </span>
        ) : (
          <span className="text-[12px] text-dim">{C.exhausted}</span>
        )}
        <span className={cx("tnum shrink-0 text-right text-[14px] sm:w-24", off ? "text-dim" : "text-fg")}>+{num}</span>
      </button>
    </li>
  );
}
