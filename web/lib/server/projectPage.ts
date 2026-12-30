import {rawToTokenUnits, readAllPaid, type PaidEvent} from "@/lib/chain/onchain";
import {fetchAllEarned, INDEXER_ENABLED} from "./indexer";
import {isRetiredTerm, RETIRED_CAMPAIGN_IDS} from "@/lib/chain";
import {PARTNER_PAGES, pageShowsTerm, partnerPage, partnerPageEnd, partnerPageOf, type PartnerPageSpec} from "@/lib/core/partnerPages";
import {isProjectBrand, type Project} from "@/lib/core/project";
import type {Campaign} from "@/lib/core/types";
import {loadChainCampaigns, toCampaigns} from "./campaignCache";
import {identitiesForDisplay} from "./identityIndex";
import {readProjects} from "./project";
import {campaignEnd} from "@/lib/core/seasonStats";
import {missionPhase} from "@/lib/core/mission";
import {memberNumbers, standingIn, weekStartBlock, type Standing} from "@/lib/core/ranking";

/**
 * `narupay.com/[slug]` 에 실을 것 (PROJECT-PAGES.md §6.1).
 *
 * 전부 체인에서 온다 — 프로젝트 레코드(EAS) · 캠페인(에스크로 + 광고주 메타) · 지급(`Paid`).
 * 로컬 저장소(`state.payouts`)를 쓰지 않는다.
 */

export interface RankRow {
  address: string;
  /** 체인 신원의 X 핸들. 없으면 주소를 줄여 보여준다 */
  handle: string | null;
  amount: number;
}

export interface Leaderboard {
  /** 체인의 토큰 주소. 순위는 이걸로 묶는다 — 심볼은 광고주가 적은 값이다 */
  tokenAddress: string;
  /** 표시용 심볼 */
  token: string;
  rows: RankRow[];
  /** 적립된 크리에이터 전체 수 (상위 20 밖 포함). 표는 상위 20만 그리고 나머지는 "+N명" 으로 센다 */
  total: number;
  /**
   * 이번 주(한국 시간 월요일 0시부터) 적립만 센 표. 블록 번호로 거른다 (`lib/core/ranking.ts`).
   * 주 경계를 모르고 만든 표(테스트 등)는 null — 화면은 누적만 보여 준다
   */
  week: {rows: RankRow[]; total: number; fromBlock: number} | null;
}

export interface ProjectPageData {
  project: Project;
  /** 지금 참여할 수 있는 캠페인. 미션 캠페인이 먼저, 최근 것이 먼저 */
  open: Campaign[];
  /** 마감됐거나 취소된 것 */
  past: Campaign[];
  /** 토큰별 순위. 토큰이 다른 지급을 더하지 않는다 */
  leaderboards: Leaderboard[];
  /** 순위를 못 읽었다 — 빈 순위표와 구분한다 */
  rankUnreadable: boolean;
  /** 허브(`/naru`)에만 — 지금 미션이 열린 파트너 프로젝트. 다른 페이지는 빈 배열 */
  partners: PartnerMissions[];
}

/** 파트너 대시보드로 가는 카드 한 장 (MISSIONS.md §개편 · 파트너) */
export interface PartnerMissions {
  slug: string;
  name: string;
  about: string;
  logo: string | null;
  xHandle: string;
  /** 열린 미션 수 */
  missions: number;
  /** 가장 늦게 끝나는 캠페인의 마감(ms) */
  endsAt: number;
}

/**
 * 파트너 미션을 모아 보여 주는 페이지. NARU 미션과 파트너 미션을 한 곳에서 고르게 한다.
 * 파트너 미션의 판정 · 순위는 각자 대시보드(`/<slug>`)에 있다 — 토큰이 달라 순위를 합치지 않는다
 */
export const HUB_SLUG = "naru";

