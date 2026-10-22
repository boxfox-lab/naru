import {
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  encodeAbiParameters,
  http,
  parseAbi,
  parseAbiItem,
  parseEventLogs,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {nonceManager} from "viem";
import {EAS_ADDRESS, ESCROW_FROM_BLOCK, GIWA_SEPOLIA} from "@/lib/chain";
import {getLogsCached} from "@/lib/chain/onchain";
import {rpcTransport, waitReceipt} from "@/lib/chain/rpc";
import {fetchAttestations, INDEXER_ENABLED} from "./indexer";

/**
 * 크리에이터 신원 — 온체인 기록.
 *
 * "이 주소의 사람이 이 X 계정을 갖고 있고, 그때 팔로워가 N명이었다" 를 우리가 확인해서
 * EAS에 적는다.
 *
 * ⚠️ **왜 체인에 적나.** 전에는 확인 결과를 서명된 쿠키에만 넣었다. 쿠키가 만료되거나
 * 로그아웃하면 `newSession(id, email)` 이 `xHandle` 없는 세션을 새로 만들고, 화면은
 * 로컬 저장소를 보고 "연결됨" 을 계속 띄웠다 — 화면은 연결됐다는데 서버는 아니라서
 * 정산에서 원인 모르게 막혔다.
 *
 * 체인에 있으면 주소만으로 다시 읽을 수 있다. 저장소를 새로 만들지 않아도 되고,
 * 제3자가 검증할 수 있다는 이 서비스의 주장과도 맞는다.
 *
 * ⚠️ 발급자는 우리 어테스터다. 즉 "우리가 확인했다" 는 선언이지 무신뢰 증명이 아니다.
 * 근거(관측 원문 해시)를 같이 적어서 사후 대조는 가능하게 한다.
 */

const RPC = (process.env.NEXT_PUBLIC_GIWA_RPC ?? "").trim() || GIWA_SEPOLIA.rpc;
const KEY = (process.env.ATTESTOR_PRIVATE_KEY ?? "").trim();

/**
 * `keccak256(abi.encodePacked(def, address(0), true))` — 결정적이다.
 * GIWA Sepolia에 2026-08-03 등록했다 (tx 0x8cfac712…9967e2).
 */
export const IDENTITY_SCHEMA_UID =
  (process.env.IDENTITY_SCHEMA_UID ?? "").trim() ||
  "0x851cca7c4b3e9aaeb917e7b8937fcd08bc9efc4996f6bf50951aab5f88587307";

export function identityReady(): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(KEY) && /^0x[0-9a-fA-F]{64}$/.test(IDENTITY_SCHEMA_UID);
}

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
]);

const EAS_READ_ABI = parseAbi([
  "struct Attestation { bytes32 uid; bytes32 schema; uint64 time; uint64 expirationTime; uint64 revocationTime; bytes32 refUID; address recipient; address attester; bool revocable; bytes data; }",
  "function getAttestation(bytes32 uid) view returns (Attestation)",
]);

const ATTESTED_EVENT = parseAbiItem(
  "event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)",
);

const FIELDS = [
  {type: "address"}, // influencer
  {type: "bytes32"}, // platform
  {type: "string"}, //  handle
  {type: "uint64"}, //  followers
  {type: "uint64"}, //  verifiedAt
  {type: "bytes32"}, // sourceHash — 관측 원문 해시
] as const;


/**
 * 어테스테이션에 적히는 `handle` 문자열의 형식.
 *
 * 매체가 하나였을 때는 X 핸들 한 줄이면 됐다. 매체가 늘면서 **불변 식별자**를 같이
 * 실어야 한다 — 핸들은 바뀌고, 놓아준 핸들은 남이 가져간다. 텔레그램 채널 id,
 * 네이버 blogNo, Farcaster fid, TikTok author.id 가 그 자리에 들어간다.
 *
 * ⚠️ 스키마는 그대로다. `handle` 이 이미 `string` 이라 길이 제한이 없고,
 * `IDENTITY_SCHEMA_UID` 는 필드 타입에서 파생되므로 다시 등록할 필요가 없다.
 *
 * ⚠️ **구분자가 없으면 옛 X 어테스테이션이다.** 2026-08 이전에 발급된 것들이 그렇고,
 * 그것들은 여전히 유효해야 한다. 다섯 매체의 핸들 문자셋에 `|` 가 없어서 이 구분이
 * 안전하다 (X `[A-Za-z0-9_]`, 텔레그램·네이버·TikTok·Farcaster 도 마찬가지).
 */
