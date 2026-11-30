import {
  createPublicClient,
  defineChain,
  encodeFunctionData,
  http,
  parseAbi,
  parseAbiItem,
  parseEventLogs,
  type Address,
  type Hex,
} from "viem";
import {
  ATTESTOR_ADDRESS,
  CAMPAIGN_META_FROM_BLOCK,
  CHAIN_ENABLED,
  EAS_ADDRESS,
  ESCROW_ADDRESS,
  ESCROW_FROM_BLOCK,
  ESCROW_V2_ADDRESS,
  ESCROW_V2_FROM_BLOCK,
  PERF_V2_SCHEMA_UID,
  V2_FIRST_CAMPAIGN_ID,
  escrowFor,
  isV2,
  GIWA_SEPOLIA,
  LOG_MAX_SPAN,
  type EthereumProvider,
} from ".";
import {
  CAMPAIGN_META_SCHEMA_UID,
  campaignFromChain,
  decodeCampaignMeta,
  metaVerified,
  type CampaignMeta,
  type ChainCampaign,
} from "./campaignMeta";
import type {Campaign} from "@/lib/core/types";
import {giwaTransport} from "./rpc";

/**
 * 온체인 읽기·쓰기.
 *
 * 화면에 뜨는 숫자를 로컬 상태가 아니라 컨트랙트에서 가져온다.
 * 예치액·집행액·내가 받은 건수는 전부 여기서 읽는다 — 로컬과 어긋나면
 * 체인이 맞다. 컨트랙트가 자금의 유일한 출처이기 때문이다.
 *
 * ⚠️ 앱의 `cmp_seed` 같은 문자열 id는 체인에 없다. 체인은 `uint256 campaignId`를 쓴다.
 * 그 다리가 `Campaign.onchainId`이고, 예치 트랜잭션 영수증에서 뽑는다(`readCampaignId`).
 * 다리가 없는 캠페인은 온체인 정보를 못 보여준다 — 지어내지 않는다.
 */

const giwa = defineChain({
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [GIWA_SEPOLIA.rpc]}},
  blockExplorers: {default: {name: "Blockscout", url: GIWA_SEPOLIA.explorer}},
});

export const ESCROW_ABI = parseAbi([
  "function campaigns(uint256) view returns (address brand, uint64 deadline, uint8 access, bool cancelled, uint8 termCount, address token, uint32 claimGrace, uint32 disputeWindow, address attestor, bytes32 rulesHash, uint128 funded, uint128 released)",
  "function terms(uint256, uint256) view returns (bytes32 schema, bytes32 briefHash, uint128 unitPrice, uint120 maxUnitsPerInfluencer, bool requirePreApproval, uint128 budget, uint128 spent, address verifier, uint64 retentionPeriod)",
  "function eligibility(uint256) view returns (uint32 minScore, uint32 minCategoryCount, uint64 minFollowers, uint64 maxAge, bytes32 category, bytes32 platform)",
  /* 다음에 부여될 번호. 0…nextCampaignId-1 이 존재하는 캠페인이다 */
  "function nextCampaignId() view returns (uint256)",
  "function joined(uint256, address) view returns (bool)",
  "function allowlisted(uint256, address) view returns (bool)",
  "function unitsClaimed(uint256, uint256, address) view returns (uint128)",
  "function frozen(uint256, address) view returns (bool)",
  "function usedAttestation(bytes32) view returns (bool)",
  "function joinCampaign(uint256 campaignId, bytes32 credentialUid)",
  "function pay(uint256 campaignId, uint256 termId, bytes32 ref)",
  "event CampaignCreated(uint256 indexed campaignId, address indexed brand, address token, uint256 funded, bytes32 rulesHash)",
  "event Joined(uint256 indexed campaignId, address indexed influencer)",
  "event Paid(uint256 indexed campaignId, uint256 indexed termId, address indexed influencer, uint256 amount)",
]);

/**
 * 에스크로 v2 (ESCROW-V2.md). 게터가 구조체를 돌려주고 칸이 다르다 — 항목에 스키마 · 검증자가 없고,
 * `released` 대신 `accrued` · `refunded`, 모집 방식 번호가 다르다(Allowlist 0 · Reputation 1).
 * 읽는 쪽은 `campaignTuple` · `termTuple` 로 **v1 모양으로 맞춰** 받는다 — 화면 · 서버의
 * `access === 2`(평판) 같은 비교를 그대로 둘 수 있게.
 */
export const ESCROW_V2_ABI = parseAbi([
  "struct Campaign { address brand; uint64 deadline; uint8 access; bool cancelled; uint8 termCount; address token; uint32 claimGrace; uint32 disputeWindow; address attestor; bytes32 rulesHash; uint128 funded; uint128 accrued; uint128 refunded; }",
  "struct Term { bytes32 briefHash; uint128 unitPrice; uint120 maxUnitsPerInfluencer; bool requirePreApproval; uint128 budget; uint128 spent; uint64 retentionPeriod; }",
  "struct Eligibility { uint32 minScore; uint32 minCategoryCount; uint64 minFollowers; bytes32 category; bytes32 platform; }",
  "function campaigns(uint256) view returns (Campaign)",
  "function terms(uint256, uint256) view returns (Term)",
  "function eligibility(uint256) view returns (Eligibility)",
  "function nextCampaignId() view returns (uint256)",
  "function joined(uint256, address) view returns (bool)",
  "function allowlisted(uint256, address) view returns (bool)",
  "function frozen(uint256, address) view returns (bool)",
  "function unitsAccrued(uint256, uint256, address) view returns (uint128)",
  "function workUsed(uint256, bytes32) view returns (bool)",
  "function claimable(address, address) view returns (uint256)",
  "function nonces(address) view returns (uint256)",
  "function claim(address token, address to) returns (uint256)",
  "function claimBySig(address who, address token, address to, uint256 deadline, bytes sig) returns (uint256)",
  "event Joined(uint256 indexed campaignId, address indexed influencer)",
  "event Accrued(uint256 indexed campaignId, uint256 indexed termId, address indexed influencer, uint256 amount, bytes32 uid)",
  "event Claimed(address indexed who, address indexed token, address to, uint256 amount)",
]);

const ESCROW_V2_CREATED = parseAbi([
  "event CampaignCreated(uint256 indexed campaignId, address indexed brand, address indexed attestor, address token, uint256 funded, bytes32 rulesHash, uint64 deadline, uint32 claimGrace, uint32 disputeWindow, uint8 access)",
]);

/** v1 `campaigns()` 와 같은 칸 순서. 마지막 칸은 v1 `released` · v2 `accrued` (나간 것 = 적립된 것) */
type CampaignTuple = readonly [Address, bigint, number, boolean, number, Address, number, number, Address, Hex, bigint, bigint];
type TermTuple = readonly [Hex, Hex, bigint, bigint, boolean, bigint, bigint, Address, bigint];
type EligTuple = readonly [number, number, bigint, bigint, Hex, Hex];

const ZERO_ADDR = "0x0000000000000000000000000000000000000000" as Address;

/** v2 모집 번호 → v1 번호 (Allowlist 1 · Reputation 2). 화면 · 서버는 v1 번호로 비교한다 */
const V2_ACCESS_TO_V1 = [1, 2];

async function campaignTuple(pub: ReturnType<typeof client>, id: number): Promise<CampaignTuple> {
  if (!isV2(id)) {
    return pub.readContract({address: escrowFor(id) as Address, abi: ESCROW_ABI, functionName: "campaigns", args: [BigInt(id)]});
  }
  const c = await pub.readContract({address: ESCROW_V2_ADDRESS as Address, abi: ESCROW_V2_ABI, functionName: "campaigns", args: [BigInt(id)]});
  return [c.brand, c.deadline, V2_ACCESS_TO_V1[c.access] ?? 0, c.cancelled, c.termCount, c.token, c.claimGrace, c.disputeWindow, c.attestor, c.rulesHash, c.funded, c.accrued] as const;
}

/**
 * v2 캠페인이 회수한 양(토큰 단위). `campaignTuple` 은 v1 모양이라 이 칸을 버리고, 색인기 `campaign_state` 에도
 * 없다 — 그래서 "예치 − 적립" 만 보면 회수한 뒤에도 회수할 게 남아 보였다 (2026-10-22 QA). v1 은 0. 못 읽으면 null.
 */
