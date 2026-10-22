import {
  createPublicClient,
  createWalletClient,
  parseAbi,
  parseAbiItem,
  parseEventLogs,
  type Address,
  type Hex,
} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {nonceManager} from "viem";
import {ATTESTOR_ADDRESS, EAS_ADDRESS, GIWA_SEPOLIA, isAddress} from "@/lib/chain";
import {getLogsCached} from "@/lib/chain/onchain";
import {decodeProject, encodeProject, PROJECT_SCHEMA_UID} from "@/lib/chain/project";
import {rpcTransport, waitReceipt} from "@/lib/chain/rpc";
import {resolveProjects, type Project, type ProjectEntry, type ProjectRecord} from "@/lib/core/project";
import {fetchAttestations, INDEXER_ENABLED} from "./indexer";

/**
 * 프로젝트 레코드 — 발급과 색인 (PROJECT-PAGES.md §2).
 *
 * 발급자는 우리 어테스터다. 읽을 때도 **우리 어테스터가 낸 것만** 본다 — 같은 스키마로
 * 아무나 레코드를 낼 수 있어서, 발급자를 안 거르면 남이 slug 를 만들어 끼운다.
 * 읽기에는 키가 필요 없다 (공개 주소 `NEXT_PUBLIC_ATTESTOR_ADDRESS`). 공개 페이지가
 * 키 없는 환경에서도 그려져야 한다.
 */

const RPC = (process.env.NEXT_PUBLIC_GIWA_RPC ?? "").trim() || GIWA_SEPOLIA.rpc;
const KEY = (process.env.ATTESTOR_PRIVATE_KEY ?? "").trim();

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;

const EAS_ABI = parseAbi([
  "struct AttestationRequestData { address recipient; uint64 expirationTime; bool revocable; bytes32 refUID; bytes data; uint256 value; }",
  "struct AttestationRequest { bytes32 schema; AttestationRequestData data; }",
  "function attest(AttestationRequest request) payable returns (bytes32)",
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
  "struct Attestation { bytes32 uid; bytes32 schema; uint64 time; uint64 expirationTime; uint64 revocationTime; bytes32 refUID; address recipient; address attester; bool revocable; bytes data; }",
  "function getAttestation(bytes32 uid) view returns (Attestation)",
]);

const ATTESTED_EVENT = parseAbiItem(
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
);

export function projectsReadable(): boolean {
  return isAddress(ATTESTOR_ADDRESS) && isAddress(EAS_ADDRESS);
}

export function projectsWritable(): boolean {
  return projectsReadable() && /^0x[0-9a-fA-F]{64}$/.test(KEY);
}

const pub = () => createPublicClient({chain, transport: rpcTransport(RPC)});

/**
 * 프로젝트 레코드는 이 블록 뒤에만 있다 — 스키마가 그 뒤에 생겼다 (2026-10-05 · 37,841,017).
 * 에스크로 시작 블록부터 훑으면 첫 요청이 528덩이를 문다 (`CLAUDE.md` 함정). 재배포와 무관하다 —
 * EAS 는 프리디플로이라 주소가 안 바뀐다.
 */
const PROJECT_FROM_BLOCK = BigInt(process.env.NEXT_PUBLIC_PROJECT_FROM_BLOCK || "37840000");

async function readAttestation(client: ReturnType<typeof pub>, uid: Hex, attempts = 3) {
  let last: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await client.readContract({address: EAS_ADDRESS as Address, abi: EAS_ABI, functionName: "getAttestation", args: [uid]});
    } catch (err) {
      last = err;
      if (i < attempts) await new Promise((f) => setTimeout(f, 200 * i));
    }
  }
  throw new Error(`could not read attestation ${uid}: ${(last as Error)?.message ?? "unknown"}`);
}

/**
 * 우리 어테스터가 낸 프로젝트 레코드 전부, 오래된 것부터. 못 읽으면 던진다.
 * 철회된 것도 `revoked` 로 넘긴다 — 그 소유자의 앞선 레코드까지 놓게 하는 근거다 (`resolveProjects`).
 */