const HANDLE_V2 = "v2";

export function formatIdentityHandle(handle: string, authorId: string): string {
  /* 식별자를 못 얻은 매체는 옛 형식으로 남긴다 — 없는 값을 지어내지 않는다 */
  if (!authorId) return handle;
  return `${HANDLE_V2}|${handle}|${authorId}`;
}

export function parseIdentityHandle(stored: string): {handle: string; authorId: string | null} {
  const parts = stored.split("|");
  if (parts.length === 3 && parts[0] === HANDLE_V2) {
    return {handle: parts[1] ?? "", authorId: parts[2] || null};
  }
  return {handle: stored, authorId: null};
}

export interface Identity {
  address: Address;
  platform: string;
  handle: string;
  /**
   * 플랫폼 내부의 불변 식별자. 핸들이 바뀌어도 이건 그대로다.
   * 옛 X 어테스테이션에는 없다 (`null`) — 그때는 핸들 문자열로만 대조한다.
   */
  authorId: string | null;
  followers: number;
  verifiedAt: number;
  /** 관측 원문 해시. 같은 핸들을 다시 쳐서 대조할 수 있다 */
  sourceHash: Hex;
  uid: Hex;
}

/*
 * 방금 이 서버가 발급한 신원 — 색인기가 따라잡을 때까지(30초 틱 + 확정 대기) 읽기에 덧붙인다.
 * 안 붙이면 텔레그램을 연결하고 바로 그룹에 들어간 사람의 가입 이벤트가 "연결 안 한 사람" 으로 버려지고,
 * 그 빈 결과가 색인 캐시(5분)에 앉는다. 중복 검사도 그 창 동안 방금 묶인 계정을 못 봐서 두 지갑에 묶을 수 있었다
 * (2026-10-22 QA). 체인에 들어간 뒤의 일이라 지어낸 값이 아니다. `globalThis` 라 이벤트 소비자 · API 가 같이 본다.
 */
const RECENT_MS = 15 * 60_000;
const recentStore = ((globalThis as {__naruRecentIdentities?: {at: number; id: Identity}[]}).__naruRecentIdentities ??= []);

/** 발급 직후 부른다 (`issueIdentity`). 테스트도 이걸로 넣는다 */
export function rememberIssuedIdentity(id: Identity, at = Date.now()) {
  recentStore.push({at, id});
}

/** 색인 결과에 방금 발급한 것을 덧붙인다 — 이미 들어 있으면(uid 같음) 그대로 */
export function withRecentIdentities(all: Identity[], address?: Address): Identity[] {
  const now = Date.now();
  for (let i = recentStore.length - 1; i >= 0; i--) if (now - recentStore[i].at > RECENT_MS) recentStore.splice(i, 1);
  const have = new Set(all.map((x) => x.uid.toLowerCase()));
  const extra = recentStore
    .map((r) => r.id)
    .filter((x) => !have.has(x.uid.toLowerCase()) && (!address || x.address.toLowerCase() === address.toLowerCase()));
  return extra.length ? [...all, ...extra] : all;
}

function clients() {
  const account = privateKeyToAccount(KEY as Hex, {nonceManager});
  return {
    account,
    wallet: createWalletClient({account, chain, transport: rpcTransport(RPC)}),
    pub: createPublicClient({chain, transport: rpcTransport(RPC)}),
  };
}

/**
 * 확인 결과를 체인에 적는다.
 *
 * 다시 확인하면 새 어테스테이션을 낸다 — 팔로워는 변하므로 최신 것을 읽는다.
 * 예전 것을 철회하지 않는 이유는, "그때는 N명이었다" 는 기록이 남는 게 맞기 때문이다.
 */
