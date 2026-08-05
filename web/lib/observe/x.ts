/**
 * X 게시물 관측 — 서버 전용.
 *
 * ⚠️ `attestor/src/observe/x/syndication.ts` 와 같은 엔드포인트·같은 판정을 쓴다.
 * 한쪽만 고치면 화면이 "확인됨"이라고 한 게시물을 어테스터가 지급 불가로 판정한다.
 * 둘 다 고칠 것. (합치지 못하는 이유: `web/` 과 `attestor/` 는 독립된 pnpm
 * 프로젝트라 Jenkins 빌드가 `web/` 만 설치한다. 어테스터 소스를 끌어오면 빌드가 깨진다.)
 *
 * 브라우저에서 직접 부를 수 없다 — CDN이 CORS 헤더를 주지 않는다. 그래서 API 라우트가 있다.
 */

import {keccak256, toHex} from "viem";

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

export interface XObservation {
  postId: string;
  authorHandle: string;
  /** 게시본 원문. t.co 축약이 그대로 들어 있다 */
  text: string;
  /**
   * t.co를 원본 링크로 되돌린 본문. **줄바꿈은 살려 둔다.**
   * "첫 3줄 안에 노출" 같은 규칙이 있어서, 줄을 뭉개면 판정이 달라진다.
   * 규칙 판정은 이걸 쓴다.
   */
  restored: string;
  /** 위에서 줄바꿈·연속 공백까지 정리한 것. 해시와 동일성 대조용이다 */
  canonical: string;
  createdAt: number | null;
  metrics: {like?: number; reply?: number};
  /** 관측 원문의 해시. 제3자가 같은 주소를 다시 쳐서 대조하는 기준점 */
  snapshotHash: string;
  fetchedAt: number;
}

/**
 * 관측 결과 3분기.
 *
 * ⚠️ `unavailable` 과 `deleted` 를 절대 합치지 말 것.
 * 이 CDN은 멀쩡한 게시물에도 빈 200을 돌려줄 때가 있다. 그걸 삭제로 처리하면
 * 크리에이터가 일하고도 못 받는다 — 우리가 파는 것의 정반대다 (RULES.md §3.2).
 */
export type ObserveResult =
  | {status: "ok"; observation: XObservation}
  | {status: "deleted"; postId: string}
  | {status: "unavailable"; reason: string};

interface TweetResult {
  __typename?: string;
  id_str?: string;
  text?: string;
  created_at?: string;
  favorite_count?: number;
  conversation_count?: number;
  user?: {id_str?: string; screen_name?: string};
  entities?: {
    urls?: Array<{url?: string; expanded_url?: string}>;
    media?: Array<{url?: string}>;
  };
  tombstone?: unknown;
}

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

/** 해시·동일성 대조용. 줄바꿈까지 공백 하나로 눕힌다 */
function canonicalize(restored: string): string {
  return restored.replace(/\s+/g, " ").trim();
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

  const restored = restore(json.text, urls, mediaUrls);

  return {
    status: "ok",
    observation: {
      postId: json.id_str ?? postId,
      authorHandle: json.user.screen_name,
      text: json.text,
      restored,
      canonical: canonicalize(restored),
      createdAt: json.created_at ? Math.floor(Date.parse(json.created_at) / 1000) : null,
      metrics: {like: json.favorite_count, reply: json.conversation_count},
      snapshotHash: keccak256(toHex(buf)),
      fetchedAt,
    },
  };
}

/** 관측 실패는 재시도한다. 삭제는 확정 판정이라 재시도하지 않는다 */
export async function observeXPost(postId: string, retries = 3): Promise<ObserveResult> {
  let last = "unknown";
  for (let attempt = 1; attempt <= retries; attempt++) {
    const result = await fetchOnce(postId);
    if (result.status !== "unavailable") return result;
    last = result.reason;
    if (attempt < retries) await new Promise((f) => setTimeout(f, 400 * attempt));
  }
  return {status: "unavailable", reason: `failed after ${retries} attempts: ${last}`};
}