export async function readRefunded(id: number, decimals = 18): Promise<number | null> {
  if (!isV2(id)) return 0;
  try {
    const c = await client().readContract({address: ESCROW_V2_ADDRESS as Address, abi: ESCROW_V2_ABI, functionName: "campaigns", args: [BigInt(id)]});
    return rawToTokenUnits(c.refunded, decimals);
  } catch {
    return null;
  }
}

async function termTuple(pub: ReturnType<typeof client>, id: number, termId: number): Promise<TermTuple> {
  if (!isV2(id)) {
    return pub.readContract({address: escrowFor(id) as Address, abi: ESCROW_ABI, functionName: "terms", args: [BigInt(id), BigInt(termId)]});
  }
  const t = await pub.readContract({address: ESCROW_V2_ADDRESS as Address, abi: ESCROW_V2_ABI, functionName: "terms", args: [BigInt(id), BigInt(termId)]});
  /* v2 항목에는 스키마 칸이 없다 — 적립 스키마 하나다 */
  return [PERF_V2_SCHEMA_UID as Hex, t.briefHash, t.unitPrice, t.maxUnitsPerInfluencer, t.requirePreApproval, t.budget, t.spent, ZERO_ADDR, t.retentionPeriod] as const;
}

async function eligibilityTuple(pub: ReturnType<typeof client>, id: number): Promise<EligTuple> {
  if (!isV2(id)) {
    return pub.readContract({address: escrowFor(id) as Address, abi: ESCROW_ABI, functionName: "eligibility", args: [BigInt(id)]});
  }
  const e = await pub.readContract({address: ESCROW_V2_ADDRESS as Address, abi: ESCROW_V2_ABI, functionName: "eligibility", args: [BigInt(id)]});
  return [e.minScore, e.minCategoryCount, e.minFollowers, 0n, e.category, e.platform] as const;
}

/**
 * 토큰 최소 단위 → 토큰 수량.
 *
 * ⚠️ 이 값은 **원화가 아니다.** 예전 이름이 `toWon` 이라 화면에서 ₩ 를 붙여 쓰고
 * 있었다 — KRWx 가 1원 고정이라 우연히 같아 보였을 뿐이고, WBTC 캠페인에서는
 * `0.001` 에 ₩ 가 붙는다. 원화로 바꾸려면 기준값(`tokenRate`)을 곱해야 한다.
 */
export const rawToTokenUnits = (raw: bigint, decimals = 18) =>
  Number((raw * 1_000_000n) / 10n ** BigInt(decimals)) / 1_000_000;

function client() {
  return createPublicClient({chain: giwa, transport: giwaTransport()});
}

function escrow(): Address {
  return ESCROW_ADDRESS as Address;
}

/** v2 가 켜져 있는가 — 주소가 있으면 */
const V2_ENABLED = /^0x[0-9a-fA-F]{40}$/.test(ESCROW_V2_ADDRESS);

/* ─────────────────────────────── 읽기 ─────────────────────────────── */

export interface OnchainCampaign {
  brand: Address;
  token: Address;
  /** 예치 총액 (원 환산) */
  funded: number;
  /** 이미 나간 금액 (원 환산) */
  released: number;
  cancelled: boolean;
  termCount: number;
  deadline: number;
  attestor: Address;
}

export interface OnchainTerm {
  index: number;
  unitPrice: number;
  budget: number;
  spent: number;
  maxUnitsPerInfluencer: number;
  requirePreApproval: boolean;
  retentionDays: number;
}

/** 캠페인 한 건의 현재 상태. 못 읽으면 null (지어내지 않는다) */
export async function readCampaign(id: number, decimals = 18): Promise<OnchainCampaign | null> {
  if (!CHAIN_ENABLED) return null;
  try {
    const c = await campaignTuple(client(), id);
    /* 존재하지 않는 id는 0으로 채워져 돌아온다 */
    if (c[0] === "0x0000000000000000000000000000000000000000") return null;
    return {
      brand: c[0],
      deadline: Number(c[1]),
      cancelled: c[3],
      termCount: Number(c[4]),
      token: c[5],
      attestor: c[8],
      funded: rawToTokenUnits(c[10], decimals),
      released: rawToTokenUnits(c[11], decimals),
    };
  } catch {
    return null;
  }
}

export async function readTerms(id: number, count: number, decimals = 18): Promise<OnchainTerm[]> {
  if (!CHAIN_ENABLED || count <= 0) return [];
  try {
    const rows = await Promise.all(
      Array.from({length: count}, (_, i) => termTuple(client(), id, i)),
    );
    return rows.map((t, index) => ({
      index,
      unitPrice: rawToTokenUnits(t[2], decimals),
      maxUnitsPerInfluencer: Number(t[3]),
      requirePreApproval: t[4],
      budget: rawToTokenUnits(t[5], decimals),
      spent: rawToTokenUnits(t[6], decimals),
      retentionDays: Math.round(Number(t[8]) / 86400),
    }));
  } catch {
    return [];
  }
}

/** 이 주소가 참여했는가 · 동결됐는가 */
export async function readMembership(id: number, who: Address) {
  if (!CHAIN_ENABLED) return null;
  try {
    const [isJoined, isFrozen] = await Promise.all([
      client().readContract({address: escrowFor(id) as Address, abi: ESCROW_ABI, functionName: "joined", args: [BigInt(id), who]}),
      client().readContract({address: escrowFor(id) as Address, abi: ESCROW_ABI, functionName: "frozen", args: [BigInt(id), who]}),
    ]);
    return {joined: isJoined, frozen: isFrozen};
  } catch {
    return null;
  }
}

/**
 * 이 주소가 이 항목에서 지금까지 인정받은 건수.
 *
 * 컨트랙트가 1인당 상한을 재는 바로 그 값이다 (`unitsClaimed`). 서버가 지급을 부르기 전에
 * 남은 건수를 계산할 때 쓴다 — 컨트랙트의 상한이 잘못 박힌 캠페인이 있어서, 상한을
 * 컨트랙트에만 맡길 수 없다 (`pages/api/payout.ts`).
 *
 * ⚠️ 못 읽으면 `null` 이다. **0으로 바꾸지 말 것** — 0은 "아직 하나도 안 받았다"라서,
 * 못 읽은 것을 0으로 적으면 이미 다 받은 사람에게 상한을 통째로 다시 열어 준다.
 */
export async function readUnitsClaimed(
  id: number,
  termId: number,
  who: Address,
): Promise<number | null> {
  if (!CHAIN_ENABLED) return null;
  try {
    /* v2 는 같은 값을 `unitsAccrued` 로 센다 (적립된 건수) */
    const raw = isV2(id)
      ? await client().readContract({
          address: ESCROW_V2_ADDRESS as Address,
          abi: ESCROW_V2_ABI,
          functionName: "unitsAccrued",
          args: [BigInt(id), BigInt(termId), who],
        })
      : await client().readContract({
          address: escrow(),
          abi: ESCROW_ABI,
          functionName: "unitsClaimed",
          args: [BigInt(id), BigInt(termId), who],
        });
    return Number(raw);
  } catch {
    return null;
  }
}

export interface OnchainPayout {
  termId: number;
  amount: number;
  txHash: Hex;
  blockNumber: bigint;
}

/**
 * 이 주소가 이 캠페인에서 실제로 받아간 내역.
 * `Paid` 이벤트에는 units가 없다 — 전환 수가 공개되면 브랜드 매출을 역산할 수 있어서
 * 컨트랙트가 일부러 뺐다. 그래서 금액만 보여준다.
 */
export async function readPayouts(id: number, who: Address, decimals = 18): Promise<OnchainPayout[]> {
  if (!CHAIN_ENABLED) return [];
  if (isV2(id)) {
    try {
      return (await readV2Accruals())
        .filter((a) => a.campaignId === id && a.influencer.toLowerCase() === who.toLowerCase())
        .map((a) => ({termId: a.termId, amount: rawToTokenUnits(a.amountRaw, decimals), txHash: a.txHash, blockNumber: a.blockNumber}));
    } catch {
      return [];
    }
  }
  try {
    const pub = client();
    const head = await pub.getBlockNumber();
    /*
     * 0번 블록부터 물으면 RPC가 10만 블록 제한으로 통째로 거절한다. 그 예외를
     * 아래 catch가 삼켜서, 크리에이터 화면의 온체인 지급 내역이 항상 비어 있었다.
     */
    const raw = await getLogsCached("escrow:all", ESCROW_FROM_BLOCK, head, (fromBlock, toBlock) =>
      pub.getLogs({address: escrow(), fromBlock, toBlock}),
    );
    /* 토픽으로 거르지 않고 받아서 파싱한다 — ABI 항목을 타입으로 좁히는 것보다 단순하다 */
    const logs = parseEventLogs({abi: ESCROW_ABI, eventName: "Paid", logs: raw});
    return logs
      .filter(
        (l) =>
          l.args.campaignId === BigInt(id) &&
          l.args.influencer.toLowerCase() === who.toLowerCase(),
      )
      .map((l) => ({
        termId: Number(l.args.termId),
        amount: rawToTokenUnits(l.args.amount, decimals),
        txHash: l.transactionHash,
        blockNumber: l.blockNumber,
      }));
  } catch {
    return [];
  }
}