const isMission = (c: Campaign) => c.terms.some((t) => t.mission);
const isRetired = (c: Campaign) => c.onchainId !== undefined && RETIRED_CAMPAIGN_IDS.has(c.onchainId);

const TOP = 20;

export type ProjectPageResult = {status: "ok"; data: ProjectPageData} | {status: "not_found"} | {status: "unreadable"};

export async function loadProjectPage(slug: string): Promise<ProjectPageResult> {
  const read = await readProjects({allowStale: true});
  if (read.status !== "ok") return {status: "unreadable"};
  const scope = scopeFor(slug, read.projects);
  if (!scope) return {status: "not_found"};
  const {project} = scope;

  /* 순위는 체인 그대로 센다(`rankCampaigns`). 미션 목록은 다른 페이지로 나간 항목을 가린 모양으로 */
  const ranked = await scope.rankCampaigns();
  const mine = ranked.map(scope.show).filter((c): c is Campaign => c !== null);
  const byNewest = (a: Campaign, b: Campaign) => (b.onchainId ?? 0) - (a.onchainId ?? 0);
  /* 내린 캠페인(v2 로 옮긴 시즌)은 "지금 할 수 있는 미션" 에서 뺀다. 순위표에는 받은 만큼 그대로 남는다 */
  const retired = isRetired;
  const now = Date.now() / 1000;
  const open = mine
    .filter((c) => c.status === "active" && !retired(c))
    .sort((a, b) => Number(isMission(b)) - Number(isMission(a)) || byNewest(a, b))
    .map((c) => hideScheduled(c, now));
  /* 한 번도 지급하지 않고 내린 캠페인은 지난 목록에도 안 세운다 — 다시 예치한 Vorda 1차(#1000027)가 같은 이름으로 두 번 보였다 */
  const neverPaid = (c: Campaign) => retired(c) && c.released === 0 && c.terms.every((t) => t.spent === 0);
  const past = mine.filter((c) => (c.status !== "active" || retired(c)) && !neverPaid(c)).sort(byNewest).map((c) => hideScheduled(c, now));

  let leaderboards: Leaderboard[] = [];
  let rankUnreadable = false;
  /*
   * 색인 서버가 있으면 그냥 기다린다 — 커서를 들고 있어서 밀리초에 답한다.
   *
   * 색인 서버가 없으면(로컬 개발) RPC 로 전 구간을 훑는데, 그건 580덩이라 쿼터에
   * 걸려 끝나지 않는다. 기다리면 미션 목록까지 못 그렸다 (2026-10-06 실배포).
   * 그래서 그 경로만 8초로 끊고 "순위를 못 읽음" 으로 그린다.
   *
   * ⚠️ 실패를 삼키지 않는다. 전에는 `ranked.catch(() => {})` 로 버려서 **왜 못 읽는지
   * 로그가 한 줄도 남지 않았다** — 순위표가 몇 주 동안 깨진 채였는데 아무도 몰랐다.
   */
  try {
    if (INDEXER_ENABLED) {
      leaderboards = await rank(ranked, scope.countsPaid);
    } else {
      const ranking = rank(ranked, scope.countsPaid);
      const result = await Promise.race([
        ranking,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 8_000)),
      ]);
      if (result) leaderboards = result;
      else {
        rankUnreadable = true;
        ranking.catch((err) => console.error("[projectPage] 순위 읽기 실패(RPC)", err));
      }
    }
  } catch (err) {
    console.error("[projectPage] 순위 읽기 실패", err);
    rankUnreadable = true;
  }

  const partners = slug === HUB_SLUG ? await partnerMissions(read.projects, project.owner) : [];
  return {status: "ok", data: {project, open, past, leaderboards, rankUnreadable, partners}};
}

