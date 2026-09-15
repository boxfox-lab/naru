/**
 * Farcaster 게시물·계정 관측 — 서버 전용.
 *
 * 붙인 매체 중 궁합이 가장 좋다. 두 가지가 X 보다 강하다:
 *   1. **소유 증명에 코드 게시가 필요 없다.** 계정에 이미 붙어 있는 지갑 서명을
 *      읽으면 된다 (`verificationsByFid`). 크리에이터가 글을 하나 버리지 않는다
 *   2. **식별자가 온체인이 발급한 불변 fid 다.** 핸들 재사용 문제가 없다
 * 게시물에는 BLAKE3 해시와 Ed25519 서명이 애초에 실려 있어서 스냅샷 근거도 강하다.
 *
 * ⚠️ **어테스터에는 아직 이 매체가 없다.** `attestor/` 는 독립된 pnpm 프로젝트라
 * 소스를 공유할 수 없고 지금은 X 하나만 안다. 지급은 `web/pages/api/payout.ts` 가
 * 하므로 동작에 구멍은 없지만, 어테스터 CLI 로는 이 매체를 관측할 수 없다.
 *
 * ⚠️ **`hub.pinata.cloud` 를 쓰지 않는다.** 200 을 내주지만 정지된 노드다 —
 * 최근 여러 달치 게시물이 통째로 안 보인다. 그걸로 관측하면 크리에이터가 일하고도
 * 못 받는다.
 *
 * ⚠️ 무인증 허브가 사실상 하나뿐이라 단일 장애점이다. 그래서 팔로워와 폴백은
 * 종류가 다른 출처(`api.farcaster.xyz`)로 둔다.
 *
 * ⚠️ `claimSignature` 를 로컬에서 검증하지 못했다 (EIP-712 도메인을 맞히지 못했다).
 * 즉 지금 설계는 "허브가 잘못된 verification 을 애초에 받아 주지 않는다" 를 믿는
 * 것이다. 무신뢰 증명이 아니다.
 */

import {keccak256, toHex} from "viem";
import {
  SourceKind,
  canonicalize,
  retryObserve,
  type ObserveAdapter,
  type ObserveResult,
  type Observation,
  type OwnershipReject,
  type ParseResult,
  type ProfileResult,
} from "./types";

const HUB = "https://snap.farcaster.xyz:3381";
const WARPCAST = "https://api.farcaster.xyz";
const HOSTS = ["farcaster.xyz", "warpcast.com", "client.warpcast.com"];

/** Farcaster 시각의 기준점 (2021-01-01Z). 유닉스로 바꾸려면 이만큼 더한다 */
const FARCASTER_EPOCH = 1_609_459_200;

/** fname 은 소문자·숫자·하이픈, ENS 는 `.eth`·`.base.eth` 까지 */
const FNAME = /^[0-9a-z][0-9a-z-]{0,15}(\.eth|\.base\.eth)?$/;