/** 지급 한 건 (토큰 최소 단위 그대로) */
export interface PaidEvent {
  campaignId: number;
  termId: number;
  influencer: Address;
  amountRaw: bigint;
  blockNumber: bigint;
  /** 같은 블록 안의 순서 — 참여 번호(첫 적립 순서)가 쓴다 (`lib/core/ranking.ts`) */
  logIndex?: number;
}

/**
 * 에스크로의 지급 전부. 순위표가 쓴다 (PROJECT-PAGES.md §6.1).
 *
 * ⚠️ **순위는 이걸로만 센다. 토큰 잔고로 세지 않는다.** NPT 는 누구나 발행할 수 있어서
 * (`MockToken.mint`) 잔고로 세면 직접 찍어서 1등을 한다 (USECASES.md F8).
 *
 * `readPayouts` 와 같은 캐시(`escrow:all`)를 쓴다 — 로그를 두 번 훑지 않는다.
 * 못 읽으면 던진다. 빈 순위표와 못 읽은 순위표를 구분해야 한다.
 */
export async function readAllPaid(): Promise<PaidEvent[]> {
  if (!CHAIN_ENABLED) return [];
  const pub = client();
  const head = await pub.getBlockNumber();
  const raw = await getLogsCached("escrow:all", ESCROW_FROM_BLOCK, head, (fromBlock, toBlock) =>
    pub.getLogs({address: escrow(), fromBlock, toBlock}),
  );
  const v1 = parseEventLogs({abi: ESCROW_ABI, eventName: "Paid", logs: raw}).map((l) => ({
    campaignId: Number(l.args.campaignId),
    termId: Number(l.args.termId),
    influencer: l.args.influencer,
    amountRaw: l.args.amount,
    blockNumber: l.blockNumber,
    logIndex: l.logIndex,
  }));
  /* v2 는 지급 대신 적립이다. 순위는 "번 만큼" 이라 적립을 같이 센다 (받았는지와 무관) */
  const v2 = (await readV2Accruals()).map(({txHash: _tx, ...rest}) => rest);
  return [...v1, ...v2];
}

export interface AccruedEvent extends PaidEvent {
  txHash: Hex;
}

/** v2 적립 전부 (`Accrued`). 못 읽으면 던진다. v2 가 꺼져 있으면 빈 배열 */
export async function readV2Accruals(): Promise<AccruedEvent[]> {
  if (!V2_ENABLED) return [];
  const pub = client();
  const head = await pub.getBlockNumber();
  const raw = await getLogsCached("escrow-v2:all", ESCROW_V2_FROM_BLOCK, head, (fromBlock, toBlock) =>
    pub.getLogs({address: ESCROW_V2_ADDRESS as Address, fromBlock, toBlock}),
  );
  return parseEventLogs({abi: ESCROW_V2_ABI, eventName: "Accrued", logs: raw}).map((l) => ({
    campaignId: Number(l.args.campaignId),
    termId: Number(l.args.termId),
    influencer: l.args.influencer,
    amountRaw: l.args.amount,
    blockNumber: l.blockNumber,
    logIndex: l.logIndex,
    txHash: l.transactionHash,
  }));
}

/** 이 사람이 이 토큰으로 받을 수 있는 잔고 (v2). 못 읽으면 null */
export async function readClaimable(who: Address, token: Address): Promise<bigint | null> {
  if (!V2_ENABLED) return 0n;
  /*
   * 진행 조회(`/api/mission/status`)가 같은 순간에 RPC 를 여러 번 부른다. 한 번에 묻고 말면
   * 쿼터에 걸린 순간마다 "못 읽음" 이 돼 받기 배너가 사라졌다 (2026-10-08 실측 · 두 번에 한 번).
   * 쿼터만 기다렸다 다시 묻는다 — 다른 실패는 그대로 null 이다.
   */
  for (let attempt = 0; ; attempt++) {
    try {
      return await client().readContract({
        address: ESCROW_V2_ADDRESS as Address,
        abi: ESCROW_V2_ABI,
        functionName: "claimable",
        args: [who, token],
      });
    } catch (err) {
      if (!isRateLimited(err) || attempt >= CLAIMABLE_RETRIES) return null;
      await sleep(RATE_LIMIT_BACKOFF_MS * 2 ** attempt);
    }
  }
}
const CLAIMABLE_RETRIES = 3;

/** 같은 일이 이 캠페인에서 이미 적립됐는가 (v2 `workUsed`). 못 읽으면 던진다 */
export async function readWorkUsed(campaignId: number, workId: Hex): Promise<boolean> {
  return client().readContract({
    address: ESCROW_V2_ADDRESS as Address,
    abi: ESCROW_V2_ABI,
    functionName: "workUsed",
    args: [BigInt(campaignId), workId],
  });
}

/* ──────────────────── 캠페인 목록 (체인이 원본) ────────────────────
 * 크리에이터에게 보이는 목록을 로컬 상태가 아니라 체인에서 만든다.
 * 돈과 조건은 에스크로에서, 제목·규칙 본문은 광고주가 발급한 EAS 어테스테이션에서
 * 가져온다 (`campaignMeta.ts`).
 * ──────────────────────────────────────────────────────────────── */

const EAS_META_ABI = parseAbi([
  "struct Attestation { bytes32 uid; bytes32 schema; uint64 time; uint64 expirationTime; uint64 revocationTime; bytes32 refUID; address recipient; address attester; bool revocable; bytes data; }",
  "function getAttestation(bytes32 uid) view returns (Attestation)",
]);

/* getLogs에 넘기려면 이벤트 하나만 떼어 놓아야 한다. parseAbi는 struct 줄을 삼켜서 색인이 밀린다 */
const ATTESTED_EVENT = parseAbiItem(
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
);

const JOINED_EVENT = parseAbiItem(
  "event Joined(uint256 indexed campaignId, address indexed influencer)",
);

/**
 * 로그를 10만 블록씩 나눠 훑는다.
 *
 * 한 번에 더 넓게 물으면 RPC가 통째로 거절한다 (`chain/index.ts` §로그 조회 기준점).
 * 거절은 예외로 오고, 삼키면 "결과 없음"과 구분되지 않는다 — 실제로 이 때문에
 * 캠페인 메타와 지급 내역이 조용히 빈 채로 돌아오고 있었다.
 *
 * ⚠️ **10만도 항상 되는 건 아니다** (2026-08-08 실측). GIWA 공용 RPC 는 구간에
 * 따라 10만짜리 질문을 `no backend is currently healthy` 로 거절한다 —
 * `32678366..32778365` 가 8회 시도 8회 다 실패했다. 그 구간에는 우리 로그가
 * 한 건도 없는데도, 덩이 하나가 터지면 `readCampaignMetas` 가 통째로 빈 Map 을
 * 돌려주고 캠페인 8건이 전부 `metaMissing` 이 됐다 — 랜딩이 "모집 중인 광고가
 * 없습니다" 로 굳은 원인이 이것이다. 같은 구간도 5만으로 자르면 3회 3회 다 됐다.
 *
 * 그래서 재시도가 아니라 **반으로 갈라서 다시 묻는다**. 같은 범위를 다시 묻는 건
 * 소용이 없고(위 8/8 실패), 결과가 너무 많다는 거절(`max results 20000`)도 같은
 * 방법으로 풀린다.
 */
/**
 * 한 번에 던질 덩이 수.
 *
 * 순차는 528덩이에 74.5초라 지급 경로가 타임아웃했다. 여덟씩 묶으면 같은 구간이
 * 10초다.
 *
 * ⚠️ **더 올려도 총 시간은 안 줄어든다.** 처음엔 "동시성 16 이면 레이트리밋" 으로
 * 읽었는데, 다시 재 보니 동시성 16 으로 64건은 전부 통과한다 (2026-09-30).
 * 쿼터는 동시성이 아니라 **누적 요청 수**에 걸린다 — 아래 `isRateLimited` 주석.
 * 그래서 동시성을 올리면 쿼터에 더 빨리 닿고, 그만큼 더 오래 쉬게 된다.
 */