/** 미션이 열린 다른 프로젝트. 못 읽으면 빈 배열 — 허브 페이지 자체를 깨뜨리지 않는다 */
async function partnerMissions(projects: Map<string, Project>, hubOwner: string): Promise<PartnerMissions[]> {
  try {
    const all = toCampaigns(await loadChainCampaigns()).filter((c) => !c.foreignAttestor && !c.metaMissing && c.status === "active" && !isRetired(c) && isMission(c));
    const out: PartnerMissions[] = [];
    for (const p of projects.values()) {
      if (p.slug === HUB_SLUG || p.owner.toLowerCase() === hubOwner.toLowerCase()) continue;
      const open = all.filter((c) => isProjectBrand(p, c.brandAddress));
      if (open.length === 0) continue;
      const missions = open.reduce((n, c) => n + c.terms.filter((t) => t.mission && missionPhase(t.mission, Date.now() / 1000) === "open").length, 0);
      /* 미션이 전부 공개 전이면 아직 세우지 않는다 */
      if (missions === 0) continue;
      out.push({
        slug: p.slug,
        name: p.name,
        about: p.about,
        logo: p.logo ?? null,
        xHandle: p.xHandle,
        missions,
        endsAt: Math.max(...open.map(campaignEnd)),
      });
    }
    /* 체인은 NARU 캠페인이지만 파트너 페이지로 나눠 세운 것 (`lib/core/partnerPages.ts`) */
    const now = Date.now() / 1000;
    for (const spec of PARTNER_PAGES) {
      if (out.some((o) => o.slug === spec.slug)) continue;
      const open = all.filter((c) => c.onchainId !== undefined && spec.campaigns.some((x) => x.id === c.onchainId));
      const missions = open.reduce(
        (n, c) => n + c.terms.filter((t, i) => t.mission && pageShowsTerm(spec, c.onchainId!, i) && !isRetiredTerm(c.onchainId!, i) && missionPhase(t.mission, now) === "open").length,
        0,
      );
      if (missions === 0) continue;
      out.push({slug: spec.slug, name: spec.name, about: spec.about.ko, logo: spec.logo, xHandle: spec.xHandle, missions, endsAt: Math.max(...open.map((c) => partnerPageEnd(spec, c)))});
    }
    return out.sort((a, b) => b.missions - a.missions || a.name.localeCompare(b.name));
  } catch (err) {
    console.error("[projectPage] 파트너 미션 읽기 실패", err);
    return [];
  }
}

/**
 * 공개 전 미션의 내용(주제 · 규칙 · 문항)을 페이지 데이터에서 뺀다. 템플릿과 기간만 남겨 항목 번호는 그대로 둔다 —
 * 화면은 기간으로 그 미션을 거른다(`missionRefs`). 정적 페이지가 공개 시각 뒤에 다시 만들어지면 내용이 실린다.
 * ⚠️ 체인 메타(EAS)는 원래 공개다. 여기서 빼는 것은 화면에 미리 드러내지 않으려는 것이지 비밀 보장이 아니다
 */
function hideScheduled(c: Campaign, nowSec: number): Campaign {
  if (!c.terms.some((t) => t.mission && missionPhase(t.mission, nowSec) === "scheduled")) return c;
  return {
    ...c,
    terms: c.terms.map((t) => {
      if (!t.mission || missionPhase(t.mission, nowSec) !== "scheduled") return t;
      const {opensAt, closesAt} = t.mission.params;
      return {...t, mission: {template: t.mission.template, params: {opensAt, ...(closesAt !== undefined ? {closesAt} : {})}, rules: []}};
    }),
  };
}

/* 캠페인은 "소유 지갑이 연 것" 이다 (§2.3). 우리가 판정할 수 없는 캠페인은 권하지 않는다 */
async function projectCampaigns(project: Project): Promise<Campaign[]> {
  return toCampaigns(await loadChainCampaigns()).filter(
    (c) => isProjectBrand(project, c.brandAddress) && !c.foreignAttestor && !c.metaMissing,
  );
}