async function readEntries(): Promise<ProjectEntry[]> {
  if (INDEXER_ENABLED) return readEntriesIndexed();
  return readEntriesFromRpc();
}

/**
 * 색인 서버에서 읽는다 — **배포 직후 첫 요청이 되는 경로가 이것이다.**
 *
 * RPC 로 읽으면 로그 구간을 17덩이쯤 훑고 uid 마다 `getAttestation` 을 한 번 더
 * 부른다. 프로세스가 새로 뜨면 캐시가 비어 있으므로 그 전부를 첫 방문자가
 * 문다. 2026-10-07 실배포에서 그 읽기가 GIWA 쿼터에 걸려 25초 뒤 실패했고,
 * 프로젝트 페이지가 "프로젝트 정보를 지금 읽지 못했어요" 로 떴다 — ISR 이
 * 다시 만들어 20초쯤 뒤에 복구됐지만, 배포마다 그 창이 생겼다.
 *
 * ⚠️ **발급자를 그대로 거른다.** 같은 스키마로 아무나 레코드를 낼 수 있어서,
 * 발급자를 안 거르면 남이 slug 를 만들어 끼운다. 색인기는 거르지 않고 모으므로
 * (스키마만 본다) 그 판단은 여기 남아 있어야 한다.
 */
async function readEntriesIndexed(): Promise<ProjectEntry[]> {
  const rows = await fetchAttestations("project", {attester: ATTESTOR_ADDRESS as Address});
  const out: ProjectEntry[] = [];
  for (const r of rows) {
    /* 색인기가 걸러 줬지만 한 번 더 본다 — 거르는 책임이 여기 있다는 것을 코드로 남긴다 */
    if (r.attester.toLowerCase() !== ATTESTOR_ADDRESS.toLowerCase()) continue;
    const record = decodeProject(r.data);
    if (!record) continue;
    out.push({
      uid: r.uid,
      owner: r.recipient,
      time: Number(r.attestedAt),
      record,
      /* 철회된 것도 넘긴다 — 그 소유자의 앞선 레코드까지 놓게 하는 근거다 */
      revoked: r.revocationTime !== "0",
    });
  }
  return out;
}

async function readEntriesFromRpc(): Promise<ProjectEntry[]> {
  const client = pub();
  const head = await client.getBlockNumber();
  const logs = await getLogsCached("eas:project", PROJECT_FROM_BLOCK, head, (fromBlock, toBlock) =>
    client.getLogs({
      address: EAS_ADDRESS as Address,
      event: ATTESTED_EVENT,
      args: {schemaUID: PROJECT_SCHEMA_UID, attester: ATTESTOR_ADDRESS as Address},
      fromBlock,
      toBlock,
    }),
  );
  const out: ProjectEntry[] = [];
  for (const log of logs) {
    const a = await readAttestation(client, log.args.uid as Hex);
    const record = decodeProject(a.data);
    if (!record) continue;
    out.push({uid: a.uid, owner: a.recipient, time: Number(a.time), record, revoked: a.revocationTime > 0n});
  }
  return out;
}

/* ─────────── 색인 — identityIndex 와 같은 모양 (TTL · 마지막 성공본 · 세대) ─────────── */

const TTL = 60_000;
/*
 * `globalThis` 에 둔다 — Next 는 공개 페이지와 `pages/api` 를 따로 묶어 모듈이 두 벌 생긴다. 모듈 변수면 API 가
 * 비운 캐시를 페이지 쪽은 TTL 동안 그대로 써서, 저장 직후 페이지가 옛 값을 그렸다 (2026-10-22 QA).
 */
const g = globalThis as {
  __naruProjectIndex?: {
    cache: {at: number; data: Map<string, Project>} | null;
    lastGood: Map<string, Project> | null;
    inFlight: {gen: number; p: Promise<Map<string, Project>>} | null;
    generation: number;
  };
};
const st = (g.__naruProjectIndex ??= {cache: null, lastGood: null, inFlight: null, generation: 0});

