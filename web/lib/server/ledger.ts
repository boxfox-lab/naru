import {createPublicClient, decodeAbiParameters, keccak256, parseAbi, parseAbiItem, toHex, type Address, type Hex} from "viem";
import {
  ATTESTOR_ADDRESS,
  EAS_ADDRESS,
  ESCROW_ADDRESS,
  ESCROW_V2_FROM_BLOCK,
  GIWA_SEPOLIA,
  PERF_V2_SCHEMA_UID,
  isAddress,
  isV2,
} from "@/lib/chain";
import {RETIRED_CAMPAIGN_IDS} from "@/lib/chain";
import {getLogsCached, readUnitsClaimed, readWorkUsed} from "@/lib/chain/onchain";
import {fetchAttestations, INDEXER_ENABLED, type AttestationRow} from "./indexer";
import {readChainCampaign} from "./chainCampaign";
import {rpcTransport} from "@/lib/chain/rpc";
import {payExisting} from "./attestor";

/**
 * 우리가 낸 성과 어테스테이션의 장부 (PROJECT-PAGES.md §4.3 · §4.4).
 *
 * DB 를 두지 않는다. 필요한 기록은 체인에 이미 있다:
 * - **지급 실패** — 발급은 됐는데 `usedAttestation` 이 false 인 것. 그걸로 `pay()` 만 다시 부른다
 * - **어느 글로 받았나** — 게시 유지 보너스가 "이 사람이 이 글로 기준 미션을 받았다" 를 확인한다
 *   (`postIdHash`). 화면이 글 주소를 잃어도 다른 글로는 청구가 안 된다
 *
 * ⚠️ 로그는 **넓게 한 번** 읽고 메모리에서 거른다. 캐시 이름에 주소를 섞으면 처음 오는
 * 사람마다 전체 이력을 다시 문다 (`CLAUDE.md` 함정 · `identity.ts` 와 같은 이유).
 */

const RPC = (process.env.NEXT_PUBLIC_GIWA_RPC ?? "").trim() || GIWA_SEPOLIA.rpc;
const SOCIAL_SCHEMA = (process.env.SOCIAL_SCHEMA_UID ?? process.env.NEXT_PUBLIC_SOCIAL_SCHEMA_UID ?? "").trim();

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;

const ATTESTED_EVENT = parseAbiItem(
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
);
const EAS_READ_ABI = parseAbi([
  "struct Attestation { bytes32 uid; bytes32 schema; uint64 time; uint64 expirationTime; uint64 revocationTime; bytes32 refUID; address recipient; address attester; bool revocable; bytes data; }",
  "function getAttestation(bytes32 uid) view returns (Attestation)",
]);
const ESCROW_READ_ABI = parseAbi(["function usedAttestation(bytes32) view returns (bool)"]);

/** `lib/server/attestor.ts` 의 성과 어테스테이션 칸과 같다 */
const PERF_FIELDS = [
  {type: "uint256"}, // campaignId
  {type: "uint256"}, // termId
  {type: "uint256"}, // units
  {type: "bytes32"}, // snapshotHash
  {type: "bytes32"}, // conditionHash
  {type: "uint256"}, // observedValue
  {type: "uint8"}, //   sourceKind
  {type: "bytes32"}, // postIdHash
  {type: "uint64"}, //  observedAt
] as const;

export interface PerfAttestation {
  uid: Hex;
  recipient: Address;
  campaignId: number;
  termId: number;
  units: number;
  postIdHash: Hex;
  /** 초대 보상이면 피초대자가 받은 기준 어테스테이션 (`payReferral`). 그 외엔 0 */
  refUID: Hex;
  /** 발급 시각 (초) */
  time: number;
  revoked: boolean;
  /** v2 적립 증명 — 발급이 곧 적립이라 "지급 대기" 가 없다. `postIdHash` 자리에 workId 가 들어 있다 */
  v2?: boolean;
}