/**
 * 페이지 하나가 무엇을 세우나 — 체인 레코드의 프로젝트이거나, 체인은 NARU 캠페인인데 화면만 나눈 파트너 페이지
 * (`lib/core/partnerPages.ts`). 같은 slug 의 레코드가 있으면 레코드가 이긴다.
 */
interface PageScope {
  project: Project;
  /** 순위표가 세는 캠페인 — 체인 그대로 */
  rankCampaigns: () => Promise<Campaign[]>;
  /** 순위표가 세는 지급. 레코드 프로젝트는 전부(`/naru` 순위를 흔들지 않는다), 파트너 페이지는 그 항목만 */
  countsPaid: (p: {campaignId: number; termId: number}) => boolean;
  /** 미션 목록에 세울 모양 — 다른 페이지에 서는 항목은 가린다. 통째로 다른 페이지 것이면 null */
  show: (c: Campaign) => Campaign | null;
}

const NO_OWNER = "0x0000000000000000000000000000000000000000";
/** NARU 의 광고주 주소들 — 소유 지갑(프로젝트 지갑) + 예전 광고주(`projectBrands`) */
const NARU_BRAND = {slug: HUB_SLUG, owner: "0x27369b9f11645107a656681b0e2af0031541cd7d"};
const SITE = "https://narupay.com";

function scopeFor(slug: string, projects: Map<string, Project>): PageScope | null {
  /* 파트너 slug 는 예약어라(`RESERVED_SLUGS`) API 로는 레코드가 안 생긴다. 운영 도구로 생겨도 이 정의가 먼저다 */
  const spec = partnerPage(slug);
  if (spec) return partnerScope(spec);
  const record = projects.get(slug);
  if (record) {
    return {
      project: record,
      rankCampaigns: () => projectCampaigns(record),
      countsPaid: () => true,
      show: (c) => (c.onchainId === undefined ? c : maskTerms(c, (termId) => !partnerPageOf(c.onchainId!, termId))),
    };
  }
  return null;
}

function partnerScope(spec: PartnerPageSpec): PageScope {
  const ids = new Set(spec.campaigns.map((c) => c.id));
  const project: Project = {
    v: 1,
    slug: spec.slug,
    name: spec.name,
    about: spec.about.ko,
    logo: `${SITE}${spec.logo}`,
    links: {...(spec.site ? {site: spec.site} : {}), ...(spec.telegram ? {telegram: spec.telegram} : {})},
    xHandle: spec.xHandle,
    /* 체인 레코드가 없다 — 화면은 핸들 주소로 잇는다. 소유 지갑도 없어서 편집 모드가 안 열린다 */
    xAuthorId: "",
    owner: NO_OWNER,
    uid: "",
    updatedAt: 0,
  };
  return {
    project,
    rankCampaigns: async () =>
      toCampaigns(await loadChainCampaigns()).filter(
        /* NARU 가 예치한 것만 — 번호를 잘못 적어도 남의 캠페인이 NARU 이름의 파트너 페이지에 서지 않게 */
        (c) => c.onchainId !== undefined && ids.has(c.onchainId) && isProjectBrand(NARU_BRAND, c.brandAddress) && !c.foreignAttestor && !c.metaMissing,
      ),
    countsPaid: (p) => pageShowsTerm(spec, p.campaignId, p.termId),
    show: (c) => {
      if (c.onchainId === undefined) return null;
      const shown = maskTerms(c, (termId) => pageShowsTerm(spec, c.onchainId!, termId));
      if (!shown) return null;
      /* 이 페이지 항목이 캠페인보다 먼저 닫히면 그 시각을 마감으로 보인다. 지났으면 지난 캠페인이다 */
      const end = partnerPageEnd(spec, c);
      if (end === campaignEnd(c)) return shown;
      return {...shown, deadlineAt: end, status: Date.now() > end ? "closed" : shown.status};
    },
  };
}

