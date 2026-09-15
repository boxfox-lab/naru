/**
 * TikTok 게시물·계정 관측 — 서버 전용.
 *
 * ⚠️ **이 매체는 IP 를 탄다.** 여기 적힌 실측은 전부 국내 가정용 IP 에서 잰
 * 것이다 (2026-09-07). 일반 프로필 페이지(`tiktok.com/@handle`)는 그 IP 에서도
 * 이미 WAF 챌린지(1,462바이트)를 돌려준다 — 데이터센터 IP 에서는 `/embed/@` 와
 * 영상 상세까지 막힐 수 있다. **배포 호스트에서 먼저 확인하고 켠다**
 * (`pnpm check:live`). oembed 만 남으면 게시 시각도 작성자 id 도 못 얻어서
 * 관측이 성립하지 않는다.
 *
 * ⚠️ **어테스터에는 아직 이 매체가 없다.** 지급은 `web/pages/api/payout.ts` 가
 * 하므로 동작에 구멍은 없지만, 어테스터 CLI 로는 이 매체를 관측할 수 없다.
 *
 * ⚠️ **없는 영상도 HTTP 200 이다.** 본문의 `statusCode` 를 봐야 한다 —
 * `res.ok` 로 분기하면 삭제된 글을 정상 관측으로 읽는다.
 *
 * ⚠️ **oembed 로 판정하지 않는다.** 400 하나로 삭제·비공개·오타·`www` 누락
 * 정규화 실패를 전부 뭉친다. 그걸 삭제로 처리하면 우리 정규화 실수가 미지급이
 * 된다. oembed 는 교차 확인용이다.
 */

import {keccak256, toHex} from "viem";
import {decodeEntities, normalize} from "./html";
import {
  SourceKind,
  canonicalize,
  retryObserve,
  significandResolution,
  type ObserveAdapter,
  type ObserveResult,
  type Observation,
  type ParseResult,
  type ProfileResult,
} from "./types";

const HOSTS = ["tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"];
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const HANDLE = /^[A-Za-z0-9._]{1,24}$/;

/**
 * 팔로워가 이 값 이상이면 유효숫자 3자리로 반올림된다 (실측).
 * 아래로는 정확한 값이 온다 — `@solana` 6,987 이 그대로 왔다.
 */
const ROUNDED_ABOVE = 10_000;

/** `tiktok.com/@{handle}/video/{id}` · `/photo/{id}` */
export function parseTikTokRef(input: string): ParseResult {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return {ok: false, code: "bad_post_url"};
  }
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (!HOSTS.includes(host)) return {ok: false, code: "unsupported_host"};

  /*
   * ⚠️ 단축 링크(`vm.tiktok.com/…`)는 받지 않는다. 앱에서 공유하면 기본이 이
   * 형태다. 여기서 302 를 따라가면 파싱이 네트워크를 타게 되는데, 그러면
   * "주소가 틀렸다" 와 "지금 못 읽는다" 가 같은 자리에서 섞인다 — 크리에이터에게
   * 링크를 펴서 다시 넣으라고 말하는 편이 정직하다.
   */
  if (host === "vm.tiktok.com" || host === "vt.tiktok.com") return {ok: false, code: "short_link"};

  const parts = url.pathname.split("/").filter(Boolean);
  /* `/t/{code}` 도 단축 링크다 */
  if (parts[0] === "t") return {ok: false, code: "short_link"};

  const id = parts.find((p, i) => (parts[i - 1] === "video" || parts[i - 1] === "photo") && /^\d{6,25}$/.test(p));
  return id ? {ok: true, ref: id} : {ok: false, code: "bad_post_url"};
}

export function parseTikTokHandle(input: string): ParseResult {
  const bare = input.trim().replace(/^@/, "");
  if (HANDLE.test(bare)) return {ok: true, ref: bare};
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return {ok: false, code: "bad_post_url"};
  }
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (!HOSTS.includes(host)) return {ok: false, code: "unsupported_host"};
  const seg = url.pathname.split("/").filter(Boolean).find((p) => p.startsWith("@"));
  const handle = (seg ?? "").replace(/^@/, "");
  return HANDLE.test(handle) ? {ok: true, ref: handle} : {ok: false, code: "bad_post_url"};
}