/**
 * 같은 일의 열쇠 문자열 — 어테스테이션의 `postIdHash`(v1) · `workId`(v2) 는 둘 다 `keccak256(toHex(이 문자열))` 이다.
 * v1 은 글 id 그대로였고, v2 는 **캠페인 안에서 한 번**이라 미션마다 접두사를 붙인다 (트윗과 게시 유지가 같은 글이다).
 */
export function postWorkKey(campaignId: number, template: string | undefined, postId: string): string {
  if (!isV2(campaignId)) return postId;
  return `${template === "keep_post" ? "keep" : "post"}:${postId}`;
}

/**
 * 장부는 이 블록부터 읽는다 — 미션 캠페인은 전부 이 뒤에 생겼다 (M1 배포 · 2026-10-05).
 *
 * 에스크로 시작 블록부터 훑으면 첫 읽기가 528덩이라 GIWA 쿼터(24초에 162건)를 혼자 다 먹고, 그동안
 * 진행 조회 · 지급의 다른 읽기가 전부 거절된다 (2026-10-06 실배포에서 실측). 장부가 쓰이는 곳(재지급 ·
 * 유지 보너스 · 초대 중복)은 전부 미션 항목만 본다 — 그 앞의 어테스테이션은 필요 없다.
 */
const LEDGER_FROM_BLOCK = BigInt(process.env.NEXT_PUBLIC_LEDGER_FROM_BLOCK || "37840000");

export function ledgerReady(): boolean {
  return isAddress(ATTESTOR_ADDRESS) && isAddress(ESCROW_ADDRESS) && /^0x[0-9a-fA-F]{64}$/.test(SOCIAL_SCHEMA);
}

/** 어테스테이션은 바뀌지 않는다 (철회 표시만 빼고). uid 로 한 번만 읽는다 */
const memo = new Map<string, PerfAttestation | null>();

const pub = () => createPublicClient({chain, transport: rpcTransport(RPC)});

/** 게시물 id → 어테스테이션의 `postIdHash`. 발급 쪽(`attestor.ts`)과 같은 계산이어야 한다 */
export const postIdHash = (postId: string): Hex => keccak256(toHex(postId));

/** v2 적립 증명의 칸 (`CampaignEscrowV2` 데이터 규약) — 4번째가 workId */
const PERF_V2_FIELDS = [
  {type: "uint256"},
  {type: "uint256"},
  {type: "uint256"},
  {type: "bytes32"}, // workId
  {type: "bytes32"},
  {type: "bytes32"},
  {type: "uint256"},
  {type: "uint8"},
  {type: "uint64"},
] as const;

/** v2 증명은 발급 = 적립이다. 지급 여부를 에스크로에 물을 필요가 없다 */
const v2Uids = new Set<string>();

/** 우리가 낸 성과 어테스테이션 전부 (v1 성과 + v2 적립). 못 읽으면 던진다 */
export async function readPerfAttestations(): Promise<PerfAttestation[]> {
  if (!ledgerReady()) return [];
  /*
   * 색인기가 있으면 거기서 한 번에 받는다 — 전에는 새 어테스테이션마다 `getAttestation` 을 한 번씩 물었고,
   * 청소(`sweepOrphans`)가 5분마다 이걸 부른다. 못 받으면(백필 중 · 장애) 전처럼 체인을 읽는다.
   */
  if (INDEXER_ENABLED) {
    try {
      return await perfFromIndexer();
    } catch {
      /* 아래 RPC 경로 */
    }
  }
  const client = pub();
  const head = await client.getBlockNumber();
  const v2logs = await getLogsCached("eas:perf-v2", ESCROW_V2_FROM_BLOCK, head, (fromBlock, toBlock) =>
    client.getLogs({
      address: EAS_ADDRESS as Address,
      event: ATTESTED_EVENT,
      args: {schemaUID: PERF_V2_SCHEMA_UID as Hex, attester: ATTESTOR_ADDRESS as Address},
      fromBlock,
      toBlock,
    }),
  );
  const v2: PerfAttestation[] = [];
  for (const log of v2logs) {
    const uid = log.args.uid as Hex;
    v2Uids.add(uid);
    if (!memo.has(uid)) memo.set(uid, await readOne(client, uid, true));
    const a = memo.get(uid);
    if (a) v2.push(a);
  }
  const logs = await getLogsCached("eas:social", LEDGER_FROM_BLOCK, head, (fromBlock, toBlock) =>
    client.getLogs({
      address: EAS_ADDRESS as Address,
      event: ATTESTED_EVENT,
      args: {schemaUID: SOCIAL_SCHEMA as Hex, attester: ATTESTOR_ADDRESS as Address},
      fromBlock,
      toBlock,
    }),
  );
  const out: PerfAttestation[] = [];
  for (const log of logs) {
    const uid = log.args.uid as Hex;
    if (!memo.has(uid)) memo.set(uid, await readOne(client, uid));
    const a = memo.get(uid);
    if (a) out.push(a);
  }
  return [...out, ...v2];
}