/**
 * 이 페이지에 안 서는 항목을 가린다. 항목 번호는 체인의 것이라 지우지 않고 미션을 비운다 — 목록 · 개수에서 빠지고,
 * 예산은 쓴 만큼으로 맞춰 "남은 NPT" 에서도 빠진다. 서는 항목이 하나도 없으면 null
 */
function maskTerms(c: Campaign, keep: (termId: number) => boolean): Campaign | null {
  if (c.terms.every((_, i) => keep(i))) return c;
  if (!c.terms.some((t, i) => keep(i) && t.mission)) return c.terms.some((t) => t.mission) ? null : c;
  return {...c, terms: c.terms.map((t, i) => (keep(i) ? t : {...t, mission: undefined, budget: t.spent}))};
}

export interface MyRank extends Standing {
  tokenAddress: string;
  token: string;
  /** 이번 주 표에서의 자리. 주 표가 없으면 null */
  week: Standing | null;
  /** 참여 번호 — 이 토큰으로 처음 적립된 순서. 아직 적립 전이면 null (있는 척하지 않는다) */
  member: number | null;
}

/**
 * 이 사람의 순위 — 순위표 밖에 있어도 자기 자리를 보게 한다 (MISSIONS.md M5 · 초대 화면).
 * 공개 페이지는 정적이라 상위 20명만 싣고, 내 자리는 로그인한 요청(`/api/mission/status`)이 따로 묻는다.
 *
 * 색인 서버가 없으면 null — RPC 전 구간 읽기를 요청마다 할 수 없다 (쿼터).
 */
export async function myRanks(slug: string, address: string): Promise<MyRank[] | null> {
  if (!INDEXER_ENABLED) return null;
  const full = await fullBoards(slug);
  if (!full) return null;
  const me = address.toLowerCase();
  return full.boards.map((b) => ({
    tokenAddress: b.tokenAddress,
    token: b.token,
    ...standingIn(b.rows, me),
    week: b.week ? standingIn(b.week.rows, me) : null,
    member: full.members.get(b.tokenAddress)?.get(me) ?? null,
  }));
}

/**
 * 프로젝트의 전체 순위 — 잠깐 들고 있는다. 진행 조회는 행동마다(`fresh=1`) 불리는데 그때마다 지급 전체와
 * 캠페인 목록을 다시 읽을 이유가 없다 (리뷰 L7). 슬러그는 아무 문자열이나 올 수 있어 개수를 묶는다.
 */
interface FullBoards {
  boards: Leaderboard[];
  /** 토큰 주소 → (주소 → 참여 번호) */
  members: Map<string, Map<string, number>>;
}
const boardMemo = new Map<string, {at: number; full: FullBoards}>();
const BOARD_TTL = 30_000;
async function fullBoards(slug: string): Promise<FullBoards | null> {
  const hit = boardMemo.get(slug);
  if (hit && Date.now() - hit.at < BOARD_TTL) return hit.full;
  const read = await readProjects({allowStale: true});
  const scope = read.status === "ok" ? scopeFor(slug, read.projects) : null;
  /* 못 읽은 것은 들고 있지 않는다 — 한 번 실패가 30초 동안 "순위 없음" 으로 굳는다 (실배포에서 봤다) */
  if (!scope) return null;
  const campaigns = await scope.rankCampaigns();
  const paid = (await fetchAllEarned()).filter(scope.countsPaid);
  const full = {
    boards: buildLeaderboards(campaigns, paid, new Map(), Infinity, weekStartBlock(Date.now())),
    members: buildMemberNumbers(campaigns, paid),
  };
  if (boardMemo.size > 50) boardMemo.clear();
  boardMemo.set(slug, {at: Date.now(), full});
  return full;
}

/**
 * 토큰별 참여 번호 — 순위표와 **같은 캠페인 · 같은 토큰 묶음**에서 첫 적립 순서.
 * 순위표가 내린 캠페인의 적립도 세므로 여기서도 센다 (먼저 온 사람이 번호를 잃지 않는다).
 */
