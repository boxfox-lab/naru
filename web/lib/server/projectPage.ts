import {rawToTokenUnits, readAllPaid, type PaidEvent} from "@/lib/chain/onchain";
import {fetchAllEarned, INDEXER_ENABLED} from "./indexer";
import {RETIRED_CAMPAIGN_IDS} from "@/lib/chain";
import type {Project} from "@/lib/core/project";
import type {Campaign} from "@/lib/core/types";
import {loadChainCampaigns, toCampaigns} from "./campaignCache";
import {identitiesForDisplay} from "./identityIndex";
import {readProjects} from "./project";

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
}

const TOP = 20;

export type ProjectPageResult = {status: "ok"; data: ProjectPageData} | {status: "not_found"} | {status: "unreadable"};

export async function loadProjectPage(slug: string): Promise<ProjectPageResult> {
  const read = await readProjects({allowStale: true});
  if (read.status !== "ok") return {status: "unreadable"};
  const project = read.projects.get(slug);
  if (!project) return {status: "not_found"};

  const mine = await projectCampaigns(project);
  const isMission = (c: Campaign) => c.terms.some((t) => t.mission);
  const byNewest = (a: Campaign, b: Campaign) => (b.onchainId ?? 0) - (a.onchainId ?? 0);
  /* 내린 캠페인(v2 로 옮긴 시즌)은 "지금 할 수 있는 미션" 에서 뺀다. 순위표에는 받은 만큼 그대로 남는다 */
  const retired = (c: Campaign) => c.onchainId !== undefined && RETIRED_CAMPAIGN_IDS.has(c.onchainId);
  const open = mine
    .filter((c) => c.status === "active" && !retired(c))
    .sort((a, b) => Number(isMission(b)) - Number(isMission(a)) || byNewest(a, b));
  const past = mine.filter((c) => c.status !== "active" || retired(c)).sort(byNewest);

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
      leaderboards = await rank(mine);
    } else {
      const ranked = rank(mine);
      const result = await Promise.race([
        ranked,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 8_000)),
      ]);
      if (result) leaderboards = result;
      else {
        rankUnreadable = true;
        ranked.catch((err) => console.error("[projectPage] 순위 읽기 실패(RPC)", err));
      }
    }
  } catch (err) {
    console.error("[projectPage] 순위 읽기 실패", err);
    rankUnreadable = true;
  }

  return {status: "ok", data: {project, open, past, leaderboards, rankUnreadable}};
}

/* 캠페인은 "소유 지갑이 연 것" 이다 (§2.3). 우리가 판정할 수 없는 캠페인은 권하지 않는다 */
async function projectCampaigns(project: Project): Promise<Campaign[]> {
  const owner = project.owner.toLowerCase();
  return toCampaigns(await loadChainCampaigns()).filter(
    (c) => c.brandAddress?.toLowerCase() === owner && !c.foreignAttestor && !c.metaMissing,
  );
}

export interface MyRank {
  tokenAddress: string;
  token: string;
  /** 1부터. 아직 받은 게 없으면 null */
  rank: number | null;
  amount: number;
  /** 바로 위 순위까지 남은 양. 1위거나 순위가 없으면 null */
  gap: number | null;
}

/**
 * 이 사람의 순위 — 순위표 밖에 있어도 자기 자리를 보게 한다 (MISSIONS.md M5 · 초대 화면).
 * 공개 페이지는 정적이라 상위 20명만 싣고, 내 자리는 로그인한 요청(`/api/mission/status`)이 따로 묻는다.
 *
 * 색인 서버가 없으면 null — RPC 전 구간 읽기를 요청마다 할 수 없다 (쿼터).
 */
export async function myRanks(slug: string, address: string): Promise<MyRank[] | null> {
  if (!INDEXER_ENABLED) return null;
  const boards = await fullBoards(slug);
  if (!boards) return null;
  const me = address.toLowerCase();
  return boards.map((b) => {
    const i = b.rows.findIndex((r) => r.address === me);
    const amount = i < 0 ? 0 : b.rows[i].amount;
    /* 동점은 계단이 아니다 — 나보다 **많이** 받은 가장 가까운 사람까지 (리뷰 L7) */
    const above = i > 0 ? b.rows.slice(0, i).findLast((r) => r.amount > amount) : undefined;
    return {
      tokenAddress: b.tokenAddress,
      token: b.token,
      rank: i < 0 ? null : b.rows.findIndex((r) => r.amount === amount) + 1,
      amount,
      gap: above ? above.amount - amount : null,
    };
  });
}