async function readOne(client: ReturnType<typeof pub>, uid: Hex, isV2Perf = false): Promise<PerfAttestation | null> {
  const a = await client.readContract({address: EAS_ADDRESS as Address, abi: EAS_READ_ABI, functionName: "getAttestation", args: [uid]});
  return decodePerf(uid, a, isV2Perf);
}

/** 어테스테이션 본문 → 성과 한 건. 체인에서 읽었든 색인기에서 받았든 같은 해독을 탄다 */
function decodePerf(
  uid: Hex,
  a: {recipient: Address; refUID: Hex; time: bigint; revocationTime: bigint; data: Hex},
  isV2Perf: boolean,
): PerfAttestation | null {
  if (isV2Perf) {
    try {
      const [campaignId, termId, units, workId] = decodeAbiParameters(PERF_V2_FIELDS, a.data);
      return {
        uid,
        recipient: a.recipient,
        campaignId: Number(campaignId),
        termId: Number(termId),
        units: Number(units),
        postIdHash: workId as Hex,
        refUID: a.refUID,
        time: Number(a.time),
        revoked: false,
        v2: true,
      };
    } catch {
      return null;
    }
  }
  try {
    const [campaignId, termId, units, , , , , postId] = decodeAbiParameters(PERF_FIELDS, a.data);
    return {
      uid,
      recipient: a.recipient,
      campaignId: Number(campaignId),
      termId: Number(termId),
      units: Number(units),
      postIdHash: postId as Hex,
      refUID: a.refUID,
      time: Number(a.time),
      revoked: a.revocationTime > 0n,
    };
  } catch {
    return null;
  }
}

/** 지급된 것은 되돌아가지 않는다 — 한 번 true 면 다시 묻지 않는다 (청소가 5분마다 전부 훑는다) */
const usedMemo = new Set<string>();

export async function isUsed(uid: Hex): Promise<boolean> {
  if (usedMemo.has(uid) || v2Uids.has(uid)) return true;
  const used = await pub().readContract({address: ESCROW_ADDRESS as Address, abi: ESCROW_READ_ABI, functionName: "usedAttestation", args: [uid]});
  if (used) usedMemo.add(uid);
  return used;
}

/**
 * 모든 사람의 지급 실패분을 다시 지급한다 — 서버가 주기적으로 부른다 (`instrumentation.ts`).
 *
 * 전에는 `payOrphans` 를 **그 사람이 다시 청구할 때만** 불렀다. 초대 보상처럼 받는 사람이 청구하지
 * 않는 지급은, 발급 뒤 `pay()` 만 실패하면 그 사람이 다른 미션을 하러 올 때까지 안 나갔다.
 * 중복은 걱정하지 않아도 된다: 같은 어테스테이션은 컨트랙트가 한 번만 받는다(`AttestationReused`).
 */