/** 발급하면 색인이 낡는다. 다음 읽기가 새 값을 보게 비운다 (identityIndex 와 같은 이유로 셋 다) */
export function dropProjectIndex() {
  st.cache = null;
  st.lastGood = null;
  st.generation += 1;
  st.inFlight = null;
}

function load(): Promise<Map<string, Project>> {
  if (st.inFlight) return st.inFlight.p;
  const gen = st.generation;
  const p = readEntries()
    .then((entries) => {
      const data = resolveProjects(entries);
      if (gen === st.generation) {
        st.cache = {at: Date.now(), data};
        st.lastGood = data;
      }
      return data;
    })
    .finally(() => {
      if (st.inFlight?.gen === gen) st.inFlight = null;
    });
  st.inFlight = {gen, p};
  return p;
}

export type ProjectsRead = {status: "ok"; projects: Map<string, Project>} | {status: "unreadable"};

/**
 * 프로젝트 전부.
 *
 * - 화면(공개 페이지)은 `allowStale` 로 부른다 — RPC 가 흔들려도 마지막 성공본으로 그린다
 * - 발급(중복 검사)은 `allowStale` 없이 부른다 — 낡은 스냅샷으로 검사하면 같은 slug 가
 *   두 지갑에 간다. 못 읽으면 `unreadable` 이고 부르는 쪽이 거절한다 (fail-closed)
 */
export async function readProjects(opts: {allowStale?: boolean; fresh?: boolean} = {}): Promise<ProjectsRead> {
  if (!projectsReadable()) return {status: "ok", projects: new Map()};
  /*
   * 발급 전 중복 검사는 `fresh` 로 부른다. 캐시는 이 프로세스가 낸 것만 비워진다 —
   * 운영 도구(다른 프로세스)가 낸 레코드나 철회는 TTL 동안 안 보인다 (코드 리뷰 M2).
   */
  if (opts.fresh) {
    try {
      return {status: "ok", projects: resolveProjects(await readEntries())};
    } catch {
      return {status: "unreadable"};
    }
  }
  if (st.cache && Date.now() - st.cache.at < TTL) return {status: "ok", projects: st.cache.data};
  try {
    return {status: "ok", projects: await load()};
  } catch {
    if (opts.allowStale && st.lastGood) return {status: "ok", projects: st.lastGood};
    return {status: "unreadable"};
  }
}

/** 레코드를 발급한다. 검사는 부르는 쪽 몫이다 (`pages/api/project.ts` · `tools/issueProject.mts`) */
export async function issueProject(owner: Address, record: ProjectRecord): Promise<Hex> {
  if (!projectsWritable()) throw new Error("attestor is not configured");
  const account = privateKeyToAccount(KEY as Hex, {nonceManager});
  if (account.address.toLowerCase() !== ATTESTOR_ADDRESS.toLowerCase()) {
    /* 다른 키로 발급하면 읽는 쪽이 발급자로 걸러 버린다 — 발급은 됐는데 페이지가 안 뜬다 */
    throw new Error("ATTESTOR_PRIVATE_KEY does not match NEXT_PUBLIC_ATTESTOR_ADDRESS");
  }
  const wallet = createWalletClient({account, chain, transport: rpcTransport(RPC)});
  const hash = await wallet.writeContract({
    address: EAS_ADDRESS as Address,
    abi: EAS_ABI,
    functionName: "attest",
    args: [
      {
        schema: PROJECT_SCHEMA_UID,
        data: {
          recipient: owner,
          expirationTime: 0n,
          /* 이전 · 분쟁은 철회 후 재발급으로 한다 */
          revocable: true,
          refUID: `0x${"00".repeat(32)}`,
          data: encodeProject(record),
          value: 0n,
        },
      },
    ],
  });
  const receipt = await waitReceipt(pub(), hash);
  if (receipt.status !== "success") throw new Error("the project record transaction failed");
  const uid = parseEventLogs({abi: EAS_ABI, eventName: "Attested", logs: receipt.logs})[0]?.args.uid;
  if (!uid) throw new Error("no UID found in the Attested event");
  dropProjectIndex();
  return uid;
}
