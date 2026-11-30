import type {PaidEvent} from "@/lib/chain/onchain";
import type {ChainCampaign} from "@/lib/chain/campaignMeta";
import type {Address, Hex} from "viem";

/**
 * 색인 서버(`backend/`) 클라이언트. **서버에서만 부른다.**
 *
 * 왜 있는가: 지급 로그를 에스크로 시작 블록부터 읽으면 580덩이이고, GIWA 쿼터가
 * 24초에 162건이라 한 요청 안에 끝낼 수 없다. 그래서 프로젝트 페이지 순위표가
 * 8초 제한에 걸려 "순위를 못 읽음" 으로 굳었다 (2026-10-06 실배포).
 * 색인 서버는 같은 값을 밀리초에 준다 — 커서를 들고 있어서 전 구간을 다시 훑지
 * 않는다.
 *
 * ⚠️ **127.0.0.1 이다. 브라우저에서 부를 수 없다.** 브라우저가 쓰는 경로는
 * `pages/api/` 를 거쳐야 한다.
 *
 * ⚠️ **없으면 던진다. 빈 배열로 바꾸지 않는다.** 부르는 쪽이 RPC 로 되돌아갈지
 * "못 읽음" 을 띄울지 정한다 — 못 읽은 것이 "지급이 없다" 가 되면 순위표가 조용히
 * 빈다.
 */

const BASE = (process.env.INDEXER_URL ?? "").trim().replace(/\/+$/, "");

/** 색인 서버가 설정되어 있는가. 비어 있으면 부르는 쪽이 RPC 로 간다 */
export const INDEXER_ENABLED = BASE.length > 0;

/** 색인이 어디까지 왔는지. 응답마다 같이 온다 */
export interface IndexedAt {
  cursors: Record<string, string>;
  /**
   * 스트림 → **백필이 끝났는가.**
   *
   * ⚠️ **빈 결과를 "없다" 로 읽어도 되는지 가리는 값이다.** 없거나 거짓이면
   * 아직 백필 중이고, 그때의 빈 목록은 사실이 아니다.
   *
   * "지금 머리에 붙어 있다" 는 뜻이 아니다 — 얼마나 낡았는지는 `cursors` 를 본다.
   */
  backfilled?: Record<string, boolean>;
}

/**
 * 이 스트림의 백필이 끝났는지 확인하고, 아니면 던진다.
 *
 * ⚠️ **이 검사가 없으면 백필 중의 빈 결과가 사실이 된다.** 프로젝트 레코드가
 * 0건이면 `readProjects` 가 빈 Map 을 주고, 프로젝트 페이지가 **404** 로 굳는다
 * (`revalidate: 60`). "못 읽었다" 와 "없다" 를 가르는 것이 색인기를 들인 이유의
 * 절반이다 — 그 원칙이 여기서 깨지면 더 조용한 고장이 된다.
 *
 * ⚠️ **낡은 것은 막지 않는다.** 백필이 끝난 뒤 색인기가 몇 블록 뒤처지는 것은
 * 정상이고(쿼터는 상시 흔들린다), 그걸 막으면 페이지가 상시 "못 읽음" 이 된다.
 * 막는 것은 **비어 있는데 비어 있지 않은** 경우 하나다.
 *
 * `backfilled` 가 아예 없는 응답(옛 색인기)도 거짓으로 본다. 모르면 못 믿는다.
 */
function requireBackfilled(at: IndexedAt, stream: string, what: string): void {
  if (at.backfilled?.[stream]) return;
  throw new Error(
    `색인 서버의 ${stream} 스트림이 아직 백필 중이다. ${what}를 "없음" 으로 읽지 않는다`,
  );
}

const TIMEOUT_MS = Number((process.env.INDEXER_TIMEOUT_MS ?? "").trim() || "3000");