export async function sweepOrphans(): Promise<number> {
  if (!ledgerReady()) return 0;
  const recipients = new Set<Address>();
  for (const a of await readPerfAttestations()) {
    if (a.revoked || dead.has(a.uid)) continue;
    /* 내린 v1 캠페인은 새로 지급하지 않는다 (`termUnpayable`) — 5분마다 그 어테스테이션들을 체인에 묻지 않는다 */
    if (RETIRED_CAMPAIGN_IDS.has(a.campaignId)) continue;
    if (await isUsed(a.uid)) continue;
    recipients.add(a.recipient);
  }
  let paid = 0;
  for (const r of recipients) paid += (await payOrphans(r)).length;
  return paid;
}

/** 다시 불러도 안 되는 실패 — 같은 어테스테이션으로 다시 부르지 않는다 (M3 코드 리뷰 M6) */
const PERMANENT = ["UnitCapReached", "WrongSchema", "ClaimWindowClosed", "CampaignCancelled", "AttestationReused", "AttestationRevoked", "ScopeMismatch", "UnknownTerm"];
const dead = new Set<string>();
/** 사람마다 마지막으로 장부를 훑은 시각. 요청마다 훑으면 RPC 쿼터를 먹는다 (M3 코드 리뷰 H3) */
const lastSweep = new Map<string, number>();
const SWEEP_EVERY_MS = 5 * 60_000;

/**
 * 이 사람의 지급 실패분을 다시 지급한다. 성공한 tx 들을 돌려준다.
 *
 * 청구 입구(`/api/payout` · `/api/join`)가 입력을 다 확인한 뒤 부른다 — 사람이 다시 오면 지난번에
 * 못 받은 몫부터 받는다. 실패는 삼킨다: 이번 청구를 막지 않는다.
 *
 * ⚠️ **미션 항목만 다시 지급한다.** 옛 캠페인 #3~#6 은 체인의 1인 상한이 캠페인 전체 상한으로
 * 잘못 들어가 있어서 서버가 상한을 지킨다 (`payout.ts`). 거기서 발급만 된 옛 어테스테이션을
 * 다시 지급하면 한 사람이 두 번 받는다 (M3 코드 리뷰 H1). 미션 항목은 체인 상한이 1인 상한이다
 * (`fund.ts` 가 `perPerson` 을 넣는다) — 그래도 남은 건수를 먼저 잰다.
 */
export async function payOrphans(recipient: Address): Promise<Hex[]> {
  if (!ledgerReady()) return [];
  const who = recipient.toLowerCase();
  if (Date.now() - (lastSweep.get(who) ?? 0) < SWEEP_EVERY_MS) return [];
  lastSweep.set(who, Date.now());

  let all: PerfAttestation[];
  try {
    all = await readPerfAttestations();
  } catch {
    return [];
  }
  const mine = all.filter((a) => !a.revoked && !dead.has(a.uid) && a.recipient.toLowerCase() === who);
  const chains = new Map<number, Awaited<ReturnType<typeof readChainCampaign>>>();
  const paid: Hex[] = [];
  for (const a of mine) {
    try {
      if (await isUsed(a.uid)) continue;
      if (!chains.has(a.campaignId)) chains.set(a.campaignId, await readChainCampaign(a.campaignId));
      const chain = chains.get(a.campaignId);
      const term = chain?.terms[a.termId];
      if (!chain || !term) continue;
      /* 미션 항목은 항목 해시가 캠페인 해시와 다르다 (`missionsRootHash`). 옛 항목은 같다 */
      if (term.briefHash.toLowerCase() === chain.rulesHash.toLowerCase()) continue;
      if (chain.cancelled || Date.now() / 1000 > chain.deadline + chain.claimGrace) {
        dead.add(a.uid);
        continue;
      }
      /*
       * 같은 미션(항목 해시가 같다)에 같은 근거로 이미 **지급된** 것이 있으면 이건 중복 발급이다 — 버린다.
       * 초대 항목 묶음(상한 10 → 무제한, 2번 · 5번)은 미션이 같아 해시가 같다. 무제한 항목에는 체인 상한이
       * 없어서, 이걸 안 보면 경합으로 두 번 발급된 초대의 나머지 하나를 여기서 지급한다 (리뷰 M2).
       */
      if (await duplicateOfPaid(a, chain, all)) {
        dead.add(a.uid);
        continue;
      }
      const claimed = await readUnitsClaimed(a.campaignId, a.termId, recipient);
      if (claimed === null) continue;
      /* 상한 0 은 무제한이다 (컨트랙트 `maxUnitsPerInfluencer`) — 0 과 비교하면 전부 버린다 */
      if (term.maxUnits !== 0 && claimed + a.units > term.maxUnits) {
        dead.add(a.uid);
        continue;
      }
      paid.push(await payExisting(a.campaignId, a.termId, a.uid));
    } catch (err) {
      const message = (err as Error)?.message ?? "";
      if (PERMANENT.some((name) => message.includes(name))) dead.add(a.uid);
    }
  }
  return paid;
}