export async function issueIdentity(input: {
  address: Address;
  platform: string;
  handle: string;
  /** 플랫폼 내부의 불변 식별자. 없으면 빈 문자열 (옛 형식으로 적힌다) */
  authorId?: string;
  followers: number;
  sourceHash: Hex;
}): Promise<Hex> {
  if (!identityReady()) throw new Error("attestor is not configured");
  const {wallet, pub} = clients();

  const hash = await wallet.writeContract({
    address: EAS_ADDRESS as Address,
    abi: EAS_ABI,
    functionName: "attest",
    args: [
      {
        schema: IDENTITY_SCHEMA_UID as Hex,
        data: {
          /* 수신자가 그 크리에이터의 주소다. 주소만으로 되찾을 수 있게 하는 열쇠다 */
          recipient: input.address,
          expirationTime: 0n,
          revocable: true,
          refUID: `0x${"00".repeat(32)}`,
          data: encodeAbiParameters(FIELDS, [
            input.address,
            stringToHex(input.platform, {size: 32}),
            formatIdentityHandle(input.handle, input.authorId ?? ""),
            BigInt(Math.max(0, Math.floor(input.followers))),
            BigInt(Math.floor(Date.now() / 1000)),
            input.sourceHash,
          ]),
          value: 0n,
        },
      },
    ],
  });

  const receipt = await waitReceipt(pub, hash);
  if (receipt.status !== "success") throw new Error("the identity record transaction failed");
  const logs = parseEventLogs({abi: EAS_ABI, eventName: "Attested", logs: receipt.logs});
  const uid = logs[0]?.args.uid;
  if (!uid) throw new Error("no UID found in the Attested event");
  rememberIssuedIdentity({
    address: input.address, platform: input.platform, handle: input.handle, authorId: input.authorId || null, followers: input.followers, verifiedAt: Math.floor(Date.now() / 1000), sourceHash: input.sourceHash, uid});
  return uid;
}

/**
 * 신원 어테스테이션을 읽어 온다 — **오래된 것부터** 순서대로.
 *
 * `recipient` 를 주면 그 주소 것만, 안 주면 우리 어테스터가 낸 것 전부다.
 * 스키마·발급자·수신자가 전부 인덱스된 토픽이라 좁혀 물을 수 있다.
 *
 * ⚠️ 실패를 빈 배열로 바꾸지 않는다 — 던진다. "안 묶여 있음" 과 "못 읽음" 을 합치면
 * RPC 가 흔들릴 때 남의 핸들이 통과한다.
 */
/** 해독 전의 어테스테이션. RPC 든 색인 서버든 여기까지 맞춰서 온다 */
interface RawIdentity {
  uid: Hex;
  /** ABI 인코딩된 본문 */
  data: Hex;
  /** 철회됐는가 — 철회된 것은 없는 것으로 본다 (핸들 이전의 유일한 탈출구가 철회다) */
  revoked: boolean;
}

async function readIdentities(recipient?: Address): Promise<Identity[]> {
  const raw = INDEXER_ENABLED ? await rawFromIndexer() : await rawFromRpc();
  return decodeIdentities(raw, recipient);
}

/**
 * 색인 서버에서 읽는다 — **첫 읽기가 52.9초에서 밀리초가 되는 경로다** (2026-10-07 실측).
 *
 * RPC 로는 `ESCROW_FROM_BLOCK` 부터 580덩이를 훑고 uid 마다 `getAttestation` 을
 * 한 번 더 부른다. GIWA 쿼터가 24초에 162건이라 첫 읽기가 쿼터를 넘긴다.
 *
 * ⚠️ **발급자를 그대로 거른다.** 색인기는 스키마만 보고 모으므로, 우리
 * 어테스터가 낸 것만 세는 판단은 여기 남아 있어야 한다 — 안 거르면 남이 같은
 * 스키마로 "이 핸들은 내 것" 을 선언해서 중복 검사를 통과한다.
 *
 * ⚠️ **못 읽으면 던진다.** 부르는 쪽(`identityIndex.ts`)이 fail-closed 로
 * 가려면 목록 전체가 실패해야 한다. 빈 배열은 "아무에게도 안 묶임" 이 된다.
 */