const LOG_CONCURRENCY = Number((process.env.NEXT_PUBLIC_LOG_CONCURRENCY ?? "").trim() || "8");

export async function getLogsChunked<T>(
  fromBlock: bigint,
  toBlock: bigint,
  fetch: (from: bigint, to: bigint) => Promise<T[]>,
  /** 배치 하나를 다 읽을 때마다 — 그 배치 끝 블록과 그 배치에서 받은 로그. 중간에 실패해도 앞은 남긴다 (`getLogsCached`) */
  onBatch?: (head: bigint, logs: T[]) => void,
): Promise<T[]> {
  /*
   * ⚠️ **순차로 돌면 넓은 구간에서 라우트가 죽는다.** 에스크로 시작 블록부터 보면
   * 폭이 527만이고, RPC 한도가 1만이라 528덩이다. 순차로는 74초 걸려서
   * `/api/payout` 의 신원 조회가 타임아웃했다 — 크리에이터가 글을 올려도 지급이
   * 안 나가는 상태였다. 여덟씩 묶어 던지면 같은 구간이 10초다.
   *
   * 순서는 지킨다. 지급 내역·신원은 **오래된 것부터**여야 나중 것이 이긴다.
   */
  const ranges: Array<[bigint, bigint]> = [];
  for (let from = fromBlock; from <= toBlock; from += LOG_MAX_SPAN) {
    const to = from + LOG_MAX_SPAN - 1n > toBlock ? toBlock : from + LOG_MAX_SPAN - 1n;
    ranges.push([from, to]);
  }

  const out: T[] = [];
  for (let i = 0; i < ranges.length; i += LOG_CONCURRENCY) {
    const batch = ranges.slice(i, i + LOG_CONCURRENCY);
    /* 앞 배치가 쿼터를 건드렸으면 다음 배치를 늦춘다 (아래 `coolDown`) */
    await waitOutCooldown();
    /* 한 덩이라도 끝내 실패하면 던진다 — 못 읽은 것을 "없다"로 바꾸지 않는다 */
    const done = await Promise.all(batch.map(([f, t]) => fetchSplitting(f, t, fetch, 0)));
    const got = done.flat();
    out.push(...got);
    onBatch?.(batch[batch.length - 1][1], got);
  }
  return out;
}

/* ─────────────────── 누적 캐시 (같은 이력을 다시 훑지 않는다) ───────────────────
 *
 * 528덩이를 부를 때마다 다시 던지면 쿼터에 닿아 57초다. 지급 경로(`/api/payout`)는
 * 요청 안에서 신원을 읽으므로 그 시간을 감당할 수 없다.
 *
 * 그래서 읽은 데까지를 들고 있다가 **다음부터는 새로 쌓인 블록만** 묻는다.
 * GIWA 는 1초 블록이라 보통 몇 덩이로 끝난다.
 *
 * 실패하면 던진다 — 못 읽은 것을 "없다"로 바꾸지 않는다. 다만 **그때까지 다 읽은 배치는 남긴다**:
 * 끝까지 읽은 블록(`head`)과 거기까지의 로그만 들고 있으니 "없다"가 아니라 "여기까지 읽었다"다.
 *
 * **서버에서는 디스크에도 둔다** (`setLogCacheStore`, `lib/server/logCacheStore.ts`, 2026-11-30).
 * 전에는 프로세스 안에만 살아서 배포 · 재시작마다 에스크로 시작 블록부터 다시 훑었다(키마다 천 덩이 넘게).
 * 공개 노드 쿼터(분당 약 400건)를 몇 분씩 넘겨 그동안 체크인 · 지급이 `RPC Request failed` 로 떨어졌고,
 * 쿼터가 찬 채로 전체 조회가 중간에 실패하면 받은 것을 버리고 처음부터 다시 훑어 더 오래 막혔다.
 */

/** 재조직으로 뒤집힐 수 있는 꼬리는 겹쳐 다시 읽는다 */
const REORG_OVERLAP = 128n;

type Located = {
  blockNumber?: bigint | null;
  logIndex?: number | null;
  transactionHash?: string | null;
};

interface CacheEntry {
  from: bigint;
  head: bigint;
  logs: unknown[];
}

const logCache = new Map<string, CacheEntry>();

/** 프로세스 밖 보관 — 서버만 꽂는다. 브라우저 · 테스트는 비어 있어 전과 같다 */
export interface LogCacheStore {
  load(key: string): Promise<CacheEntry | null>;
  save(key: string, entry: CacheEntry): Promise<void>;
}
export type {CacheEntry as LogCacheEntry};

let logStore: LogCacheStore | null = null;
/** 디스크에서 이미 찾아본 열쇠 — 없던 것을 매번 다시 찾지 않는다 */
const storeTried = new Set<string>();
const lastSaved = new Map<string, number>();
/** 디스크에 쓰는 간격. 전체 조회 중에도 이만큼마다 진행분을 남긴다 */
const STORE_EVERY_MS = 60_000;

export function setLogCacheStore(store: LogCacheStore | null): void {
  logStore = store;
  storeTried.clear();
  lastSaved.clear();
}

async function loadStored(key: string): Promise<CacheEntry | undefined> {
  const mem = logCache.get(key);
  if (mem || !logStore || storeTried.has(key)) return mem;
  storeTried.add(key);
  const disk = await logStore.load(key).catch(() => null);
  if (disk && !logCache.has(key)) logCache.set(key, disk);
  return logCache.get(key);
}

function storeLater(key: string, force = false): void {
  const entry = logCache.get(key);
  if (!logStore || !entry) return;
  const now = Date.now();
  if (!force && now - (lastSaved.get(key) ?? 0) < STORE_EVERY_MS) return;
  lastSaved.set(key, now);
  void logStore.save(key, entry).catch((err) => console.error(`[logs] ${key} 저장 실패:`, (err as Error).message));
}

function locate(l: Located): string {
  return `${l.blockNumber ?? "?"}:${l.transactionHash ?? "?"}:${l.logIndex ?? "?"}`;
}

/**
 * `getLogsChunked` 와 같은 값을 주지만, 앞서 읽은 구간은 다시 묻지 않는다.
 *
 * `key` 는 조회를 구분하는 이름이다. **같은 이름에 다른 필터를 쓰면 서로의 결과를
 * 물려받는다** — 조회마다 다른 이름을 준다. 주소처럼 값이 계속 늘어나는 것을
 * 이름에 섞지 말 것: 주소마다 캐시가 따로 생겨 새 주소가 또 통째로 훑는다.
 * 넓게 한 번 읽고 메모리에서 거르는 쪽이 맞다.
 */
export async function getLogsCached<T extends Located>(
  key: string,
  fromBlock: bigint,
  toBlock: bigint,
  fetch: (from: bigint, to: bigint) => Promise<T[]>,
): Promise<T[]> {
  const stored = await loadStored(key);
  /* 시작 블록이 바뀌었으면(재배포) 들고 있던 것을 못 믿는다. 머리가 한참 앞서 있으면 체인이 바뀐 것이다(포크 재시작) */
  const prev = stored && stored.from === fromBlock && stored.head <= toBlock + LOG_MAX_SPAN ? stored : undefined;
  /* 노드마다 머리가 조금씩 다르다 — 뒤처진 노드가 준 머리면 새로 읽을 것이 없다. 전엔 여기서 처음부터 다시 훑었다 */
  if (prev && prev.head >= toBlock) return prev.logs as T[];

  const restart = !prev ? fromBlock : prev.head > fromBlock + REORG_OVERLAP ? prev.head - REORG_OVERLAP + 1n : fromBlock;
  const merged = prev ? (prev.logs as T[]).filter((l) => (l.blockNumber ?? 0n) < restart) : [];
  const seen = new Set(merged.map(locate));
  const add = (logs: T[]) => {
    for (const l of logs) {
      const at = locate(l);
      if (seen.has(at)) continue;
      seen.add(at);
      merged.push(l);
    }
  };

  try {
    await getLogsChunked(restart, toBlock, fetch, (head, got) => {
      add(got);
      /* 여기까지는 다 읽었다 — 다음 배치에서 실패해도 다음 호출은 이 뒤부터 묻는다 */
      logCache.set(key, {from: fromBlock, head, logs: merged});
      storeLater(key);
    });
  } catch (err) {
    storeLater(key, true);
    throw err;
  }
  logCache.set(key, {from: fromBlock, head: toBlock, logs: merged});
  storeLater(key, !prev);
  return merged;
}