async function getJson<T>(url: string): Promise<{ok: true; body: T} | {ok: false; status: number}> {
  try {
    const res = await fetch(url, {
      headers: {"User-Agent": "Mozilla/5.0 (compatible; NaruAttestor/0.1)", Accept: "application/json"},
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return {ok: false, status: res.status};
    return {ok: true, body: (await res.json()) as T};
  } catch {
    return {ok: false, status: 0};
  }
}

/**
 * `farcaster.xyz/{fname}/{0x + 8 hex}`.
 *
 * ⚠️ 클라이언트 주소의 해시는 **4바이트로 잘려 있다** (10바이트가 아니다).
 * 허브는 전체 20바이트만 받으므로 해소 단계가 따로 필요하다.
 */
export function parseFarcasterRef(input: string): ParseResult {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return {ok: false, code: "bad_post_url"};
  }
  if (!HOSTS.includes(url.hostname.replace(/^www\./, "").toLowerCase())) {
    return {ok: false, code: "unsupported_host"};
  }
  const [fname, hash] = url.pathname.split("/").filter(Boolean);
  if (!fname || !hash) return {ok: false, code: "bad_post_url"};
  if (!FNAME.test(fname.toLowerCase())) return {ok: false, code: "bad_post_url"};
  if (!/^0x[0-9a-fA-F]{8,40}$/.test(hash)) return {ok: false, code: "bad_post_url"};
  return {ok: true, ref: `${fname.toLowerCase()}/${hash.toLowerCase()}`};
}

export function parseFarcasterHandle(input: string): ParseResult {
  const bare = input.trim().replace(/^@/, "").toLowerCase();
  if (FNAME.test(bare)) return {ok: true, ref: bare};
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return {ok: false, code: "bad_post_url"};
  }
  if (!HOSTS.includes(url.hostname.replace(/^www\./, "").toLowerCase())) {
    return {ok: false, code: "unsupported_host"};
  }
  const fname = (url.pathname.split("/").filter(Boolean)[0] ?? "").replace(/^~/, "").toLowerCase();
  return FNAME.test(fname) ? {ok: true, ref: fname} : {ok: false, code: "bad_post_url"};
}

interface ProofBody {
  fid?: number;
  name?: string;
  type?: string;
}

/** fname(또는 ENS) → fid. 없는 이름은 허브가 400 NotFound 를 낸다 */
export async function resolveFid(
  name: string,
): Promise<{status: "ok"; fid: number} | {status: "missing"} | {status: "unavailable"}> {
  const got = await getJson<ProofBody>(
    `${HUB}/v1/userNameProofByName?name=${encodeURIComponent(name)}`,
  );
  if (!got.ok) return got.status === 400 || got.status === 404 ? {status: "missing"} : {status: "unavailable"};
  return typeof got.body.fid === "number" ? {status: "ok", fid: got.body.fid} : {status: "missing"};
}

/**
 * fid → fname. 멘션 복원과 정본 핸들에 쓴다.
 *
 * ⚠️ **영구 캐시로 두면 안 된다.** 계정이 이름을 바꾸면, 바뀌기 전에 한 번 물어
 * 둔 프로세스는 계속 옛 이름으로 멘션을 복원하고 새로 뜬 프로세스는 새 이름으로
 * 복원한다. 그 `restored` 가 `checkBrief` 의 입력이고 `canonicalize(restored)` 가
 * `snapshotHash` 의 재료라, **같은 캐스트가 어느 프로세스에 걸리느냐에 따라 규칙
 * 판정과 지급 근거 해시가 갈린다** — 제3자 재대조가 어긋난다.
 * 바로 아래 주석이 `@fid:12345` 폴백을 없앤 이유와 같은 문제이고, 변수만
 * "허브 상태" 에서 "프로세스 수명" 으로 바뀐 것이다. 짧게만 들고 있는다.
 */
const FNAME_TTL_MS = 10 * 60_000;
const FNAME_MAX = 500;
const fnameCache = new Map<number, {name: string; at: number}>();

function cachedFname(fid: number): string | null {
  const hit = fnameCache.get(fid);
  if (!hit) return null;
  if (Date.now() - hit.at > FNAME_TTL_MS) {
    fnameCache.delete(fid);
    return null;
  }
  return hit.name;
}

function rememberFname(fid: number, name: string): void {
  /* 다시 넣을 때 삽입 순서를 갱신한다 — 오래된 것부터 버리기 위해서다 */
  fnameCache.delete(fid);
  fnameCache.set(fid, {name, at: Date.now()});
  while (fnameCache.size > FNAME_MAX) {
    const oldest = fnameCache.keys().next();
    if (oldest.done) break;
    fnameCache.delete(oldest.value);
  }
}

