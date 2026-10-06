import {rawToTokenUnits, readAllPaid, type PaidEvent} from "@/lib/chain/onchain";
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

  const owner = project.owner.toLowerCase();
  /* 캠페인은 "소유 지갑이 연 것" 이다 (§2.3). 우리가 판정할 수 없는 캠페인은 권하지 않는다 */
  const mine = toCampaigns(await loadChainCampaigns()).filter(
    (c) => c.brandAddress?.toLowerCase() === owner && !c.foreignAttestor && !c.metaMissing,
  );
  const isMission = (c: Campaign) => c.terms.some((t) => t.mission);
  const byNewest = (a: Campaign, b: Campaign) => (b.onchainId ?? 0) - (a.onchainId ?? 0);
  const open = mine
    .filter((c) => c.status === "active")
    .sort((a, b) => Number(isMission(b)) - Number(isMission(a)) || byNewest(a, b));
  const past = mine.filter((c) => c.status !== "active").sort(byNewest);

  let leaderboards: Leaderboard[] = [];
  let rankUnreadable = false;
  /*
   * 순위표가 페이지를 붙잡지 않게 한다. 지급 로그의 첫 읽기(에스크로 전 구간)는 느리고 쿼터에 걸리기
   * 쉬워서, 기다리면 미션 목록까지 못 그렸다 (2026-10-06 실배포). 8초 안에 안 되면 "순위를 못 읽음" 으로
   * 그리고, 읽기는 뒤에서 계속 돌아 다음 갱신 때 채워진다.
   */
  const ranked = rank(mine);
  ranked.catch(() => {});
  const result = await Promise.race([ranked, new Promise<null>((resolve) => setTimeout(() => resolve(null), 8_000))]).catch(
    () => null,
  );
  if (result) leaderboards = result;
  else rankUnreadable = true;

  return {status: "ok", data: {project, open, past, leaderboards, rankUnreadable}};
}

async function rank(campaigns: Campaign[]): Promise<Leaderboard[]> {
  const paid = await readAllPaid();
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
      .slice(0, TOP)
      .map(([address, amount]) => ({address, handle: handles.get(address) ?? null, amount})),
  }));
}