/** 도구·테스트용. 다음 호출이 통째로 다시 읽는다 */
export function clearLogCache(key?: string): void {
  if (key === undefined) {
    logCache.clear();
    storeTried.clear();
  } else {
    logCache.delete(key);
    storeTried.delete(key);
  }
}

/* ─────────────────── 레이트리밋 (구간 거절과 다른 병이다) ───────────────────
 *
 * GIWA RPC 는 **누적 요청 수**에 쿼터가 있다. 실측 (2026-09-30):
 *
 *   24초에 162건  → `over rate limit`
 *   3초쯤 쉬면    → 풀린다
 *   동시성 16 으로 64건은 전부 통과  ← 동시성이 아니라 총량 문제다
 *
 * 에스크로 시작 블록부터 보면 528덩이라 쿼터의 3배가 넘는다. 그래서 전체 이력을
 * 훑는 조회(`readJoinedCounts` · `findIdentities`)가 **매번 통째로 실패했다** —
 * 랜딩의 "남은 자리"가 0 으로 굳고 지급 경로가 신원을 못 읽던 것이 이것이다.
 *
 * ⚠️ **레이트리밋에 `fetchSplitting` 을 쓰면 안 된다.** 구간을 반으로 갈라 두 번
 * 묻는 처방이라 요청 수가 늘어난다 — 원인이 요청 수인데 요청을 늘리는 셈이다.
 * 여기서는 **같은 구간을 기다렸다 다시** 묻는다.
 */

const RATE_LIMIT_RETRIES = 5;
/** 첫 대기. 실패할 때마다 두 배로 늘린다 (1 → 2 → 4 → 8 → 16초) */
const RATE_LIMIT_BACKOFF_MS = 1_000;

/** 쿼터를 건드린 시각 + 대기. 이 시각까지는 새 배치를 시작하지 않는다 */
let cooldownUntil = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function coolDown(ms: number): void {
  const until = Date.now() + ms;
  if (until > cooldownUntil) cooldownUntil = until;
}

async function waitOutCooldown(): Promise<void> {
  const left = cooldownUntil - Date.now();
  if (left > 0) await sleep(left);
}

/**
 * 쿼터에 막힌 것인가.
 *
 * viem 이 감싸는 층이 여러 겹이라 코드·상태·문구를 다 본다. 놓치면 `fetchSplitting`
 * 이 쪼개기로 넘어가 부하를 키운다.
 */
function isRateLimited(err: unknown): boolean {
  const e = err as {
    code?: number;
    status?: number;
    details?: string;
    shortMessage?: string;
    message?: string;
  };
  /* GIWA 는 HTTP 429 + `-32016` 로 준다 (2026-09-30 실측). -32005 는 표준 쪽 */
  if (e?.code === -32016 || e?.code === -32005 || e?.status === 429) return true;
  const text = `${e?.details ?? ""} ${e?.shortMessage ?? ""} ${e?.message ?? ""}`.toLowerCase();
  return (
    text.includes("rate limit") ||
    text.includes("too many request") ||
    text.includes("limit exceeded") ||
    text.includes("429")
  );
}

/**
 * 한 덩이가 거절당하면 절반으로 갈라 다시 묻는다.
 *
 * 다 갈라도 안 되면 던진다 — 못 읽은 것을 "없다"로 바꾸지 않는다. 10만에서
 * 여섯 번 갈리면 1562 블록이라, 여기서도 실패하면 범위 문제가 아니다.
 */
const MAX_SPLIT_DEPTH = 6;

async function fetchSplitting<T>(
  from: bigint,
  to: bigint,
  fetch: (from: bigint, to: bigint) => Promise<T[]>,
  depth: number,
): Promise<T[]> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(from, to);
    } catch (err) {
      /*
       * 쿼터에 막힌 것은 쪼개서 풀리지 않는다. 같은 구간을 기다렸다 다시 묻고,
       * 남은 배치도 같이 늦춘다 — 한 덩이만 쉬면 나머지가 곧바로 또 막는다.
       */
      if (isRateLimited(err)) {
        if (attempt >= RATE_LIMIT_RETRIES) throw err;
        const wait = RATE_LIMIT_BACKOFF_MS * 2 ** attempt;
        coolDown(wait);
        await sleep(wait);
        continue;
      }
      if (from >= to || depth >= MAX_SPLIT_DEPTH) throw err;
      const mid = from + (to - from) / 2n;
      const head = await fetchSplitting(from, mid, fetch, depth + 1);
      const tail = await fetchSplitting(mid + 1n, to, fetch, depth + 1);
      return [...head, ...tail];
    }
  }
}

/**
 * 존재하는 캠페인 수. 번호는 0부터 이 값-1까지다.
 *
 * ⚠️ **못 읽으면 던진다. 0으로 바꾸지 않는다** (2026-08-07).
 *
 * 전에는 `catch { return 0 }` 이었다. 그러면 RPC 가 흔들린 것과 컨트랙트에
 * 캠페인이 하나도 없는 것이 같은 값이 되고, 부르는 쪽(`listChainCampaigns`)이
 * 빈 목록을 돌려준다 — 랜딩이 "지금 모집 중인 광고가 없습니다" 로 굳는다.
 *
 * `getStaticProps` 는 이미 예외를 받도록 짜여 있다(`revalidate` 를 10초로
 * 줄여 다시 만든다). 여기서 삼키고 있어서 그 처리가 한 번도 돌지 않았다.
 * 마지막으로 성공한 목록을 들고 있는 건 `lib/server/campaignCache.ts` 다.
 */
export async function readCampaignCount(): Promise<number> {
  if (!CHAIN_ENABLED) return 0;
  const n = await client().readContract({
    address: escrow(),
    abi: ESCROW_ABI,
    functionName: "nextCampaignId",
  });
  return Number(n);
}

/** 존재하는 캠페인 id 전부 — v1 0…n-1 · v2 1,000,000…m-1 */
export async function readCampaignIds(): Promise<number[]> {
  if (!CHAIN_ENABLED) return [];
  const [v1, v2] = await Promise.all([
    readCampaignCount(),
    V2_ENABLED
      ? client()
          .readContract({address: ESCROW_V2_ADDRESS as Address, abi: ESCROW_V2_ABI, functionName: "nextCampaignId"})
          .then(Number)
      : Promise.resolve(V2_FIRST_CAMPAIGN_ID),
  ]);
  return [
    ...Array.from({length: v1}, (_, i) => i),
    ...Array.from({length: Math.max(0, v2 - V2_FIRST_CAMPAIGN_ID)}, (_, i) => V2_FIRST_CAMPAIGN_ID + i),
  ];
}

/**
 * 캠페인 한 건을 항목·자격까지 통째로. **없으면 `null`, 못 읽으면 던진다.**
 *
 * ⚠️ 전에는 `catch { return null }` 이었다. 그러면 없는 번호와 RPC 가 흔들린 것이
 * 같은 값이 되고, 부르는 쪽(`listChainCampaigns`)이 그 캠페인을 그냥 건너뛴다.
 * 2026-09-30 에 GIWA 쿼터가 몰려 15건 읽기가 전부 실패했고, 랜딩이 예외 하나 없이
 * `0건 · ₩0` 으로 떴다 — `campaignCache` 의 마지막 성공본도 못 쓴다. "읽기가
 * 깨졌다"가 예외로 올라와야 그 바닥이 작동한다.
 *
 * 없는 번호는 컨트랙트가 빈 구조체를 주므로 주소가 0인 것으로 가린다.
 */
export async function readChainCampaign(id: number): Promise<ChainCampaign | null> {
  if (!CHAIN_ENABLED) return null;
  const pub = client();
  const c = await campaignTuple(pub, id);
  if (c[0] === "0x0000000000000000000000000000000000000000") return null;

  const termCount = Number(c[4]);
  const [elig, ...rows] = await Promise.all([
    eligibilityTuple(pub, id),
    ...Array.from({length: termCount}, (_, i) => termTuple(pub, id, i)),
  ]);

  return {
    id,
    brand: c[0],
    deadline: Number(c[1]),
    access: Number(c[2]),
    cancelled: c[3],
    token: c[5],
    claimGrace: Number(c[6]),
    disputeWindow: Number(c[7]),
    attestor: c[8],
    rulesHash: c[9],
    fundedRaw: c[10],
    releasedRaw: c[11],
    eligibility: {
      minScore: Number(elig[0]),
      minFollowers: Number(elig[2]),
      category: elig[4],
      platform: elig[5],
    },
    terms: rows.map((t) => ({
      briefHash: t[1],
      unitPriceRaw: t[2],
      maxUnits: Number(t[3]),
      requirePreApproval: t[4],
      budgetRaw: t[5],
      spentRaw: t[6],
      retentionDays: Math.round(Number(t[8]) / 86400),
    })),
  };
}