/**
 * 이 사람이 이 글로 이 항목을 **받았는가** — 받았으면 그 어테스테이션 (발급 시각 포함).
 * 게시 유지 보너스의 근거다. 발급만 되고 지급이 안 된 것은 받은 것이 아니다.
 */
export async function findPaidPost(
  recipient: Address,
  campaignId: number,
  termId: number,
  postId: string,
  /** 그 항목의 미션 템플릿 — v2 는 열쇠 접두사가 미션마다 다르다 (`postWorkKey`) */
  template?: string,
): Promise<PerfAttestation | null> {
  const want = postIdHash(postWorkKey(campaignId, template, postId)).toLowerCase();
  for (const a of await readPerfAttestations()) {
    if (a.revoked || a.campaignId !== campaignId || a.termId !== termId) continue;
    if (a.recipient.toLowerCase() !== recipient.toLowerCase() || a.postIdHash.toLowerCase() !== want) continue;
    if (await isUsed(a.uid)) return a;
  }
  return null;
}

/**
 * 이 근거(`postIdHash`)로 이 항목들 중 하나에 이미 발급했는가 — 초대처럼 서버가 알아서 주는 지급의 중복 방지.
 * 항목을 **여럿** 받는다: 같은 기준의 초대 항목이 둘 이상이면(상한 10 → 무제한) 한쪽만 보면 같은 글로 두 번 나간다.
 */
export async function alreadyAttested(campaignId: number, termIds: number | number[], evidence: string): Promise<boolean> {
  /* v2 는 체인이 캠페인 안에서 한 번만 받는다 — 장부를 볼 필요 없이 그 값을 그대로 묻는다 */
  if (isV2(campaignId)) return readWorkUsed(campaignId, postIdHash(evidence));
  const want = postIdHash(evidence).toLowerCase();
  const ids = new Set(Array.isArray(termIds) ? termIds : [termIds]);
  /*
   * 죽은 발급(다시 불러도 안 되는 실패 — 상한 · 예산)은 세지 않는다. 세면 상한 10 경합에서 진 초대가
   * 무제한 항목으로 넘어가지 못하고 영영 사라진다 (리뷰 M3). 지급 대기 중인 것은 센다 — 장부가 줍는다.
   */
  return (await readPerfAttestations()).some(
    (a) => !a.revoked && !dead.has(a.uid) && a.campaignId === campaignId && ids.has(a.termId) && a.postIdHash.toLowerCase() === want,
  );
}

/** 다시 불러도 안 되는 발급으로 표시한다 — 지급 경로가 `UnitCapReached` 등을 받았을 때 */
export function markDead(uid: Hex) {
  dead.add(uid);
}