/**
 * ⚠️ **"이름이 없다" 와 "지금 못 읽었다" 를 가른다.**
 *
 * 둘을 null 하나로 합치면 멘션 복원이 허브 상태에 따라 갈린다 — 같은 캐스트가
 * 어떤 때는 `@laneige`, 어떤 때는 `@fid:12345` 로 판정되고 `snapshotHash` 까지
 * 달라진다. 반대로 둘 다 실패로 굳히면 이름이 애초에 없는 fid 를 멘션한 글이
 * 영영 지급되지 않는다 (RULES.md §3.2). 그래서 셋으로 나눈다.
 */
type NameLookup =
  | {status: "ok"; name: string}
  | {status: "none"}
  | {status: "unavailable"};

async function lookupFname(fid: number): Promise<NameLookup> {
  const cached = cachedFname(fid);
  if (cached !== null) return {status: "ok", name: cached};
  const got = await getJson<{proofs?: ProofBody[]}>(`${HUB}/v1/userNameProofsByFid?fid=${fid}`);
  if (!got.ok) {
    /* 허브가 대답은 했는데 그런 fid 가 없다 — 다시 물어도 같다 */
    if (got.status === 400 || got.status === 404) return {status: "none"};
    return {status: "unavailable"};
  }
  const proofs = got.body.proofs ?? [];
  /* fname 이 정본이다. ENS 는 같은 사람이 여럿 걸어 둘 수 있다 */
  const fname = proofs.find((p) => p.type === "USERNAME_TYPE_FNAME")?.name ?? proofs[0]?.name ?? null;
  if (!fname) return {status: "none"};
  rememberFname(fid, fname);
  return {status: "ok", name: fname};
}

export async function resolveFname(fid: number): Promise<string | null> {
  const got = await lookupFname(fid);
  return got.status === "ok" ? got.name : null;
}

interface CastMessage {
  data?: {
    fid?: number;
    timestamp?: number;
    castAddBody?: {
      text?: string;
      mentions?: number[];
      mentionsPositions?: number[];
      embeds?: Array<{url?: string}>;
    };
  };
  hash?: string;
}

/**
 * 본문에서 빠진 멘션을 되돌린다.
 *
 * ⚠️ **`text` 에는 멘션이 통째로 없다.** `@핸들` 자리가 빈칸이고, 누구인지는
 * `mentions`(fid 배열) + `mentionsPositions` 로만 온다. 복원하지 않으면
 * "@naru 를 언급" 같은 규칙이 100% 실패한다.
 *
 * ⚠️ 위치는 **UTF-8 바이트 오프셋**이다. 한국어 본문에서 JS 문자열 인덱스로
 * 자르면 자리가 어긋난다 — Buffer 로 자른다.
 *
 * ⚠️ **이름을 못 읽으면 관측을 접는다.** 전에는 그 자리에 `@fid:12345` 를 넣고
 * `ok` 로 돌려줬다. 그러면 같은 캐스트가 허브 상태에 따라 다른 본문으로 판정된다 —
 * 경쟁사 이름을 멘션한 글이 허브가 살아 있을 때는 규칙 위반, 흔들릴 때는 통과가
 * 된다. `snapshotHash` 도 본문에서 나오므로 제3자가 다시 쳐서 대조한다는 이 값의
 * 목적까지 같이 무너진다. 못 읽은 것은 못 읽었다고 말한다 (`retryObserve` 가
 * 다시 물어본다). 이름이 **애초에 없는** fid 는 다르다 — 그건 다시 물어도 같은
 * 답이라 `fid:…` 로 넣는다. 그러지 않으면 그 글이 영영 지급되지 않는다.
 */
export async function restoreMentions(
  text: string,
  mentions: number[],
  positions: number[],
): Promise<{ok: true; text: string} | {ok: false; fid: number}> {
  if (mentions.length === 0) return {ok: true, text};

  const names = await Promise.all(mentions.map((fid) => lookupFname(fid)));
  const stuck = mentions.findIndex((_, i) => names[i]?.status === "unavailable");
  if (stuck >= 0) return {ok: false, fid: mentions[stuck] as number};

  return {
    ok: true,
    text: insertAtByteOffsets(
      text,
      mentions.map((fid, i) => {
        const got = names[i];
        /* 이름이 없는 fid 다 (허브가 그렇게 대답했다). 값이 하나로 정해진다 */
        return {at: positions[i] ?? 0, name: got?.status === "ok" ? got.name : `fid:${fid}`};
      }),
    ),
  };
}