async function get<T>(path: string): Promise<T> {
  if (!INDEXER_ENABLED) throw new Error("INDEXER_URL 이 설정되지 않았다");
  const res = await fetch(`${BASE}${path}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {accept: "application/json"},
  });
  if (!res.ok) throw new Error(`색인 서버 ${path} → ${res.status}`);
  return (await res.json()) as T;
}

interface PayoutRow {
  id: string;
  campaignId: number;
  termId: number;
  influencer: string;
  amountRaw: string;
  blockNumber: string;
  /** 엔티티를 그대로 내보내므로 실려 온다. 옛 색인기면 없을 수 있다 */
  logIndex?: number;
}

interface PayoutPage extends IndexedAt {
  rows: PayoutRow[];
  hasMore: boolean;
  nextAfterId: string | null;
}

/**
 * 에스크로의 지급 전부. `readAllPaid` 와 같은 모양을 준다.
 *
 * ⚠️ **`hasMore` 를 끝까지 따라간다.** 한 번에 1000건까지만 오므로 거기서 멈추면
 * 상위권만 맞고 나머지가 사라지는데, 화면에서는 구분이 안 된다. 안전장치로
 * 반복 횟수를 막아 두고, 막혔으면 던진다 — 조용히 잘린 목록을 주지 않는다.
 */
export async function fetchAllPaid(): Promise<PaidEvent[]> {
  const out: PaidEvent[] = [];
  let after: string | null = null;
  for (let page = 0; page < 100; page++) {
    const q = `limit=1000${after ? `&afterId=${after}` : ""}`;
    const data: PayoutPage = await get<PayoutPage>(`/v1/payouts?${q}`);
    requireBackfilled(data, "escrow", "지급 내역");
    for (const r of data.rows) {
      out.push({
        campaignId: r.campaignId,
        termId: r.termId,
        influencer: r.influencer as Address,
        amountRaw: BigInt(r.amountRaw),
        blockNumber: BigInt(r.blockNumber),
        logIndex: r.logIndex,
      });
    }
    if (!data.hasMore) return out;
    after = data.nextAfterId;
  }
  throw new Error("지급 목록이 100쪽을 넘었다. 페이지 상한을 올려야 한다");
}

/**
 * v2 적립 전부 (`/v1/accruals`). 순위표는 "번 만큼" 이라 v1 지급과 같이 센다 (ESCROW-V2.md §5).
 * `PaidEvent` 모양으로 돌려준다 — 받는 쪽(`buildLeaderboards`)은 지급인지 적립인지 몰라도 된다.
 * v2 줄기가 꺼진 색인기(`backfilled` 에 `escrow-v2` 가 없음)면 빈 배열이다 — 아직 v2 를 모르는 서버다.
 */
export async function fetchAllAccrued(): Promise<PaidEvent[]> {
  const out: PaidEvent[] = [];
  let after: string | null = null;
  for (let page = 0; page < 100; page++) {
    const q = `limit=1000${after ? `&afterId=${after}` : ""}`;
    const data: PayoutPage = await get<PayoutPage>(`/v1/accruals?${q}`);
    if (!data.backfilled || !("escrow-v2" in data.backfilled)) return [];
    requireBackfilled(data, "escrow-v2", "적립 내역");
    for (const r of data.rows) {
      out.push({
        campaignId: r.campaignId,
        termId: r.termId,
        influencer: r.influencer as Address,
        amountRaw: BigInt(r.amountRaw),
        blockNumber: BigInt(r.blockNumber),
        logIndex: r.logIndex,
      });
    }
    if (!data.hasMore) return out;
    after = data.nextAfterId;
  }
  throw new Error("적립 목록이 100쪽을 넘었다. 페이지 상한을 올려야 한다");
}

/** 지급(v1) + 적립(v2) — 순위표가 쓴다 */
export async function fetchAllEarned(): Promise<PaidEvent[]> {
  const [paid, accrued] = await Promise.all([fetchAllPaid(), fetchAllAccrued()]);
  return [...paid, ...accrued];
}

/** 색인 진척. 화면이 "읽는 중" 과 "지급 없음" 을 가를 때 쓴다 */
export function fetchStatus(): Promise<IndexedAt> {
  return get<IndexedAt>("/v1/status");
}

/* ─────────── 어테스테이션 ─────────── */

/**
 * 색인기가 아는 스키마 이름. **생 uid 를 받지 않는다** — 설정에 있는 것만 열린다.
 * 색인기 쪽 목록은 `backend/src/module/read/dto/attestation-query.dto.ts` 다.
 */
export type IndexedSchema =
  | "campaignMeta"
  | "social"
  | "identity"
  | "project"
  | "preapproval"
  | "credential"
  /* 에스크로 v2 와 같이 등록한 것 — 색인기의 `eas-v2` 줄기가 읽는다 */
  | "joinV2"
  | "perfV2"
  | "preapprovalV2";

const V2_SCHEMAS: ReadonlySet<IndexedSchema> = new Set(["joinV2", "perfV2", "preapprovalV2"]);

/**
 * 어테스테이션 한 건. **본문(`data`)이 해독되지 않은 채로 온다** — 해독은
 * 스키마를 아는 쪽(`lib/chain/project.ts` 등)이 한다. 그래서 스키마에 필드가
 * 늘어도(`v:1` 처럼) 색인기를 다시 배포할 필요가 없다.
 *
 * `attester` 가 같이 오므로 **읽는 쪽이 발급자를 직접 거를 수 있다.** 우리
 * 서버를 믿지 않고도 검증된다는 주장이 색인기를 들인 뒤에도 성립해야 한다.
 */
export interface AttestationRow {
  uid: Hex;
  schemaUid: string;
  attester: Address;
  recipient: Address;
  refUid: Hex;
  /** 초 단위 문자열. `bigint` 가 JSON 을 못 건너서 그대로 온다 */
  attestedAt: string;
  expirationTime: string;
  /** `"0"` 이면 살아 있다 */
  revocationTime: string;
  revocable: boolean;
  /** ABI 인코딩된 본문. `0x…` */
  data: Hex;
  blockNumber: string;
  logIndex: number;
  txHash: Hex;
}

interface AttestationPage extends IndexedAt {
  rows: AttestationRow[];
  /** 이어 받을 것이 더 있나 — 옛 색인기는 이 칸이 없다 */
  hasMore?: boolean;
  /** 다음 쪽 `after` (`블록:로그순번`) */
  nextAfter?: string | null;
}

/** 색인기가 한 번에 주는 최대치. `AttestationQueryDto.limit` 의 `@Max` 와 같아야 한다 */
const ATTESTATION_LIMIT = 2000;

/**
 * 한 스키마의 어테스테이션 전부, **오래된 것부터**. 같은 대상에 여러 번 붙었으면
 * 나중 것이 뒤에 온다 — 부르는 쪽이 `at(-1)` 로 최신을 고르는 관례에 맞춘다.
 *
 * **한도(2000)를 넘으면 `after` 로 이어 받는다** (2026-11-30). 전에는 던졌고, 부르는 쪽이 체인을 하나씩 다시
 * 읽었다 — perfV2 가 4,451건이 되자 청소(`sweepOrphans`)가 5분마다 `getAttestation` 수천 번으로 공개 노드 쿼터를
 * 넘겨 실패했다. 첫 쪽엔 `after` 를 안 붙인다 — 옛 색인기(모르는 칸은 400)에도 첫 쪽은 그대로 통한다.
 *
 * ⚠️ 옛 색인기가 한도만큼 주고 `hasMore` 가 없으면 던진다 — 잘린 목록을 "전부" 로 주지 않는다.
 */
export async function fetchAttestations(
  schema: IndexedSchema,
  opts: {attester?: Address; recipient?: Address; liveOnly?: boolean} = {},
): Promise<AttestationRow[]> {
  const rows: AttestationRow[] = [];
  let after: string | null = null;
  const deadline = Date.now() + ATTESTATION_TOTAL_MS;
  for (let page = 0; page < ATTESTATION_MAX_PAGES; page++) {
    if (page > 0 && Date.now() > deadline) throw new Error(`${schema} 어테스테이션 이어 받기가 ${ATTESTATION_TOTAL_MS / 1000}초를 넘었다`);
    const q = new URLSearchParams({schema, limit: String(ATTESTATION_LIMIT)});
    if (opts.attester) q.set("attester", opts.attester);
    if (opts.recipient) q.set("recipient", opts.recipient);
    if (opts.liveOnly) q.set("liveOnly", "true");
    if (after) q.set("after", after);
    const data = await get<AttestationPage>(`/v1/attestations?${q.toString()}`);
    /* v2 스키마는 줄기가 따로다 — 그 줄기의 백필을 봐야 빈 목록을 믿는다 */
    requireBackfilled(data, V2_SCHEMAS.has(schema) ? "eas-v2" : "eas", `${schema} 어테스테이션`);
    rows.push(...data.rows);
    if (data.hasMore === true) {
      /* 커서가 비었거나 제자리면 잘린 목록을 "전부" 로 주지 않는다 */
      if (!data.nextAfter || data.nextAfter === after) throw new Error(`${schema} 어테스테이션 이어 받기 커서가 비었거나 제자리다`);
      after = data.nextAfter;
      continue;
    }
    if (data.hasMore === undefined && data.rows.length >= ATTESTATION_LIMIT) {
      throw new Error(`${schema} 어테스테이션이 한 쪽 한도(${ATTESTATION_LIMIT})에 닿았는데 색인기가 이어 받기를 모른다(옛 색인기)`);
    }
    return rows;
  }
  throw new Error(`${schema} 어테스테이션이 ${ATTESTATION_MAX_PAGES}쪽을 넘었다`);
}

/** 쪽 수 상한 — 무한히 돌지 않게. 2000 × 50 = 10만 건 */
const ATTESTATION_MAX_PAGES = 50;
/** 전체 상한 — 쪽마다 시간 초과(3초)가 따로라 요청 경로(진행 조회)가 오래 붙잡히지 않게 */
const ATTESTATION_TOTAL_MS = 10_000;

/* ─────────── 참여 인원 ─────────── */

interface JoinedCounts extends IndexedAt {
  counts: Record<string, number>;
}

/**
 * 캠페인별 참여 인원. `readJoinedCounts` 와 같은 모양을 준다.
 *
 * 색인기가 `COUNT(DISTINCT influencer)` 로 센다 — 로그 수를 세던 web 과 결과는
 * 같지만(컨트랙트가 중복 참여를 막는다) 재조직으로 같은 로그가 두 번 들어와도
 * 인원이 늘지 않는다.
 */
export async function fetchJoinedCounts(): Promise<Map<number, number>> {
  const data = await get<JoinedCounts>("/v1/joined/counts");
  requireBackfilled(data, "escrow", "참여 인원");
  /* v2 참여도 같은 표에 쌓인다. v2 줄기가 켜진 색인기면 그쪽 백필도 끝나야 믿는다 */
  if (data.backfilled && "escrow-v2" in data.backfilled) requireBackfilled(data, "escrow-v2", "참여 인원");
  return new Map(Object.entries(data.counts).map(([id, n]) => [Number(id), n]));
}

/* ─────────── 캠페인 상태 (`campaign_state`) ─────────── */

interface CampaignStateRow {
  campaignId: number;
  brand: string;
  deadline: string;
  /** 마감을 늘린 적이 있으면 원래 마감(초) — 색인기 `deadline_extension` */
  firstDeadline?: string;
  access: number;
  cancelled: boolean;
  token: string;
  claimGrace: number;
  disputeWindow: number;
  attestor: string;
  rulesHash: string;
  fundedRaw: string;
  releasedRaw: string;
  minScore: number;
  minFollowers: string;
  category: string;
  platform: string;
  terms: Array<{
    briefHash: string;
    unitPriceRaw: string;
    maxUnits: number;
    requirePreApproval: boolean;
    budgetRaw: string;
    spentRaw: string;
    retentionPeriod: number;
  }>;
}

/** 색인기의 행 → `readChainCampaign` 과 같은 모양. v2 도 이미 v1 번호로 맞춰져 온다 */
export function toChainCampaign(r: CampaignStateRow): ChainCampaign {
  return {
    id: r.campaignId,
    brand: r.brand as Hex,
    deadline: Number(r.deadline),
    ...(r.firstDeadline ? {firstDeadline: Number(r.firstDeadline)} : {}),
    access: r.access,
    cancelled: r.cancelled,
    token: r.token as Hex,
    claimGrace: r.claimGrace,
    disputeWindow: r.disputeWindow,
    attestor: r.attestor as Hex,
    rulesHash: r.rulesHash as Hex,
    fundedRaw: BigInt(r.fundedRaw),
    releasedRaw: BigInt(r.releasedRaw),
    eligibility: {
      minScore: r.minScore,
      minFollowers: Number(r.minFollowers),
      category: r.category as Hex,
      platform: r.platform as Hex,
    },
    terms: r.terms.map((t) => ({
      briefHash: t.briefHash as Hex,
      unitPriceRaw: BigInt(t.unitPriceRaw),
      maxUnits: t.maxUnits,
      requirePreApproval: t.requirePreApproval,
      budgetRaw: BigInt(t.budgetRaw),
      spentRaw: BigInt(t.spentRaw),
      retentionDays: Math.round(t.retentionPeriod / 86400),
    })),
  };
}

/**
 * 캠페인 상태 전부. 색인기가 틱(30초)마다 Multicall 로 통째로 찍은 장면이다 — 그만큼 낡을 수 있다.
 * 돈에는 무해하다: 예산 · 마감은 컨트랙트가 다시 판정한다 (넘치면 적립이 되돌려진다).
 *
 * ⚠️ 장면이 한 번도 안 찍혔으면 던진다 — 빈 목록을 "캠페인 없음" 으로 읽지 않는다.
 */
export async function fetchCampaignStates(): Promise<Map<number, ChainCampaign>> {
  const data = await get<{rows: CampaignStateRow[]} & IndexedAt>("/v1/campaigns");
  requireBackfilled(data, "campaigns", "캠페인 상태");
  return new Map(data.rows.map((r) => [r.campaignId, toChainCampaign(r)]));
}

/**
 * 캠페인 한 건. `undefined` = 색인기에 아직 없다 (방금 예치됐거나 장면 전) — 부르는 쪽이 RPC 로 읽는다.
 */
export async function fetchCampaignState(id: number): Promise<ChainCampaign | undefined> {
  const data = await get<{row: CampaignStateRow | null} & IndexedAt>(`/v1/campaigns/${id}`);
  if (!data.row) return undefined;
  return toChainCampaign(data.row);
}

/* ─────────── 한 사람의 진행 (`/v1/progress`) ─────────── */

export interface IndexedProgress {
  joined: Record<number, boolean>;
  /** 캠페인 → 항목 → 받은 건수 */
  units: Record<number, Record<number, number>>;
  claimable: {token: string; raw: string}[];
}

/**
 * 참여 여부 · 항목별 받은 건수 · 토큰별 받을 잔고를 **요청 한 번**으로 (`backend/src/module/read/progress.ts`).
 * 진행 조회가 사람 하나에 RPC 를 10번 넘게 내던 것을 대신한다. 값은 색인 틱(30초)만큼 낡을 수 있다 —
 * 막 행동한 직후(`fresh=1`)에는 부르는 쪽이 RPC 로 간다.
 *
 * 참여 · 적립 · 받기 · 단가가 다 있어야 맞는 값이라 네 스트림의 백필을 다 본다.
 */
export async function fetchProgress(who: string, campaignIds: number[]): Promise<IndexedProgress> {
  const data = await get<IndexedProgress & IndexedAt>(`/v1/progress?who=${who}&campaigns=${campaignIds.join(",")}`);
  requireBackfilled(data, "escrow", "참여 · 지급");
  requireBackfilled(data, "escrow-v2", "적립 · 받기");
  requireBackfilled(data, "campaigns", "캠페인 단가");
  return {joined: data.joined, units: data.units, claimable: data.claimable};
}

/* ─────────── 한 사람 · 한 캠페인의 지급 내역 ─────────── */

export interface EarnedRow {
  termId: number;
  amountRaw: string;
  txHash: string;
  blockNumber: string;
}

/**
 * 이 캠페인에서 이 사람이 받은 것 — v1 은 `Paid`, v2 는 `Accrued`. 화면 패널(`OnchainPanel`)이 브라우저에서
 * 에스크로 로그를 처음부터 훑던 것을 대신한다 (한 페이지에 덩이 수백 개 · 그 사람 IP 로 GIWA 쿼터를 친다).
 */
export async function fetchEarnedFor(campaignId: number, who: string, v2: boolean): Promise<EarnedRow[]> {
  const data = await get<{rows: EarnedRow[]} & IndexedAt>(`/v1/${v2 ? "accruals" : "payouts"}?influencer=${who}&campaignId=${campaignId}&limit=1000`);
  requireBackfilled(data, v2 ? "escrow-v2" : "escrow", "지급 내역");
  return data.rows;
}

/* ─────────── 한 사람의 적립 · 받기 전부 (적립 내역 · MISSION-GAPS.md A11) ─────────── */

export interface PersonEarned extends EarnedRow {
  campaignId: number;
  /** true = v2 적립(받기 전일 수 있다) · false = v1 지급(이미 지갑에 갔다) */
  v2: boolean;
}

export interface PersonClaim {
  token: string;
  amountRaw: string;
  blockNumber: string;
  txHash: string;
}

/**
 * 이 사람의 v1 지급 · v2 적립 · v2 받기 전부. 계정 단위다 — 받기가 토큰 단위라 다른 프로젝트 몫도 같이 나가므로
 * 화면이 프로젝트로 자르면 숫자가 안 맞는다 (피그마 N4 검수). 쪽을 끝까지 따라간다(최대 20쪽 · 2만 건).
 */
export async function fetchPersonEarnings(who: string): Promise<{earned: PersonEarned[]; claims: PersonClaim[]}> {
  const pages = async <T>(path: string, stream: string, what: string): Promise<T[]> => {
    const out: T[] = [];
    let after: string | null = null;
    for (let page = 0; page < 20; page++) {
      const data: {rows: (T & {id: string})[]; hasMore: boolean; nextAfterId: string | null} & IndexedAt = await get(
        `${path}${path.includes("?") ? "&" : "?"}limit=1000${after ? `&afterId=${after}` : ""}`,
      );
      requireBackfilled(data, stream, what);
      out.push(...data.rows);
      if (!data.hasMore) return out;
      after = data.nextAfterId;
    }
    throw new Error(`${what}이 2만 건을 넘는다 — 잘린 목록을 주지 않는다`);
  };
  const [v1, v2, claims] = await Promise.all([
    pages<EarnedRow & {campaignId: number}>(`/v1/payouts?influencer=${who}`, "escrow", "지급 내역"),
    pages<EarnedRow & {campaignId: number}>(`/v1/accruals?influencer=${who}`, "escrow-v2", "적립 내역"),
    pages<PersonClaim>(`/v1/claims?who=${who}`, "escrow-v2", "받기 내역"),
  ]);
  return {
    earned: [...v1.map((r) => ({...r, v2: false})), ...v2.map((r) => ({...r, v2: true}))],
    claims,
  };
}