/** 페이지에 박힌 JSON 블록을 꺼낸다 */
function scriptJson<T>(html: string, id: string): T | null {
  const re = new RegExp(`<script id="${id}"[^>]*>([\\s\\S]*?)</script>`, "i");
  const m = html.match(re);
  if (!m?.[1]) return null;
  try {
    return JSON.parse(m[1]) as T;
  } catch {
    return null;
  }
}

interface DetailScope {
  __DEFAULT_SCOPE__?: {
    "webapp.video-detail"?: {
      statusCode?: number;
      itemInfo?: {
        itemStruct?: {
          id?: string;
          desc?: string;
          createTime?: string;
          privateItem?: boolean;
          secret?: boolean;
          author?: {id?: string; uniqueId?: string};
          stats?: {diggCount?: number; commentCount?: number; shareCount?: number; playCount?: number};
        };
      };
    };
  };
}

/** 상세 페이지를 관측으로 바꾼다. 파싱만 한다 — 테스트가 고정본으로 직접 부른다 */
export function parseTikTokDetail(html: string, ref: string, fetchedAt: number): ObserveResult {
  /* WAF 챌린지는 짧고 JSON 블록이 없다. 삭제로 굳히지 않는다 */
  const data = scriptJson<DetailScope>(html, "__UNIVERSAL_DATA_FOR_REHYDRATION__");
  if (!data) return {status: "unavailable", reason: "no page data (blocked or changed)"};

  const detail = data.__DEFAULT_SCOPE__?.["webapp.video-detail"];
  if (!detail) return {status: "unavailable", reason: "no video-detail scope"};

  /*
   * ⚠️ 여기가 판정 자리다. `10204` = item doesn't exist. HTTP 는 200 이다.
   * `statusCode` 를 모르는 값으로 받으면 삭제로 굳히지 않는다.
   */
  if (detail.statusCode === 10204) return {status: "deleted", postId: ref};
  if (detail.statusCode !== 0) {
    return {status: "unavailable", reason: `tiktok statusCode ${detail.statusCode}`};
  }

  const item = detail.itemInfo?.itemStruct;
  if (!item || typeof item.desc !== "string" || !item.author?.uniqueId) {
    return {status: "unavailable", reason: "unexpected response shape"};
  }
  /* 비공개 글의 실제 응답을 확인하지 못했다. 확정 판정에 쓰지 않는다 */
  if (item.privateItem || item.secret) {
    return {status: "unavailable", reason: "the post is not public"};
  }

  const text = normalize(decodeEntities(item.desc));
  const at = Number(item.createTime);

  const observation: Observation = {
    platform: "tiktok",
    postId: item.id ?? ref,
    authorId: item.author.id ?? "",
    authorHandle: item.author.uniqueId,
    text,
    /* TikTok 은 링크를 줄이지 않는다. 캡션의 URL 이 원문 그대로다 */
    restored: text,
    canonical: canonicalize(text),
    createdAt: Number.isFinite(at) ? at : null,
    metrics: {
      like: item.stats?.diggCount,
      reply: item.stats?.commentCount,
      share: item.stats?.shareCount,
      view: item.stats?.playCount,
    },
    /*
     * ⚠️ 응답 원문을 해시하면 안 된다. 썸네일 URL 에 `x-expires`/`x-signature` 가
     * 붙어 있고 하루 단위로 갈린다 — 제3자가 하루 뒤에 같은 주소를 쳐도 값이
     * 달라져서, 재대조라는 이 값의 목적이 사라진다.
     */
    snapshotHash: keccak256(
      toHex(
        JSON.stringify({
          p: "tiktok",
          post: item.id ?? ref,
          author: item.author.id ?? "",
          handle: item.author.uniqueId,
          text: canonicalize(text),
        }),
      ),
    ),
    fetchedAt,
  };
  return {status: "ok", observation};
}