export function buildMemberNumbers(
  campaigns: Campaign[],
  paid: Pick<PaidEvent, "campaignId" | "influencer" | "blockNumber" | "logIndex">[],
): Map<string, Map<string, number>> {
  const byId = new Map(campaigns.map((c) => [c.onchainId, c]));
  const perToken = new Map<string, typeof paid>();
  for (const p of paid) {
    const token = byId.get(p.campaignId)?.chainToken?.toLowerCase();
    if (!token) continue;
    perToken.set(token, [...(perToken.get(token) ?? []), p]);
  }
  return new Map([...perToken.entries()].map(([token, events]) => [token, memberNumbers(events)]));
}

async function rank(campaigns: Campaign[], counts: PageScope["countsPaid"]): Promise<Leaderboard[]> {
  /*
   * 색인 서버가 설정돼 있으면 거기서 읽는다. **실패하면 RPC 로 되돌아가지 않는다** —
   * 되돌아가면 쿼터에 걸려 어차피 안 되고, 그 사이 페이지가 붙잡힌다. 던져서
   * "순위를 못 읽음" 으로 그리는 쪽이 맞다 (`INDEXER_URL` 을 비우면 RPC 로 간다).
   */
  const paid = (INDEXER_ENABLED ? await fetchAllEarned() : await readAllPaid()).filter(counts);
  const handles = new Map<string, string>();
  for (const id of await identitiesForDisplay()) {
    if (id.platform.toLowerCase() === "x") handles.set(id.address.toLowerCase(), id.handle);
  }
  return buildLeaderboards(campaigns, paid, handles, TOP, weekStartBlock(Date.now()));
}

/**
 * 지급 → 토큰별 순위. 체인 읽기와 떼어 둔다 (`test/project.mts`).
 *
 * 토큰 **주소**로 묶는다. 심볼로 묶으면 광고주가 아무 토큰에 "USDC" 를 적어 진짜 USDC 와
 * 합치거나 1,000,000 USDC 로 보이게 할 수 있다 (코드 리뷰 M5).
 */
export function buildLeaderboards(
  campaigns: Campaign[],
  paid: (Pick<PaidEvent, "campaignId" | "influencer" | "amountRaw"> & {blockNumber?: bigint})[],
  handles: Map<string, string>,
  top = TOP,
  /** 이번 주 첫 블록. 주면 주간 표도 만든다. 블록 번호가 없는 지급은 주간 표에 넣지 않는다 */
  weekFrom: number | null = null,
): Leaderboard[] {
  const byId = new Map(campaigns.map((c) => [c.onchainId, c]));
  const totals = new Map<string, {symbol: string; all: Map<string, number>; week: Map<string, number>}>();
  for (const p of paid) {
    const c = byId.get(p.campaignId);
    if (!c || !c.chainToken) continue;
    const key = c.chainToken.toLowerCase();
    const bucket = totals.get(key) ?? {symbol: c.token, all: new Map<string, number>(), week: new Map<string, number>()};
    const who = p.influencer.toLowerCase();
    const units = rawToTokenUnits(p.amountRaw, c.tokenDecimals ?? 18);
    bucket.all.set(who, (bucket.all.get(who) ?? 0) + units);
    if (weekFrom !== null && p.blockNumber !== undefined && p.blockNumber >= BigInt(weekFrom)) {
      bucket.week.set(who, (bucket.week.get(who) ?? 0) + units);
    }
    totals.set(key, bucket);
  }
  const table = (perAddress: Map<string, number>) =>
    [...perAddress.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, top)
      .map(([address, amount]) => ({address, handle: handles.get(address) ?? null, amount}));
  return [...totals.entries()].map(([tokenAddress, {symbol, all, week}]) => ({
    tokenAddress,
    token: symbol,
    rows: table(all),
    total: all.size,
    week: weekFrom === null ? null : {rows: table(week), total: week.size, fromBlock: weekFrom},
  }));
}