async function rawFromIndexer(): Promise<RawIdentity[]> {
  const {account} = clients();
  const rows = await fetchAttestations("identity", {attester: account.address});
  return rows
    .filter((r) => r.attester.toLowerCase() === account.address.toLowerCase())
    .map((r) => ({uid: r.uid, data: r.data, revoked: r.revocationTime !== "0"}));
}

async function rawFromRpc(): Promise<RawIdentity[]> {
  const {pub, account} = clients();
  const head = await pub.getBlockNumber();
  /*
   * ⚠️ **`recipient` 를 RPC 필터에 넣지 않는다** (2026-09-30).
   *
   * 넣으면 주소마다 스캔이 달라져 캐시를 주소별로 쪼개야 하고, 그러면 **처음 지급받는
   * 크리에이터가 528덩이를 통째로 문다** — 쿼터에 닿아 57초다. 지급이 요청 안에서
   * 일어나는 경로라 그 시간이 곧 타임아웃이었다.
   *
   * 우리 어테스터가 낸 신원은 많지 않다. 넓게 한 번 읽어 캐시에 두고 주소로는
   * 메모리에서 거른다 — 두 번째 호출부터는 새로 쌓인 블록만 묻는다.
   */
  const all = await getLogsCached(
    "eas:identity",
    ESCROW_FROM_BLOCK,
    head,
    (fromBlock, toBlock) =>
      pub.getLogs({
        address: EAS_ADDRESS as Address,
        event: ATTESTED_EVENT,
        args: {schemaUID: IDENTITY_SCHEMA_UID as Hex, attester: account.address},
        fromBlock,
        toBlock,
      }),
  );
  const out: RawIdentity[] = [];
  for (const log of all) {
    /*
     * ⚠️ **읽기 실패를 건너뛰지 않는다.**
     *
     * 전에는 `.catch(() => null)` 뒤에 `continue` 였다. 그러면 RPC 가 이 한 건에만
     * 흔들려도 그 신원이 목록에서 조용히 빠지는데, 함수는 정상 반환한다 — 부르는
     * 쪽에서는 "안 묶여 있음" 과 구분되지 않는다. 그 상태로 색인이 5분간 캐시되면
     * 이미 남에게 묶인 계정이 두 번째 지갑에도 묶이고, 같은 게시물로 1인당 상한을
     * 두 배로 받는다 (`identityIndex.ts` 머리말이 막겠다고 한 바로 그 경로다).
     *
     * 그래서 몇 번 다시 물어보고, 그래도 안 되면 던진다. 목록 전체가 실패해야
     * 부르는 쪽이 fail-closed 로 갈 수 있다.
     */
    const a = await readAttestation(pub, log.args.uid as Hex);
    out.push({uid: log.args.uid as Hex, data: a.data, revoked: a.revocationTime > 0n});
  }
  return out;
}

/**
 * 본문을 해독해 신원 목록으로. **해독이 안 되는 건만 건너뛴다** — 옛 판으로 적힌
 * 어테스테이션이 섞여 있을 수 있고, 그건 읽기 실패가 아니다.
 *
 * `recipient` 는 메모리에서 거른다. 어테스테이션에 적힌 주소(`who`)로 거르는 것이
 * 맞다 — 받는 사람(`recipient`)과 본문의 주소가 갈린 어테스테이션을 신뢰하지 않는다.
 */
function decodeIdentities(raw: RawIdentity[], recipient?: Address): Identity[] {
  const out: Identity[] = [];
  for (const r of raw) {
    /* 철회된 것은 없는 것으로 본다 — 핸들 이전의 유일한 탈출구가 철회다 */
    if (r.revoked) continue;
    try {
      const [who, platform, stored, followers, verifiedAt, sourceHash] = decodeAbiParameters(
        FIELDS,
        r.data,
      );
      if (recipient && (who as string).toLowerCase() !== recipient.toLowerCase()) continue;
      const {handle, authorId} = parseIdentityHandle(stored as string);
      out.push({
        address: who as Address,
        platform: b32Text(platform as string),
        handle,
        authorId,
        followers: Number(followers),
        verifiedAt: Number(verifiedAt),
        sourceHash: sourceHash as Hex,
        uid: r.uid,
      });
    } catch {
      continue;
    }
  }
  return out;
}