async function fetchOnce(ref: string): Promise<ObserveResult> {
  const fetchedAt = Math.floor(Date.now() / 1000);
  /*
   * 경로의 핸들은 무시된다 — 응답이 진짜 작성자를 준다 (실측: `@x` 로 물어도
   * duolingo 가 나온다). 그래서 크리에이터가 낸 주소의 핸들을 믿지 않아도 된다.
   */
  const url = `https://www.tiktok.com/@x/video/${encodeURIComponent(ref)}`;

  let html: string;
  try {
    const res = await fetch(url, {
      headers: {"User-Agent": UA, Accept: "text/html"},
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 429) return {status: "unavailable", reason: "rate limited (429)"};
    if (!res.ok) return {status: "unavailable", reason: `HTTP ${res.status}`};
    html = await res.text();
  } catch (err) {
    return {status: "unavailable", reason: `network error: ${(err as Error).message}`};
  }

  return parseTikTokDetail(html, ref, fetchedAt);
}

export async function observeTikTokPost(ref: string, retries = 3): Promise<ObserveResult> {
  return retryObserve(() => fetchOnce(ref), retries);
}

interface EmbedState {
  source?: {
    data?: Record<
      string,
      {
        userInfo?: {
          id?: string;
          uniqueId?: string;
          followerCount?: number;
          signature?: string;
          privateAccount?: boolean;
        };
      }
    >;
  };
}

/** 임베드 프로필 페이지를 계정 관측으로 바꾼다 */
export function parseTikTokProfile(html: string, handle: string, fetchedAt: number): ProfileResult {
  const state = scriptJson<EmbedState>(html, "__FRONTITY_CONNECT_STATE__");
  if (!state) return {status: "unavailable", reason: "no page state (blocked or changed)"};

  const bucket = state.source?.data ?? {};
  const info =
    bucket[`/embed/@${handle}`]?.userInfo ??
    Object.values(bucket).find((v) => v?.userInfo?.uniqueId)?.userInfo;

  /*
   * ⚠️ 없는 핸들은 `userInfo` 에 `uniqueId` 만 온다. 그런데 **핸들을 바꾼 계정도
   * 같은 모양**이라, 이걸 `missing` 으로 굳히면 이미 인증한 크리에이터가 조건
   * 미달로 떨어진다. id 로 되짚는 무인증 경로가 없어서 구분할 방법도 없다 —
   * `unavailable` 로 두고 재인증을 요청한다.
   */
  if (!info || typeof info.followerCount !== "number" || !info.id) {
    return {status: "unavailable", reason: "no account data (renamed or gone)"};
  }

  const followers = info.followerCount;
  return {
    status: "ok",
    profile: {
      handle: info.uniqueId ?? handle,
      authorId: info.id,
      followers,
      /*
       * ⚠️ 10,000 이상은 유효숫자 3자리로 반올림된다. 조건 임계값이 이 눈금 안에
       * 들면 `core/qualification.ts` 가 통과도 미달도 선언하지 않는다.
       */
      resolution: significandResolution(followers, ROUNDED_ABOVE),
      bio: normalize(info.signature ?? ""),
      createdAt: null,
      snapshotHash: keccak256(
        toHex(JSON.stringify({p: "tiktok", id: info.id, followers})),
      ),
      fetchedAt,
    },
  };
}

export async function observeTikTokProfile(handle: string): Promise<ProfileResult> {
  const name = handle.trim().replace(/^@/, "");
  if (!HANDLE.test(name)) return {status: "unavailable", reason: "not a handle"};

  let html: string;
  try {
    /* ⚠️ 일반 프로필 페이지는 WAF 챌린지다. `/embed/@` 로 우회한다 */
    const res = await fetch(`https://www.tiktok.com/embed/@${encodeURIComponent(name)}`, {
      headers: {"User-Agent": UA, Accept: "text/html"},
      signal: AbortSignal.timeout(20_000),
    });
    /* 없는 핸들은 400 이다. 핸들을 바꾼 계정도 400 이라 `missing` 으로 굳히지 않는다 */
    if (!res.ok && res.status !== 400) {
      return {status: "unavailable", reason: `HTTP ${res.status}`};
    }
    html = await res.text();
  } catch (err) {
    return {status: "unavailable", reason: (err as Error).message};
  }

  return parseTikTokProfile(html, name, Math.floor(Date.now() / 1000));
}

export const tiktokAdapter: ObserveAdapter = {
  platform: "tiktok",
  onchain: "TikTok",
  sourceKind: SourceKind.WEB_PREVIEW,
  /* 소개글에 코드를 넣는다. 영상을 하나 올리게 하는 건 마찰이 너무 크다 */
  ownership: "bio_code",
  hosts: HOSTS,
  parseRef: parseTikTokRef,
  parseHandle: parseTikTokHandle,
  observePost: (ref) => observeTikTokPost(ref),
  observeProfile: (handle) => observeTikTokProfile(handle),
  /* 화면값이 유효숫자 3자리로 잘린다. 값만 남아 있어도 눈금을 되계산할 수 있다 */
  followersResolution: (followers) => significandResolution(followers, ROUNDED_ABOVE),
};
