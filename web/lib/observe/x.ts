/**
 * X 게시물 관측 — 서버 전용.
 *
 * ⚠️ `attestor/src/observe/x/syndication.ts` 와 같은 엔드포인트·같은 판정을 쓴다.
 * 한쪽만 고치면 화면이 "확인됨"이라고 한 게시물을 어테스터가 지급 불가로 판정한다.
 * 둘 다 고칠 것. (합치지 못하는 이유: `web/` 과 `attestor/` 는 독립된 pnpm
 * 프로젝트라 Jenkins 빌드가 `web/` 만 설치한다. 어테스터 소스를 끌어오면 빌드가 깨진다.)
 *
 * 2026-12-19 부터 syndication 이 403 이라 그때만 FxTwitter 예비 경로로 읽는다(`parseFxTweet`).
 * 어테스터 CLI(`attestor/`)는 지급 경로가 아니어서 이번에는 고치지 않았다.
 *
 * 브라우저에서 직접 부를 수 없다 — CDN이 CORS 헤더를 주지 않는다. 그래서 API 라우트가 있다.
 */

import {keccak256, toHex} from "viem";
import {
  SourceKind,
  canonicalize,
  retryObserve,
  type ObserveAdapter,
  type ObserveResult,
  type Observation,
  type ParseResult,
} from "./types";
import {observeXProfile} from "./xProfile";

const ENDPOINT = "https://cdn.syndication.twimg.com/tweet-result";

/** 임베드 위젯이 쓰는 토큰 파생식. 게시물 ID에서 결정적으로 계산된다 */
function deriveToken(id: string): string {
  return ((Number(id) / 1e15) * Math.PI).toString(6 ** 2).replace(/(0+|\.)/g, "");
}

const FEATURES = [
  "tfw_timeline_list:",
  "tfw_follower_count_sunset:true",
  "tfw_tweet_edit_backend:on",
  "tfw_refsrc_session:on",
  "tfw_show_business_verified_badge:on",
  "tfw_duplicate_scribes_to_settings:on",
  "tfw_show_blue_verified_badge:on",
  "tfw_legacy_timeline_sunset:true",
  "tfw_show_gov_verified_badge:on",
  "tfw_show_business_affiliate_badge:on",
  "tfw_tweet_edit_frontend:on",
].join(";");

/** https://x.com/{handle}/status/{id} 에서 게시물 ID를 뽑는다 */
export function parseXPostId(input: string): string {
  const trimmed = input.trim();
  /* 초창기 트윗은 ID가 한두 자리다 (jack/status/20). 상한만 둔다 */
  if (/^\d{1,25}$/.test(trimmed)) return trimmed;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("not a post url");
  }

  const host = url.hostname.replace(/^www\./, "");
  if (!["x.com", "twitter.com", "mobile.x.com", "mobile.twitter.com"].includes(host)) {
    throw new Error("not an X (Twitter) post url");
  }

  const match = url.pathname.match(/\/status(?:es)?\/(\d{1,25})/);
  if (!match?.[1]) throw new Error("no post id found in the url");
  return match[1];
}

/** 어댑터 경계가 쓰는 모양. 던지지 않고 코드를 돌려준다 */
function parseRef(input: string): ParseResult {
  try {
    return {ok: true, ref: parseXPostId(input)};
  } catch (err) {
    const message = (err as Error).message;
    return {ok: false, code: message.includes("not an X") ? "unsupported_host" : "bad_post_url"};
  }
}

interface TweetResult {
  __typename?: string;
  id_str?: string;
  text?: string;
  created_at?: string;
  /**
   * 본문 중 화면에 보이는 구간 (코드 포인트 기준).
   * 답글은 원글 참여자 `@` 가 본문 앞에 **자동으로** 붙고, 그 끝이 시작점이다.
   */
  display_text_range?: [number, number];
  /** 고친 글이면 판 id 들이 순서대로 온다. 마지막이 최신판이다 */
  edit_control?: {edit_tweet_ids?: string[]};
  favorite_count?: number;
  conversation_count?: number;
  user?: {id_str?: string; screen_name?: string};
  /** 답글이면 대상 글 id. 우리 계정 글로 실측했다 (2026-10-10) */
  in_reply_to_status_id_str?: string;
  /** 인용한 글. 임베드 위젯이 인용 카드를 그리는 데 쓰는 칸이다 */
  quoted_tweet?: {id_str?: string};
  quoted_status_id_str?: string;
  entities?: {
    urls?: Array<{url?: string; expanded_url?: string}>;
    media?: Array<{url?: string}>;
  };
  /** 붙은 사진 · 영상 (`type` photo · video · animated_gif). 실측 2026-12-01 */
  mediaDetails?: Array<{type?: string}>;
  tombstone?: unknown;
}