/**
 * 어테스테이션 하나를 읽는다. 몇 번 다시 물어보고, 그래도 안 되면 던진다.
 *
 * 실패를 값으로 바꾸지 않는 게 이 함수의 전부다 — "못 읽었다" 가 "없다" 로
 * 둔갑하는 자리를 하나도 남기지 않는다.
 */
async function readAttestation(
  pub: ReturnType<typeof clients>["pub"],
  uid: Hex,
  attempts = 3,
) {
  let last: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await pub.readContract({
        address: EAS_ADDRESS as Address,
        abi: EAS_READ_ABI,
        functionName: "getAttestation",
        args: [uid],
      });
    } catch (err) {
      last = err;
      if (i < attempts) await new Promise((f) => setTimeout(f, 200 * i));
    }
  }
  throw new Error(`could not read attestation ${uid}: ${(last as Error)?.message ?? "unknown"}`);
}

/** bytes32 에 담긴 문자열을 되꺼낸다 (뒤쪽 0 패딩 제거) */
function b32Text(raw: string): string {
  if (!raw || !raw.startsWith("0x")) return "";
  return Buffer.from(raw.slice(2), "hex").toString("utf8").replace(/\0+$/, "");
}

/**
 * 신원 조회 결과.
 *
 * ⚠️ **"안 묶여 있다" 와 "지금 못 읽었다" 를 절대 합치지 않는다.** 전에는 읽기가
 * 실패하면 빈 배열이었다. 그러면 X 를 이미 인증한 사람이 텔레그램 어테스테이션
 * 하나 때문에 지급에서 막히고, 화면은 "이 매체의 계정 인증이 확인되지 않았어요.
 * 내 기록에서 먼저 인증해 주세요" 를 띄운다 — 이미 한 일을 다시 하라는 말이고,
 * 시키는 대로 해도 원인(다른 매체 한 건의 읽기 실패)과 무관해서 안 풀린다.
 */
export type IdentityLookup =
  | {status: "ok"; identities: Identity[]}
  /** 지금은 모른다. 인증이 없다는 뜻이 **아니다** */
  | {status: "unreadable"};

/**
 * 이 주소의 신원을 **매체별로 하나씩** 돌려준다. 각 매체의 가장 최근 확인.
 *
 * ⚠️ 매체별로 나눠야 하는 이유: 예전에는 "가장 최근 하나" 만 돌려줬다. 그러면
 * 텔레그램을 인증하는 순간 그 사람의 기존 X 캠페인이 체인에서 `PlatformMismatch`
 * 로 막힌다 — 인증을 하나 더 했다고 이미 하던 일이 끊기는 건 말이 안 된다.
 */
export async function findIdentities(address: Address): Promise<IdentityLookup> {
  /* 어테스터 설정이 없으면 체인에 아무것도 없다. 못 읽은 것과 다르다 */
  if (!identityReady()) return {status: "ok", identities: []};
  try {
    const all = withRecentIdentities(await readIdentities(address), address);
    const latest = new Map<string, Identity>();
    /* 오래된 것부터 오므로 나중 것이 이긴다 */
    for (const id of all) latest.set(id.platform.toLowerCase(), id);
    return {status: "ok", identities: [...latest.values()]};
  } catch {
    /* 못 읽으면 못 읽었다고 말한다. 빈 목록으로 바꾸지 않는다 */
    return {status: "unreadable"};
  }
}

/** 우리 어테스터가 낸 신원 전부. 핸들 색인(`identityIndex.ts`)이 쓴다 */
export async function readAllIdentities(): Promise<Identity[]> {
  if (!identityReady()) throw new Error("attestor is not configured");
  return readIdentities();
}