/**
 * 캠페인 메타 어테스테이션을 전부 읽어 campaignId로 묶는다.
 *
 * 같은 스키마는 누구나 쓸 수 있다 — 남이 아무 제목이나 붙여 둘 수 있으므로
 * 발급자를 여기서 걸러내지 않고 그대로 돌려주고, 캠페인의 brand와 대조하는 건
 * 부르는 쪽이 한다 (`listChainCampaigns`).
 *
 * ⚠️ **못 읽으면 던진다. 빈 Map 으로 바꾸지 않는다** (2026-08-08).
 *
 * 전에는 `catch {}` 로 삼켰다. 그러면 "광고주가 제목을 아직 안 올렸다" 와
 * "우리가 못 읽었다" 가 같은 값이 되고, 부르는 쪽이 캠페인 전부를
 * `metaMissing` 으로 표시한다 — 랜딩의 `openCampaigns` 가 그걸 걸러내므로
 * 첫 화면이 통째로 "지금 모집 중인 광고가 없습니다" 가 된다. 체인에는
 * 어테스테이션이 멀쩡히 있는데도 그랬다.
 *
 * 던지면 `lib/server/campaignCache.ts` 가 마지막으로 성공한 목록을 계속 쓴다.
 */
export async function readCampaignMetas(): Promise<Map<number, {meta: CampaignMeta; attester: Hex}[]>> {
  const out = new Map<number, {meta: CampaignMeta; attester: Hex}[]>();
  if (!CHAIN_ENABLED) return out;
  const pub = client();
  const head = await pub.getBlockNumber();
  const logs = await getLogsCached(
    "eas:campaignMeta",
    CAMPAIGN_META_FROM_BLOCK,
    head,
    (fromBlock, toBlock) =>
      pub.getLogs({
        address: EAS_ADDRESS as Address,
        event: ATTESTED_EVENT,
        args: {schemaUID: CAMPAIGN_META_SCHEMA_UID as Hex},
        fromBlock,
        toBlock,
      }),
  );
  /*
   * 오래된 것부터 넣어서, 같은 캠페인에 여러 번 붙었으면 나중 것이 뒤에 온다.
   *
   * ⚠️ **실패를 `null` 로 삼키지 않는다** (2026-09-30). 전에는 `Promise.all` 로
   * 전부 동시에 날리고 `.catch(() => null)` 로 버렸다. RPC 가 몰린 호출 일부를
   * 거절하면 **그 캠페인만 제목이 없는 것이 되어 목록에서 조용히 사라졌다** —
   * 같은 시각에 같은 방식으로 예치한 네 건 중 하나만 뜨는 식이다. 못 읽은 것을
   * "없다" 로 바꾸지 않는다는 원칙이 여기서만 깨져 있었다.
   *
   * 한 번에 다섯씩만 묻고, 실패하면 한 번 다시 묻는다. 그래도 안 되면 던진다 —
   * `campaignCache` 가 마지막으로 성공한 목록을 계속 쓴다. 제목 없는 캠페인을
   * 보여 주는 것보다 낫다.
   */
  const readOne = async (uid: Hex) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await pub.readContract({
          address: EAS_ADDRESS as Address,
          abi: EAS_META_ABI,
          functionName: "getAttestation",
          args: [uid],
        });
      } catch (err) {
        if (attempt === 1) throw err;
      }
    }
    /* 위에서 반드시 반환하거나 던진다 */
    throw new Error("unreachable");
  };

  const attestations: Awaited<ReturnType<typeof readOne>>[] = [];
  const BATCH = 5;
  for (let i = 0; i < logs.length; i += BATCH) {
    const slice = logs.slice(i, i + BATCH);
    attestations.push(...(await Promise.all(slice.map((l) => readOne(l.args.uid as Hex)))));
  }

  for (const a of attestations) {
    if (!a) continue;
    /* 철회된 선언은 없는 것으로 본다 — 광고주가 제목을 고치는 방법이 이것뿐이다 */
    if (a.revocationTime > 0n) continue;
    const decoded = decodeCampaignMeta(a.data);
    if (!decoded) continue;
    const list = out.get(decoded.campaignId) ?? [];
    list.push({meta: decoded.meta, attester: a.attester});
    out.set(decoded.campaignId, list);
  }
  return out;
}

/**
 * 캠페인 한 건의 메타를, 그 캠페인에 돈을 넣은 주소가 낸 것만.
 *
 * 발급자(attester)가 인덱스된 토픽이라 그 주소로 좁혀서 묻는다 — 전체를 훑지 않는다.
 * `verified`는 **메타의 규칙이 예치할 때 컨트랙트에 고정된 해시와 같은가**다.
 * 이게 false면 규칙이 잠긴 그것과 다르다는 뜻이라, 지급 판정의 근거로 쓸 수 없다.
 *
 * 화면용이다 — 가장 최근 것을 준다 (제목을 고치는 방법이 다시 내는 것이다).
 * ⚠️ 지급 판정에는 `readCampaignMetasFor` 로 **맞는 것**을 고른다. 최근 것만 보면
 * 광고주가 틀린 메타를 하나 더 내서 지급을 막을 수 있다.
 */
export async function readCampaignMetaFor(
  chain: ChainCampaign,
): Promise<{meta: CampaignMeta; verified: boolean} | null> {
  const all = await readCampaignMetasFor(chain);
  const newest = all?.[0];
  return newest ? {meta: newest, verified: metaVerified(newest, chain)} : null;
}

/**
 * 광고주가 이 캠페인에 낸 메타 전부, 최근 것부터. 철회된 것 · 못 읽는 것은 뺀다.
 * 못 읽으면 null — 빈 배열(낸 적 없음)과 구분한다.
 */
export async function readCampaignMetasFor(
  chain: ChainCampaign,
  src: CampaignSources = {},
): Promise<CampaignMeta[] | null> {
  if (!CHAIN_ENABLED) return null;
  /*
   * 짧게 들고 있는다. 지급 · 참여 · 진행 조회가 같은 캠페인 메타를 몇 초 사이에 여러 번
   * 묻는다 — 매번 전체 구간을 훑으면 GIWA 쿼터(24초에 162건)를 먼저 넘긴다 (M3 코드 리뷰 H3).
   * 키는 캠페인 번호다 — 늘어나는 값(주소)을 키에 섞지 않는다.
   */
  const key = `${chain.id}:${chain.brand.toLowerCase()}`;
  const hit = metaMemo.get(key);
  if (hit && Date.now() - hit.at < META_TTL) return hit.metas;
  const pending = metaInFlight.get(key);
  if (pending) return pending;
  /*
   * 색인기 먼저. 못 읽었거나(null) 이 캠페인 것이 아직 없으면(방금 예치 · 다음 틱 전) 체인을 읽는다 —
   * 빈 목록을 믿으면 막 연 시즌의 첫 청구가 `brief_missing` 이 된다.
   */
  const p = (src.metas ? metasFromAll(chain, src.metas).then((m) => (m && m.length > 0 ? m : readCampaignMetasUncached(chain, m !== null))) : readCampaignMetasUncached(chain))
    .then((metas) => {
      /*
       * 빈 목록은 들고 있지 않는다. 시즌을 막 열면 메타 tx 직후 몇 초는 색인기 · 뒤처진 노드가 "없음" 을 준다 —
       * 그걸 30초 들고 있으면 그동안의 청구가 전부 `wrong_template` 이 되고, 그 사이 참여한 사람은 참여 보상을
       * 영영 못 받는다 (2026-10-11 실체인 QA 에서 실제로 났다).
       */
      if (metas && metas.length > 0) metaMemo.set(key, {at: Date.now(), metas});
      return metas ?? metaMemo.get(key)?.metas ?? null;
    })
    .finally(() => metaInFlight.delete(key));
  metaInFlight.set(key, p);
  return p;
}

const META_TTL = 30_000;
const metaMemo = new Map<string, {at: number; metas: CampaignMeta[]}>();
const metaInFlight = new Map<string, Promise<CampaignMeta[] | null>>();