/** 붙은 것 중 사진 수 — 두 경로(syndication `mediaDetails` · FxTwitter `media.all`) 모두 `type: "photo"` 로 적는다 */
const countPhotos = (list: unknown): number => (Array.isArray(list) ? list.filter((m) => (m as {type?: unknown} | null)?.type === "photo").length : 0);

/**
 * 본문 정규화 — 승인본과 게시본이 같은 해시를 내게 만든다.
 * X는 게시할 때 본문의 링크를 t.co로 바꾼다. 그대로 두면 초안에 적은 링크가
 * 게시본에서 사라진 것처럼 보여서, 링크 규칙이 항상 실패한다.
 * (`attestor/src/rules/normalize.ts` 와 같은 규칙)
 */
function restore(
  text: string,
  urls: Array<{shortUrl: string; expandedUrl: string}>,
  mediaUrls: string[],
): string {
  let out = text;
  for (const {shortUrl, expandedUrl} of urls) out = out.split(shortUrl).join(expandedUrl);
  /* 미디어 링크는 플랫폼이 붙인 것이라 초안에 없다 */
  for (const mediaUrl of mediaUrls) out = out.split(mediaUrl).join("");
  return out.normalize("NFC");
}

async function fetchOnce(postId: string): Promise<ObserveResult> {
  const url = `${ENDPOINT}?id=${encodeURIComponent(postId)}&lang=en&features=${encodeURIComponent(FEATURES)}&token=${deriveToken(postId)}`;
  const fetchedAt = Math.floor(Date.now() / 1000);

  let res: Response;
  try {
    res = await fetch(url, {
      /* 임베드 위젯과 같은 컨텍스트로 요청한다 */
      headers: {"User-Agent": "Mozilla/5.0 (compatible; NaruAttestor/0.1)", Accept: "application/json"},
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    return {status: "unavailable", reason: `network error: ${(err as Error).message}`};
  }

  /* 404는 삭제·비공개·없음. 셋을 구분할 수 없으므로 같이 다룬다 (PROTOCOL.md §6.5) */
  if (res.status === 404) return {status: "deleted", postId};
  if (res.status === 429) return {status: "unavailable", reason: "rate limited (429)"};
  if (!res.ok) return {status: "unavailable", reason: `HTTP ${res.status}`};

  const buf = new Uint8Array(await res.arrayBuffer());
  /* ⚠️ 빈 200 — 이 엔드포인트의 알려진 결함이다. 삭제가 아니라 관측 실패다 */
  if (buf.byteLength === 0) return {status: "unavailable", reason: "empty response (200)"};

  let json: TweetResult;
  try {
    json = JSON.parse(new TextDecoder().decode(buf)) as TweetResult;
  } catch {
    return {status: "unavailable", reason: "could not read the response"};
  }

  if (json.__typename === "TweetTombstone" || json.tombstone) return {status: "deleted", postId};
  if (!json.user?.screen_name || typeof json.text !== "string") {
    return {status: "unavailable", reason: "unexpected response shape"};
  }

  const urls = (json.entities?.urls ?? [])
    .filter((u): u is {url: string; expanded_url: string} => !!u.url && !!u.expanded_url)
    .map((u) => ({shortUrl: u.url, expandedUrl: u.expanded_url}));
  const mediaUrls = (json.entities?.media ?? []).map((m) => m.url).filter((u): u is string => !!u);

  /*
   * 답글 앞에 X 가 자동으로 붙인 `@` 는 판정에서 뺀다. 그대로 두면 프로젝트를 태그한
   * 스레드에 답글만 달아도 태그 규칙이 통과한다 — 쓴 사람이 태그한 게 아니다.
   * 인덱스는 코드 포인트라 `Array.from` 으로 자른다 (UTF-16 로 자르면 이모지에서 어긋난다).
   */
  const restored = restore(visibleText(json.text, json.display_text_range), urls, mediaUrls);

  const observation: Observation = {
    platform: "x",
    postId: json.id_str ?? postId,
    /* 응답에 있는데 안 쓰고 있었다. 핸들은 바뀌고 재사용되므로 이게 있어야 대조가 선다 */
    authorId: json.user.id_str ?? "",
    authorHandle: json.user.screen_name,
    text: json.text,
    restored,
    canonical: canonicalize(restored),
    createdAt: json.created_at ? Math.floor(Date.parse(json.created_at) / 1000) : null,
    superseded: isSuperseded(json.id_str ?? postId, json.edit_control?.edit_tweet_ids),
    replyTo: json.in_reply_to_status_id_str ?? null,
    quoted: json.quoted_tweet?.id_str ?? json.quoted_status_id_str ?? null,
    /* 인용한 글의 사진은 안 센다 — 그 칸은 `quoted_tweet` 안에 따로 온다 */
    media: Math.max(json.mediaDetails?.length ?? 0, json.entities?.media?.length ?? 0),
    /* 붙은 것은 있는데 종류를 안 알려 주면 모르는 것이다 — 0 으로 적지 않는다 */
    photos: !json.mediaDetails && json.entities?.media?.length ? undefined : countPhotos(json.mediaDetails),
    metrics: {like: json.favorite_count, reply: json.conversation_count},
    /*
     * ⚠️ X 만 응답 바이트를 그대로 해시한다. 이미 지급된 기록들이 이 계산으로
     * 남아 있어서, 바꾸면 그것들과 대조가 안 된다. 새로 붙는 매체는 뽑아낸
     * 부분집합을 해시한다 (`observe/types.ts` 의 `snapshotHash` 주석).
     */
    snapshotHash: keccak256(toHex(buf)),
    fetchedAt,
  };

  return {status: "ok", observation};
}

/**
 * 예비 경로 — FxTwitter 공개 API (`api.fxtwitter.com`).
 *
 * 2026-12-19 새벽부터 syndication `tweet-result` 가 모든 글에 403 을 낸다(이 맥·운영 서버
 * 모두, 2006년 글 `20` 까지). 그 뒤로 트윗 미션 지급이 전 캠페인에서 멎었다. 그래서
 * syndication 이 막혔을 때만 이쪽으로 읽는다 (2026-12-21 사용자 결정 — 무료 예비 경로).
 *
 * ⚠️ 제3자 서비스다. 그래서 어테스테이션에 `SourceKind.THIRDPARTY` 로 남기고,
 * 응답의 글 id 가 요청한 id 와 다르면 버린다. 404 는 **삭제로 보지 않는다** —
 * 제3자의 "없음" 으로 크리에이터를 떨어뜨리지 않는다 (RULES.md §3.2). 관측 실패로 둔다.
 *
 * 본문 칸은 syndication 과 같은 뜻으로 맞춘다: `raw_text.text` 가 t.co 그대로의 본문이고
 * `display_text_range` 도 같은 코드 포인트 구간이다. t.co 는 `url` facet 의 `replacement` 로,
 * 미디어 링크는 `media` facet 의 `original` 로 되돌린다. 고친 글 정보는 없어서 `superseded`
 * 는 비워 둔다 (모른다는 뜻).
 */
const FX_ENDPOINT = "https://api.fxtwitter.com/status/";

interface FxFacet {
  type?: string;
  original?: string;
  replacement?: string;
}
interface FxTweet {
  id?: string;
  text?: string;
  raw_text?: {text?: string; display_text_range?: [number, number]; facets?: FxFacet[]};
  author?: {id?: string; screen_name?: string};
  created_timestamp?: number;
  replying_to_status?: string | null;
  quote?: {id?: string};
  media?: {all?: unknown[]};
  likes?: number;
  replies?: number;
  retweets?: number;
  views?: number | null;
}

/** 응답 바이트 → 관측. 네트워크와 떼어 둬서 고정 응답으로 시험한다 */
export function parseFxTweet(buf: Uint8Array, postId: string, fetchedAt: number): ObserveResult {
  let body: {code?: number; tweet?: FxTweet | null};
  try {
    body = JSON.parse(new TextDecoder().decode(buf)) as typeof body;
  } catch {
    return {status: "unavailable", reason: "fxtwitter: could not read the response"};
  }
  const t = body.tweet;
  if (!t) return {status: "unavailable", reason: `fxtwitter: no tweet (code ${body.code ?? "?"})`};
  if (t.id !== postId) return {status: "unavailable", reason: "fxtwitter: post id mismatch"};
  const raw = t.raw_text?.text;
  /* 작성자 id 가 없으면 핸들로만 대조하게 된다 — 핸들은 풀렸다 다시 쓰인다. 받지 않는다 */
  if (!t.author?.screen_name || !t.author.id || typeof raw !== "string") {
    return {status: "unavailable", reason: "fxtwitter: unexpected response shape"};
  }

  const facets = t.raw_text?.facets ?? [];
  const urls = facets
    .filter((f) => f.type === "url" && !!f.original && !!f.replacement)
    .map((f) => ({shortUrl: f.original!, expandedUrl: f.replacement!}));
  const mediaUrls = facets.filter((f) => f.type === "media" && !!f.original).map((f) => f.original!);
  const restored = restore(visibleText(raw, t.raw_text?.display_text_range), urls, mediaUrls);

  /* 조회수 · 좋아요처럼 매번 바뀌는 칸은 빼고 해시한다 — 제3자가 다시 쳐도 같은 값이 나오게 */
  const snapshot = JSON.stringify({
    id: t.id,
    authorId: t.author.id,
    handle: t.author.screen_name,
    text: raw,
    createdAt: t.created_timestamp ?? null,
    replyTo: t.replying_to_status ?? null,
    quoted: t.quote?.id ?? null,
  });

  const observation: Observation = {
    platform: "x",
    postId: t.id,
    authorId: t.author.id,
    authorHandle: t.author.screen_name,
    text: raw,
    restored,
    canonical: canonicalize(restored),
    createdAt: typeof t.created_timestamp === "number" ? t.created_timestamp : null,
    replyTo: t.replying_to_status ?? null,
    quoted: t.quote?.id ?? null,
    media: Array.isArray(t.media?.all) ? t.media.all.length : 0,
    photos: countPhotos(t.media?.all),
    metrics: {like: t.likes, reply: t.replies, share: t.retweets, view: t.views ?? undefined},
    snapshotHash: keccak256(toHex(snapshot)),
    fetchedAt,
    sourceKind: SourceKind.THIRDPARTY,
  };
  return {status: "ok", observation};
}

async function fetchFxOnce(postId: string): Promise<ObserveResult> {
  const fetchedAt = Math.floor(Date.now() / 1000);
  let res: Response;
  try {
    res = await fetch(`${FX_ENDPOINT}${encodeURIComponent(postId)}`, {
      headers: {"User-Agent": "NaruAttestor/0.1", Accept: "application/json"},
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    return {status: "unavailable", reason: `fxtwitter network error: ${(err as Error).message}`};
  }
  if (res.status === 404) return {status: "unavailable", reason: "fxtwitter: not found (404)"};
  if (!res.ok) return {status: "unavailable", reason: `fxtwitter: HTTP ${res.status}`};
  return parseFxTweet(new Uint8Array(await res.arrayBuffer()), postId, fetchedAt);
}

/**
 * 관측 실패는 재시도한다. 삭제는 확정 판정이라 재시도하지 않는다.
 * syndication 이 **403 으로 막혔을 때만** 예비 경로로 넘어간다 — 삭제(404) · 빈 응답 같은
 * 다른 결과는 원래대로 둔다.
 */
export async function observeXPost(postId: string, retries = 3): Promise<ObserveResult> {
  return retryObserve(async () => {
    const primary = await fetchOnce(postId);
    return primary.status === "unavailable" && primary.reason === "HTTP 403" ? fetchFxOnce(postId) : primary;
  }, retries);
}

/** `https://x.com/{handle}` 또는 `@handle` */
function parseHandle(input: string): ParseResult {
  const trimmed = input.trim().replace(/^@/, "");
  if (/^[A-Za-z0-9_]{1,15}$/.test(trimmed)) return {ok: true, ref: trimmed};
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return {ok: false, code: "bad_post_url"};
  }
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (!["x.com", "twitter.com", "mobile.x.com", "mobile.twitter.com"].includes(host)) {
    return {ok: false, code: "unsupported_host"};
  }
  const handle = url.pathname.split("/").filter(Boolean)[0] ?? "";
  return /^[A-Za-z0-9_]{1,15}$/.test(handle)
    ? {ok: true, ref: handle}
    : {ok: false, code: "bad_post_url"};
}

export const xAdapter: ObserveAdapter = {
  platform: "x",
  /* 이미 예치된 캠페인들이 이 표기를 쓰고 있다. 바꿀 수 없다 */
  onchain: "X",
  sourceKind: SourceKind.SYNDICATION,
  ownership: "post_code",
  hosts: ["x.com", "twitter.com", "mobile.x.com", "mobile.twitter.com"],
  parseRef,
  parseHandle,
  observePost: (ref) => observeXPost(ref),
  observeProfile: (handle) => observeXProfile(handle),
};

/** 답글 앞에 자동으로 붙은 `@` 를 뺀 본문. 인덱스는 코드 포인트다 (위 `observePost` 주석) */
export function visibleText(text: string, range?: [number, number]): string {
  const start = range?.[0] ?? 0;
  return start > 0 ? Array.from(text).slice(start).join("") : text;
}

/** 판 목록이 있고 마지막이 이 글이 아니면, 이 글은 고쳐진 옛 판이다 */
export function isSuperseded(id: string, versions?: string[]): boolean {
  return Array.isArray(versions) && versions.length > 0 && versions[versions.length - 1] !== id;
}