/**
 * 바이트 오프셋 자리에 `@이름` 을 끼워 넣는다.
 *
 * 네트워크를 안 타는 순수 함수로 떼어 둔다 — 한국어 본문에서 오프셋이 어긋나는
 * 문제를 고정본 테스트로 잡을 수 있어야 한다.
 */
export function insertAtByteOffsets(
  text: string,
  marks: Array<{at: number; name: string}>,
): string {
  /* 뒤에서부터 넣는다 — 앞에서 넣으면 뒤쪽 오프셋이 밀린다 */
  const ordered = [...marks].sort((a, b) => b.at - a.at);
  let buf = Buffer.from(text, "utf8");
  for (const {at, name} of ordered) {
    const cut = Math.max(0, Math.min(at, buf.length));
    buf = Buffer.concat([buf.subarray(0, cut), Buffer.from(`@${name}`, "utf8"), buf.subarray(cut)]);
  }
  return buf.toString("utf8");
}

/** 축약 해시를 전체 해시로 — 허브의 최근 캐스트를 역순으로 훑는다 */
async function resolveHash(
  fid: number,
  prefix: string,
): Promise<{status: "ok"; hash: string} | {status: "missing"} | {status: "unavailable"}> {
  /* 광고 게시물은 항상 최근이다. 두 페이지면 충분하다 */
  let pageToken = "";
  for (let page = 0; page < 2; page++) {
    const url =
      `${HUB}/v1/castsByFid?fid=${fid}&pageSize=100&reverse=true` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
    const got = await getJson<{messages?: CastMessage[]; nextPageToken?: string}>(url);
    if (!got.ok) return {status: "unavailable"};
    for (const m of got.body.messages ?? []) {
      if (typeof m.hash === "string" && m.hash.toLowerCase().startsWith(prefix)) {
        return {status: "ok", hash: m.hash};
      }
    }
    pageToken = got.body.nextPageToken ?? "";
    if (!pageToken) break;
  }
  return {status: "missing"};
}