/**
 * 색인 서버가 준 **전체 메타 묶음**에서 이 캠페인 것만 골라낸다.
 *
 * ⚠️ RPC 판(`readCampaignMetasUncached`)은 호출마다 `CAMPAIGN_META_FROM_BLOCK`
 * 부터 머리까지 훑는다 — 2026-10-07 기준 **69덩이**이고, 캠페인별 60초 메모만
 * 있어서 지급·미션 조회가 쿼터를 크게 먹는다. 전체를 한 번 받아 메모리에서 고르면
 * 요청 한 건이다. "전체를 훑지 않으려고 발급자로 좁힌다" 던 이유가 사라졌다.
 *
 * 순서·필터를 RPC 판과 똑같이 맞춘다 — **최근 것부터**, 이 캠페인에 돈을 넣은
 * 주소가 낸 것만. 지급 판정이 "맞는 메타" 를 이 순서로 찾는다.
 */
async function metasFromAll(
  chain: ChainCampaign,
  metas: NonNullable<CampaignSources["metas"]>,
): Promise<CampaignMeta[] | null> {
  try {
    const all = await metas();
    const brand = chain.brand.toLowerCase();
    return (all.get(chain.id) ?? [])
      .filter((m) => m.attester.toLowerCase() === brand)
      .map((m) => m.meta)
      .reverse();
  } catch {
    /* 못 읽으면 null. 빈 배열(낸 적 없음)과 구분한다 — RPC 판과 같다 */
    return null;
  }
}

/**
 * 색인기에 메타가 아직 없을 때 체인을 훑는 폭. 그런 메타는 **방금** 낸 것뿐이다 — 색인기가 30초마다 따라온다.
 * 처음부터 훑으면 덩이가 수백 개라, 시즌을 연 직후 청구마다 그걸 반복해 쿼터를 혼자 먹었다
 * (2026-10-11 서버 실측: 1분에 eth_getLogs 108번).
 */
const RECENT_META_SPAN = 5_000n;

async function readCampaignMetasUncached(chain: ChainCampaign, recentOnly = false): Promise<CampaignMeta[] | null> {
  const pub = client();
  try {
    const head = await pub.getBlockNumber();
    const from = recentOnly && head - RECENT_META_SPAN > CAMPAIGN_META_FROM_BLOCK ? head - RECENT_META_SPAN : CAMPAIGN_META_FROM_BLOCK;
    const logs = await getLogsChunked(from, head, (fromBlock, toBlock) =>
      pub.getLogs({
        address: EAS_ADDRESS as Address,
        event: ATTESTED_EVENT,
        args: {schemaUID: CAMPAIGN_META_SCHEMA_UID as Hex, attester: chain.brand},
        fromBlock,
        toBlock,
      }),
    );
    const out: CampaignMeta[] = [];
    for (const log of logs.reverse()) {
      const a = await pub
        .readContract({
          address: EAS_ADDRESS as Address,
          abi: EAS_META_ABI,
          functionName: "getAttestation",
          args: [log.args.uid as Hex],
        })
        .catch(() => null);
      if (!a || a.revocationTime > 0n) continue;
      const decoded = decodeCampaignMeta(a.data);
      if (!decoded || decoded.campaignId !== chain.id) continue;
      out.push(decoded.meta);
    }
    return out;
  } catch {
    /* 못 읽으면 null. 지어내지 않는다 */
    return null;
  }
}

export interface ChainListed {
  campaign: Campaign;
  /** 제목·규칙을 광고주가 아직 안 올렸다 — 금액과 조건만 체인에 있다 */
  metaMissing: boolean;
  /** 어테스터가 우리가 아니다 — 성과를 채워도 우리가 지급을 못 부른다 */
  foreignAttestor: boolean;
}

/**
 * 캠페인별 참여 인원 — `Joined` 로그를 세서 만든다.
 *
 * 남은 자리를 화면에 적으려면 이 수가 필요하다. 컨트랙트에 카운터가 없어서
 * (`joined(id, who)` 는 한 사람이 들어왔는지만 안다) 이벤트를 세는 게 유일한 방법이다.
 *
 * ⚠️ **못 읽었으면 `null` 이다. 빈 Map 이 아니다** (2026-08-07).
 *
 * 전에는 실패해도 빈 Map 을 돌려주고 "부르는 쪽이 모른다와 0명을 구분한다" 고
 * 적어 두었는데, 구분할 방법이 없었다 — 로그에 안 잡힌 캠페인은 성공했을 때도
 * `get()` 이 `undefined` 다. 그래서 **아무도 참여하지 않은 새 캠페인이
 * "남은 자리 0"** 으로 떴다. 자리가 다 찬 것처럼 보이는 쪽이라 제일 나쁘다.
 * 라이브의 #5(30자리)·#6(20자리)이 그 상태였다.
 *
 * 이제 Map 이 오면 **읽기가 성공한 것**이고, 항목이 없는 캠페인은 참여 0명이다.
 *
 * ⚠️ **시작 블록이 `CAMPAIGN_META_FROM_BLOCK` 이다. 에스크로 배포 블록이 아니다**
 * (2026-09-30). 거기서부터 보면 528덩이라 찬 스캔이 50초고, `next build` 의 정적
 * 생성 한도(60초)를 넘겨 랜딩 생성이 재시도로 넘어갔다 — 배포가 통째로 위태로워진다.
 *
 * 줄여도 되는 근거: **그 블록보다 앞에 예치된 캠페인은 이미 화면에 못 뜬다.** 제목을
 * 찾는 `readCampaignMetas` 가 같은 블록부터 보기 때문에 `metaMissing` 이 된다.
 * 참여 인원을 못 세도 보여 줄 캠페인이 아니다 — 두 값이 같은 블록을 쓰는 한 어긋나지
 * 않는다. **그래서 한쪽만 옮기지 말 것.**
 */
export async function readJoinedCounts(): Promise<Map<number, number> | null> {
  const out = new Map<number, number>();
  if (!CHAIN_ENABLED) return null;
  const pub = client();
  try {
    const head = await pub.getBlockNumber();
    const logs = await getLogsCached(
      "escrow:joined",
      /* ⚠️ 메타와 같은 블록이다. 위 머리말의 이유 — 한쪽만 옮기면 자리 수가 틀어진다 */
      CAMPAIGN_META_FROM_BLOCK,
      head,
      (fromBlock, toBlock) =>
        pub.getLogs({
          address: escrow(),
          event: JOINED_EVENT,
          fromBlock,
          toBlock,
        }),
    );
    /* v2 참여도 같은 이벤트다. id 대역이 안 겹쳐서 한 Map 에 같이 센다 */
    const v2logs = V2_ENABLED
      ? await getLogsCached("escrow-v2:joined", ESCROW_V2_FROM_BLOCK, head, (fromBlock, toBlock) =>
          pub.getLogs({address: ESCROW_V2_ADDRESS as Address, event: JOINED_EVENT, fromBlock, toBlock}),
        )
      : [];
    /* 같은 사람이 두 번 들어올 수는 없다 (컨트랙트가 막는다). 로그 수가 곧 인원이다 */
    for (const l of [...logs, ...v2logs]) {
      const id = Number(l.args.campaignId);
      out.set(id, (out.get(id) ?? 0) + 1);
    }
  } catch {
    /* 못 읽었다. 0명과 섞이지 않게 아예 모른다고 돌려준다 */
    return null;
  }
  return out;
}

/**
 * 체인에 있는 캠페인 전부.
 *
 * 메타가 없거나 광고주가 아닌 사람이 붙인 것뿐이면 `metaMissing`으로 표시한다.
 * 제목을 지어내지 않는다 (UX.md §8.1).
 *
 * ⚠️ **갱신 한 번에 `eth_call` 이 캠페인 수 × 4쯤 나간다** (캠페인 본체 + 자격 +
 * 항목들). 지금 15건이라 60여 건이고, `campaignCache` TTL 이 20초라 분당 180건쯤
 * 된다 — GIWA 쿼터(24초에 162건)와 같은 자리수다. 캠페인이 늘면 여기가 먼저 막힌다.
 * 닫힌 캠페인은 화면에 못 뜨니 다시 읽을 이유가 없다 — 줄일 여지가 거기 있다.
 */
/**
 * 캠페인 본문을 몇 건씩 읽을지. 한 건이 `campaigns` + `eligibility` + 항목 수만큼
 * 이므로 실제 요청 수는 이것의 네 배쯤이다.
 */
const CAMPAIGN_BATCH = 4;