/**
 * 프로젝트의 전체 순위 — 잠깐 들고 있는다. 진행 조회는 행동마다(`fresh=1`) 불리는데 그때마다 지급 전체와
 * 캠페인 목록을 다시 읽을 이유가 없다 (리뷰 L7). 슬러그는 아무 문자열이나 올 수 있어 개수를 묶는다.
 */
const boardMemo = new Map<string, {at: number; boards: Leaderboard[] | null}>();
const BOARD_TTL = 30_000;
async function fullBoards(slug: string): Promise<Leaderboard[] | null> {
  const hit = boardMemo.get(slug);
  if (hit && Date.now() - hit.at < BOARD_TTL) return hit.boards;
  const read = await readProjects({allowStale: true});
  const project = read.status === "ok" ? read.projects.get(slug) : undefined;
  const boards = project ? buildLeaderboards(await projectCampaigns(project), await fetchAllEarned(), new Map(), Infinity) : null;
  /* 못 읽은 것은 들고 있지 않는다 — 한 번 실패가 30초 동안 "순위 없음" 으로 굳는다 (실배포에서 봤다) */
  if (!boards) return null;
  if (boardMemo.size > 50) boardMemo.clear();
  boardMemo.set(slug, {at: Date.now(), boards});
  return boards;
}

async function rank(campaigns: Campaign[]): Promise<Leaderboard[]> {
  /*
   * 색인 서버가 설정돼 있으면 거기서 읽는다. **실패하면 RPC 로 되돌아가지 않는다** —
   * 되돌아가면 쿼터에 걸려 어차피 안 되고, 그 사이 페이지가 붙잡힌다. 던져서
   * "순위를 못 읽음" 으로 그리는 쪽이 맞다 (`INDEXER_URL` 을 비우면 RPC 로 간다).
   */
  const paid = INDEXER_ENABLED ? await fetchAllEarned() : await readAllPaid();
  const handles = new Map<string, string>();
  for (const id of await identitiesForDisplay()) {
    if (id.platform.toLowerCase() === "x") handles.set(id.address.toLowerCase(), id.handle);
  }
  return buildLeaderboards(campaigns, paid, handles);
}

/**
 * 지급 → 토큰별 순위. 체인 읽기와 떼어 둔다 (`test/project.mts`).
 *
 * 토큰 **주소**로 묶는다. 심볼로 묶으면 광고주가 아무 토큰에 "USDC" 를 적어 진짜 USDC 와
 * 합치거나 1,000,000 USDC 로 보이게 할 수 있다 (코드 리뷰 M5).
 */
export function buildLeaderboards(
  campaigns: Campaign[],
  paid: Pick<PaidEvent, "campaignId" | "influencer" | "amountRaw">[],
  handles: Map<string, string>,
  top = TOP,
): Leaderboard[] {
  const byId = new Map(campaigns.map((c) => [c.onchainId, c]));
  const totals = new Map<string, {symbol: string; perAddress: Map<string, number>}>();
  for (const p of paid) {
    const c = byId.get(p.campaignId);
    if (!c || !c.chainToken) continue;
    const key = c.chainToken.toLowerCase();
    const bucket = totals.get(key) ?? {symbol: c.token, perAddress: new Map<string, number>()};
    const who = p.influencer.toLowerCase();
    bucket.perAddress.set(who, (bucket.perAddress.get(who) ?? 0) + rawToTokenUnits(p.amountRaw, c.tokenDecimals ?? 18));
    totals.set(key, bucket);
  }
  return [...totals.entries()].map(([tokenAddress, {symbol, perAddress}]) => ({
    tokenAddress,
    token: symbol,
    rows: [...perAddress.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, top)
      .map(([address, amount]) => ({address, handle: handles.get(address) ?? null, amount})),
    total: perAddress.size,
  }));
}