async function fetchOnce(ref: string): Promise<ObserveResult> {
  const fetchedAt = Math.floor(Date.now() / 1000);
  const [fname, short] = ref.split("/");
  if (!fname || !short) return {status: "unavailable", reason: "bad ref"};

  const owner = await resolveFid(fname);
  /*
   * ⚠️ **이름이 안 풀리는 것은 글이 없다는 뜻이 아니다.**
   *
   * fname 은 바뀐다. 이름을 바꾼 크리에이터가 예전 주소(`/{옛 이름}/{해시}`)를
   * 내면 살아 있는 캐스트인데도 여기서 걸린다. `resolveFid` 는 허브가 200 을
   * 내줘도 `body.fid` 가 숫자가 아니면 `missing` 을 주므로, 허브가 한 번 흔들린
   * 응답으로도 같은 자리에 온다.
   *
   * 전에는 이걸 `deleted` 로 굳혔다. `deleted` 는 확정 판정이라 `retryObserve` 가
   * 다시 묻지 않고 `/api/payout` 이 `post_deleted` 로 끝내며 게시 접수 자체가
   * 막힌다 — 글은 멀쩡한데 대금 경로가 영영 닫힌다. 바로 아래 `resolveHash` 실패를
   * `unavailable` 로 두는 것과 같은 이유로 여기서도 굳히지 않는다.
   */
  if (owner.status !== "ok") return {status: "unavailable", reason: "could not resolve the name"};

  let full = short;
  if (short.length < 42) {
    const resolved = await resolveHash(owner.fid, short);
    /*
     * 못 찾았다. 최근 200건 안에 없다는 뜻이지 없다는 뜻이 아니다 —
     * `deleted` 로 굳히지 않는다.
     */
    if (resolved.status !== "ok") {
      return {status: "unavailable", reason: "could not resolve the short hash"};
    }
    full = resolved.hash;
  }

  const got = await getJson<CastMessage>(`${HUB}/v1/castById?fid=${owner.fid}&hash=${full}`);
  if (!got.ok) {
    /*
     * ⚠️ 허브는 삭제된 캐스트와 애초에 없던 해시에 **똑같은** NotFound 를 낸다.
     * 400 하나로 삭제를 확정하면 안 되지만, 이 시점에는 (a) 이름이 풀렸고
     * (b) 축약 해시가 그 사람의 최근 글에서 나왔거나 전체 해시를 받은 상태다.
     * 그래도 확정하지 않고 삭제로만 표시한다 — 지급이 아니라 미지급 쪽 판정이다.
     */
    if (got.status === 400 || got.status === 404) return {status: "deleted", postId: ref};
    return {status: "unavailable", reason: `hub responded ${got.status}`};
  }

  const body = got.body.data?.castAddBody;
  if (!body || typeof body.text !== "string") {
    return {status: "unavailable", reason: "unexpected response shape"};
  }

  const text = body.text;
  const mentions = await restoreMentions(text, body.mentions ?? [], body.mentionsPositions ?? []);
  if (!mentions.ok) {
    return {status: "unavailable", reason: `could not resolve the name of fid ${mentions.fid}`};
  }
  const restored = mentions.text;
  const ts = got.body.data?.timestamp;

  const observation: Observation = {
    platform: "farcaster",
    postId: got.body.hash ?? full,
    /* 온체인 IdRegistry 가 발급한 값이다. 절대 안 바뀐다 */
    authorId: String(got.body.data?.fid ?? owner.fid),
    authorHandle: (await resolveFname(owner.fid)) ?? fname,
    text,
    restored: restored.normalize("NFC"),
    canonical: canonicalize(restored.normalize("NFC")),
    /* ⚠️ 허브 시각은 Farcaster epoch 기준이다. Warpcast 쪽은 유닉스 밀리초라 다르다 */
    createdAt: typeof ts === "number" ? ts + FARCASTER_EPOCH : null,
    metrics: {},
    snapshotHash: keccak256(
      toHex(
        JSON.stringify({
          p: "farcaster",
          fid: got.body.data?.fid ?? owner.fid,
          /* 캐스트 해시 자체가 BLAKE3 서명 대상이라 이미 강한 기준점이다 */
          cast: got.body.hash ?? full,
          text: canonicalize(restored),
        }),
      ),
    ),
    fetchedAt,
  };
  return {status: "ok", observation};
}

export async function observeFarcasterPost(ref: string, retries = 3): Promise<ObserveResult> {
  return retryObserve(() => fetchOnce(ref), retries);
}

interface WarpUser {
  result?: {
    user?: {
      fid?: number;
      username?: string;
      followerCount?: number;
      profile?: {bio?: {text?: string}};
    };
  };
}