/**
 * 캠페인 본문을 **끊어서** 읽는다.
 *
 * ⚠️ 전에는 전부 한꺼번에 `Promise.all` 이었다. 그래도 괜찮았던 이유는 같은
 * 함수가 로그 조회(메타·참여)를 같이 기다렸고 그쪽에 쿼터 대기가 들어 있어서,
 * 우연히 호출이 퍼졌기 때문이다. 로그 조회를 색인 서버로 옮기자 그 간격이
 * 사라지고 **`eth_call` 60여 건이 한 묶음으로 나갔다** — GIWA 쿼터(24초에 162건)를
 * 그것만으로 치고, 배포 직후 첫 호출이 `RPC Request failed` 로 떨어졌다
 * (2026-10-07 `/api/campaigns`). 빨라진 대신 몰린 것이다.
 *
 * 쪼개도 전체 시간은 거의 그대로다 — 요청 수는 같고 왕복만 겹쳐 간다.
 */
export async function readCampaignsBatched(all: number[]): Promise<(ChainCampaign | null)[]> {
  const out: (ChainCampaign | null)[] = [];
  for (let i = 0; i < all.length; i += CAMPAIGN_BATCH) {
    const ids = all.slice(i, i + CAMPAIGN_BATCH);
    out.push(...(await Promise.all(ids.map((id) => readChainCampaign(id)))));
  }
  return out;
}

/**
 * 메타·참여 인원을 어디서 읽을지. **서버는 색인 서버에서 읽는다** — 이 둘이
 * 로그 전 구간을 훑는 부분이고, 첫 읽기 19.3초의 대부분이다 (2026-10-07 실측).
 *
 * ⚠️ **주입으로 받는다. 여기서 `lib/server/*` 를 들여오지 않는다.** 이 모듈은
 * 브라우저 번들에도 들어간다 — 서버 전용 모듈을 들여오면 그게 같이 실려 간다.
 * 넣는 쪽은 `lib/server/campaignCache.ts` 다.
 */
export interface CampaignSources {
  metas?: () => Promise<Map<number, {meta: CampaignMeta; attester: Hex}[]>>;
  /** `null` = 못 읽었다. 0명과 섞지 않는다 */
  joined?: () => Promise<Map<number, number> | null>;
  /**
   * 캠페인 본문(`campaigns` · `terms` · `eligibility`). 서버는 색인기의 장면을 쓴다 — 없으면 RPC 로 한 건씩.
   * 받은 id 순서대로 돌려준다. 없는 번호는 `null`.
   */
  chains?: (ids: number[]) => Promise<(ChainCampaign | null)[]>;
  /** 캠페인 번호 목록. 서버는 색인기의 장면에서 꺼낸다 — 없으면 RPC `nextCampaignId` 둘 */
  ids?: () => Promise<number[]>;
}

export async function listChainCampaigns(src: CampaignSources = {}): Promise<ChainListed[]> {
  const ids = await (src.ids ?? readCampaignIds)();
  if (ids.length === 0) return [];

  const [chains, metas, joined] = await Promise.all([
    (src.chains ?? readCampaignsBatched)(ids),
    (src.metas ?? readCampaignMetas)(),
    (src.joined ?? readJoinedCounts)(),
  ]);

  const out: ChainListed[] = [];
  for (const chain of chains) {
    if (!chain) continue;
    /* 이 캠페인에 돈을 넣은 주소가 붙인 것만 인정한다 */
    const mine = (metas.get(chain.id) ?? []).filter(
      (m) => m.attester.toLowerCase() === chain.brand.toLowerCase(),
    );
    const meta = mine.at(-1)?.meta;
    /*
     * 어테스터가 설정돼 있지 않으면 판단할 근거가 없다. 그때는 걸러내지 않는다 —
     * 설정 하나 빠진 것 때문에 목록이 통째로 비는 게 더 나쁘다.
     */
    const foreignAttestor =
      !!ATTESTOR_ADDRESS && chain.attestor.toLowerCase() !== ATTESTOR_ADDRESS.toLowerCase();
    out.push({
      campaign: {
        ...campaignFromChain(chain, meta ?? placeholderMeta(chain)),
        /* Map 이 왔으면 읽기가 됐다는 뜻이라, 없는 캠페인은 0명이다 */
        joined: joined ? (joined.get(chain.id) ?? 0) : undefined,
      },
      metaMissing: !meta,
      foreignAttestor,
    });
  }
  return out;
}

/**
 * 메타가 없는 캠페인용 껍데기.
 *
 * 제목 자리를 비워 두고 화면이 "정보 미공개"로 그리게 한다. 18자리 토큰이라고
 * 단정하는 것 외에 지어내는 값은 없다 — 금액은 체인 값을 그대로 쓴다.
 */
function placeholderMeta(chain: ChainCampaign): CampaignMeta {
  /*
   * 개설 시점을 모른다 (마감만 체인에 있다). 남은 기간을 그대로 모집 기간으로 두면
   * 개설이 지금이 되어 "며칠 남았나"가 맞게 나온다. 0을 두면 개설이 마감일이 돼서
   * 경과 일수가 음수가 된다.
   */
  const left = Math.max(0, Math.ceil((chain.deadline * 1000 - Date.now()) / 86_400_000));
  return {
    v: 1,
    title: "",
    brand: "",
    product: "",
    goalId: "",
    seats: 0,
    discountCode: "",
    token: "",
    tokenRate: 1,
    tokenDecimals: 18,
    deadlineDays: left,
    eligibility: {
      minTemp: chain.eligibility.minScore / 10,
      minFollowers: chain.eligibility.minFollowers,
      category: "",
      platform: "",
    },
    rules: [],
    terms: [],
  };
}

/* ─────────────────────────────── 쓰기 ─────────────────────────────── */

/**
 * 예치 트랜잭션 영수증에서 온체인 campaignId를 뽑는다.
 * 이게 없으면 이후 어떤 읽기도 붙일 수 없다.
 */
export async function readCampaignId(txHash: string): Promise<number | null> {
  if (!CHAIN_ENABLED) return null;
  try {
    const receipt = await client().waitForTransactionReceipt({hash: txHash as Hex});
    const logs = parseEventLogs({abi: ESCROW_ABI, eventName: "CampaignCreated", logs: receipt.logs});
    const first = logs[0];
    if (first) return Number(first.args.campaignId);
    /* v2 이벤트는 칸이 더 많아 서명이 다르다 */
    const v2 = parseEventLogs({abi: ESCROW_V2_CREATED, eventName: "CampaignCreated", logs: receipt.logs})[0];
    return v2 ? Number(v2.args.campaignId) : null;
  } catch {
    return null;
  }
}

export interface TxResult {
  txHash?: string;
  error?: string;
}

async function send(
  provider: EthereumProvider,
  account: string,
  data: Hex,
): Promise<TxResult> {
  try {
    const txHash = (await provider.request({
      method: "eth_sendTransaction",
      params: [{from: account, to: escrow(), data}],
    })) as string;
    return {txHash};
  } catch (err) {
    const message = (err as {message?: string})?.message ?? "the transaction failed";
    return {error: message.slice(0, 160)};
  }
}

/**
 * 캠페인 참여.
 *
 * 참여자는 `credentialUid` 어테스테이션의 recipient로 정해진다 — 보내는 사람이 아니다.
 * 그래서 크리에이터 대신 우리가 대신 내줄 수 있다(§6: 크리에이터 화면에 지갑이 없다).
 * 크리에이터가 직접 서명하게 하려면 그 사람의 지갑을 여기 넘기면 된다.
 */
export function joinCampaign(
  provider: EthereumProvider,
  account: string,
  campaignId: number,
  credentialUid: string,
) {
  return send(
    provider,
    account,
    encodeFunctionData({
      abi: ESCROW_ABI,
      functionName: "joinCampaign",
      args: [BigInt(campaignId), credentialUid as Hex],
    }),
  );
}

/*
 * 크리에이터가 자기 키로 직접 청구하는 `claimPayout`은 지웠다 (2026-08-05).
 * 아무 데서도 부르지 않았고 한 번도 돌려 본 적이 없다. 지금 지급은 서버가
 * 대신 부른다 — `pay()`가 permissionless라 누가 보내든 돈은 어테스테이션의
 * recipient로 간다 (`lib/server/attestor.ts`). 직접 청구를 열려면 그때
 * 다시 쓰는 편이 낫다. 안 도는 코드를 "이미 된다"의 근거로 두지 않는다.
 */