/** 이 근거로 이 항목들 중 하나에 **지급된** 어테스테이션 — 유지 연동 초대가 원래 초대자를 찾는다 */
export async function findPaidEvidence(
  campaignId: number,
  termIds: number[],
  evidence: string,
  opts: {includePending?: boolean} = {},
): Promise<PerfAttestation | null> {
  const want = postIdHash(evidence).toLowerCase();
  const ids = new Set(termIds);
  let pending: PerfAttestation | null = null;
  for (const a of await readPerfAttestations()) {
    if (a.revoked || a.campaignId !== campaignId || !ids.has(a.termId) || a.postIdHash.toLowerCase() !== want) continue;
    if (await isUsed(a.uid)) return a;
    /* 지급 대기 중 — 죽은 것(상한 · 예산에 막힘)은 빼고. 지급된 것이 있으면 그쪽이 이긴다 */
    if (opts.includePending && !dead.has(a.uid)) pending ??= a;
  }
  return pending;
}

async function duplicateOfPaid(
  a: PerfAttestation,
  chain: NonNullable<Awaited<ReturnType<typeof readChainCampaign>>>,
  all: PerfAttestation[],
): Promise<boolean> {
  const brief = chain.terms[a.termId]?.briefHash.toLowerCase();
  for (const b of all) {
    if (b.uid === a.uid || b.revoked || b.campaignId !== a.campaignId) continue;
    if (b.postIdHash.toLowerCase() !== a.postIdHash.toLowerCase()) continue;
    if (chain.terms[b.termId]?.briefHash.toLowerCase() !== brief) continue;
    if (await isUsed(b.uid)) return true;
  }
  return false;
}

/** 이 사람이 받은 초대 보상과 그 피초대자 (기준 어테스테이션의 수신자). 지급된 것만 */
export async function paidInvites(
  inviter: Address,
  campaignId: number,
  termIds: number[],
): Promise<{invitee: Address | null; time: number; termId: number}[]> {
  const all = await readPerfAttestations();
  const byUid = new Map(all.map((a) => [a.uid.toLowerCase(), a]));
  const ids = new Set(termIds);
  const out: {invitee: Address | null; time: number; termId: number}[] = [];
  for (const a of all) {
    if (a.revoked || a.campaignId !== campaignId || !ids.has(a.termId)) continue;
    if (a.recipient.toLowerCase() !== inviter.toLowerCase()) continue;
    if (!(await isUsed(a.uid))) continue;
    out.push({invitee: byUid.get(a.refUID.toLowerCase())?.recipient ?? null, time: a.time, termId: a.termId});
  }
  return out.sort((x, y) => y.time - x.time);
}

async function perfFromIndexer(): Promise<PerfAttestation[]> {
  const attester = ATTESTOR_ADDRESS as Address;
  const [v1Rows, v2Rows] = await Promise.all([fetchAttestations("social", {attester}), fetchAttestations("perfV2", {attester})]);
  const toPerf = (r: AttestationRow, v2: boolean) =>
    decodePerf(r.uid, {recipient: r.recipient, refUID: r.refUid, time: BigInt(r.attestedAt), revocationTime: BigInt(r.revocationTime), data: r.data}, v2);
  const v2 = v2Rows.map((r) => toPerf(r, true)).filter((a): a is PerfAttestation => !!a);
  /* v2 성과 증명은 발급이 곧 적립이다 — `isUsed` 가 체인을 묻지 않게 */
  for (const a of v2) v2Uids.add(a.uid);
  const v1 = v1Rows.filter((r) => r.recipient && !LEDGER_SKIP_BEFORE(r)).map((r) => toPerf(r, false)).filter((a): a is PerfAttestation => !!a);
  return [...v1, ...v2];
}

/** RPC 경로와 같은 범위만 — 장부는 `LEDGER_FROM_BLOCK` 부터 읽는다 */
const LEDGER_SKIP_BEFORE = (r: AttestationRow) => BigInt(r.blockNumber) < LEDGER_FROM_BLOCK;