export async function observeFarcasterProfile(handle: string): Promise<ProfileResult> {
  const name = handle.trim().replace(/^@/, "").toLowerCase();
  if (!FNAME.test(name)) return {status: "unavailable", reason: "not a farcaster name"};

  const got = await getJson<WarpUser>(
    `${WARPCAST}/v2/user-by-username?username=${encodeURIComponent(name)}`,
  );
  if (!got.ok) {
    if (got.status === 400 || got.status === 404) return {status: "missing"};
    return {status: "unavailable", reason: `warpcast responded ${got.status}`};
  }
  const user = got.body.result?.user;
  /*
   * ⚠️ 캐스트 응답 안에 박혀 오는 `author.followerCount` 는 0 으로 오는 경우가
   * 있다. 팔로워는 반드시 이 엔드포인트에서 따로 읽는다.
   */
  if (!user || typeof user.followerCount !== "number") {
    return {status: "unavailable", reason: "no follower count in the response"};
  }

  return {
    status: "ok",
    profile: {
      handle: user.username ?? name,
      authorId: typeof user.fid === "number" ? String(user.fid) : "",
      followers: user.followerCount,
      /* 정확한 값이다. 자르지 않는다 */
      resolution: 1,
      bio: user.profile?.bio?.text ?? "",
      createdAt: null,
      snapshotHash: keccak256(
        toHex(JSON.stringify({p: "farcaster", fid: user.fid, followers: user.followerCount})),
      ),
      fetchedAt: Math.floor(Date.now() / 1000),
    },
  };
}

interface VerificationMessage {
  data?: {
    verificationAddAddressBody?: {address?: string; protocol?: string};
  };
}

/** 이 계정에 붙어 있는 이더리움 주소 전부 */
export async function verifiedAddresses(
  fid: number,
): Promise<{status: "ok"; addresses: string[]} | {status: "unavailable"}> {
  const got = await getJson<{messages?: VerificationMessage[]}>(
    `${HUB}/v1/verificationsByFid?fid=${fid}`,
  );
  if (!got.ok) return {status: "unavailable"};
  const addresses = (got.body.messages ?? [])
    .map((m) => m.data?.verificationAddAddressBody)
    /* ⚠️ 같은 필드에 Solana 주소가 섞여 온다. 0x 로 시작하지 않는 값이 그대로 있다 */
    .filter((b) => b?.protocol === "PROTOCOL_ETHEREUM" && typeof b.address === "string")
    .map((b) => (b!.address as string).toLowerCase());
  return {status: "ok", addresses};
}

/**
 * 지갑 대조로 소유를 증명한다 — 코드 게시가 필요 없다.
 *
 * ⚠️ verification 은 취소될 수 있다. 참여 시점에 통과했어도 지급 시점에 사라져
 * 있을 수 있는데, 지금은 인증 시점의 사실만 체인에 남는다.
 */
async function proveByWallet(
  handle: string,
  address: string,
): Promise<
  | {status: "ok"; authorId: string; handle: string; sourceHash: string}
  | {status: "rejected"; code: OwnershipReject}
  | {status: "missing"}
  | {status: "unavailable"; reason: string}
> {
  const owner = await resolveFid(handle);
  if (owner.status === "missing") return {status: "missing"};
  if (owner.status !== "ok") return {status: "unavailable", reason: "could not resolve the name"};

  const seen = await verifiedAddresses(owner.fid);
  if (seen.status !== "ok") return {status: "unavailable", reason: "could not read verifications"};

  if (!seen.addresses.includes(address.toLowerCase())) {
    return {status: "rejected", code: "no_wallet_verification"};
  }

  return {
    status: "ok",
    authorId: String(owner.fid),
    handle: (await resolveFname(owner.fid)) ?? handle,
    sourceHash: keccak256(
      toHex(
        JSON.stringify({
          p: "farcaster",
          fid: owner.fid,
          address: address.toLowerCase(),
          /* 무엇을 근거로 통과시켰는지 — 주소 목록 자체를 남긴다 */
          verified: [...seen.addresses].sort(),
        }),
      ),
    ),
  };
}

export const farcasterAdapter: ObserveAdapter = {
  platform: "farcaster",
  onchain: "Farcaster",
  /* 프로토콜 자신의 허브라 공식 API 급이다 */
  sourceKind: SourceKind.OFFICIAL_API,
  ownership: "wallet_proof",
  hosts: HOSTS,
  parseRef: parseFarcasterRef,
  parseHandle: parseFarcasterHandle,
  observePost: (ref) => observeFarcasterPost(ref),
  observeProfile: (handle) => observeFarcasterProfile(handle),
  proveByWallet,
};
