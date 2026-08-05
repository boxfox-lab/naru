/**
 * X 프로필 관측 — 팔로워 수.
 *
 * 자격 조건("팔로워 1000명 이상")을 어테스터가 **직접 읽어서** 판정하기 위한 소스다.
 * 전에는 클라이언트가 보낸 숫자를 그대로 서명했고, 그건 아무 근거가 없었다.
 *
 * ⚠️ **공식 API가 아니다.** X 웹 클라이언트가 쓰는 게스트 토큰 + GraphQL 경로다.
 * 그래서 두 가지를 감수한다:
 *   1. X ToS 위반 소지가 있다. 공식 API로 옮길 때까지의 경로다
 *      (종량제 owned read 가 건당 $0.001 이라 앱만 등록되면 그쪽이 낫다)
 *   2. X가 막으면 이 경로가 죽는다. 그때는 `unavailable` 로 떨어뜨리고
 *      **미달로 기록하지 않는다** — 관측 실패와 조건 미달을 절대 합치지 않는다
 *      (RULES.md §3.2. 크리에이터가 일하고도 못 받는 게 우리가 파는 것의 정반대다)
 *
 * 게시물 관측(`lib/observe/x.ts`)과 같은 규칙을 따른다: 3분기로 돌려주고,
 * 못 읽은 것을 "없다"로 바꾸지 않는다.
 */

/** X 웹 클라이언트의 공개 베어러. 비밀이 아니다 — 브라우저 번들에 들어 있는 값이다 */
const PUBLIC_BEARER =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

/**
 * ⚠️ `user-agent` 가 없으면 X가 **404 "page does not exist"** 를 낸다.
 * Node 의 fetch 는 기본 UA 를 안 붙여서, 이게 빠지면 "그런 엔드포인트 없음" 으로
 * 보이고 원인을 짚기 어렵다 (curl 로는 되는데 서버에서만 안 되는 상태가 된다).
 */
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

/** GraphQL 쿼리 id 는 배포마다 바뀐다. 바뀌면 여기만 고친다 */
const USER_BY_SCREEN_NAME = "G3KGOASz96M-Qu0nwmGXNg";

const FEATURES = {
  hidden_profile_likes_enabled: false,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  subscriptions_verification_info_verified_since_enabled: true,
  highlights_tweets_tab_ui_enabled: true,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true,
};

export interface XProfile {
  handle: string;
  followers: number;
  /** 계정 개설 시각(초). 갓 만든 계정을 거를 때 쓸 수 있다 */
  createdAt: number | null;
  /** 관측 원문의 해시. 제3자가 같은 핸들을 다시 쳐서 대조하는 기준점 */
  snapshotHash: string;
  fetchedAt: number;
}

export type ProfileResult =
  | {status: "ok"; profile: XProfile}
  /** 그 핸들이 없다 (또는 정지) */
  | {status: "missing"}
  /** 지금은 읽지 못했다. **조건 미달이 아니다** */
  | {status: "unavailable"; reason: string};

/**
 * 게스트 토큰은 짧게 산다. 요청마다 새로 받는 대신 잠깐 재사용한다 —
 * 매번 받으면 활성화 호출이 두 배가 되고 그쪽이 먼저 막힌다.
 */
let cachedToken: {token: string; at: number} | null = null;
const TOKEN_TTL = 10 * 60 * 1000;

async function guestToken(): Promise<string | null> {
  if (cachedToken && Date.now() - cachedToken.at < TOKEN_TTL) return cachedToken.token;
  try {
    const res = await fetch("https://api.twitter.com/1.1/guest/activate.json", {
      method: "POST",
      headers: {authorization: `Bearer ${PUBLIC_BEARER}`, "user-agent": UA},
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {guest_token?: string};
    if (!body.guest_token) return null;
    cachedToken = {token: body.guest_token, at: Date.now()};
    return body.guest_token;
  } catch {
    return null;
  }
}

/** `@` 를 떼고 소문자로. 핸들 비교는 대소문자를 구분하지 않는다 */
export function normalizeHandle(handle: string): string {
  return handle.trim().replace(/^@/, "").toLowerCase();
}

export async function observeXProfile(handle: string): Promise<ProfileResult> {
  const screenName = normalizeHandle(handle);
  if (!/^[A-Za-z0-9_]{1,15}$/.test(screenName)) {
    return {status: "unavailable", reason: "not a handle"};
  }

  const token = await guestToken();
  if (!token) return {status: "unavailable", reason: "could not get a guest token"};

  const url = new URL(`https://api.twitter.com/graphql/${USER_BY_SCREEN_NAME}/UserByScreenName`);
  url.searchParams.set(
    "variables",
    JSON.stringify({screen_name: screenName, withSafetyModeUserFields: true}),
  );
  url.searchParams.set("features", JSON.stringify(FEATURES));

  let raw: string;
  try {
    const res = await fetch(url, {
      headers: {
        authorization: `Bearer ${PUBLIC_BEARER}`,
        "x-guest-token": token,
        "user-agent": UA,
      },
    });
    if (!res.ok) {
      /* 토큰이 만료됐을 수 있다. 다음 호출에서 새로 받게 버린다 */
      cachedToken = null;
      return {status: "unavailable", reason: `X responded ${res.status}`};
    }
    raw = await res.text();
  } catch (err) {
    return {status: "unavailable", reason: (err as Error)?.message ?? "could not reach X"};
  }

  try {
    const data = JSON.parse(raw) as {
      data?: {user?: {result?: {legacy?: {screen_name?: string; followers_count?: number; created_at?: string}}}};
    };
    const legacy = data.data?.user?.result?.legacy;
    /* 없는 핸들은 user.result 가 비어서 온다. 읽기 실패와 구분해야 한다 */
    if (!legacy || typeof legacy.followers_count !== "number") {
      if (data.data && !data.data.user?.result) return {status: "missing"};
      return {status: "unavailable", reason: "no follower count in the response"};
    }

    const {keccak256, toHex} = await import("viem");
    const created = legacy.created_at ? Date.parse(legacy.created_at) : NaN;

    return {
      status: "ok",
      profile: {
        handle: legacy.screen_name ?? screenName,
        followers: legacy.followers_count,
        createdAt: Number.isNaN(created) ? null : Math.floor(created / 1000),
        snapshotHash: keccak256(toHex(raw)),
        fetchedAt: Math.floor(Date.now() / 1000),
      },
    };
  } catch {
    return {status: "unavailable", reason: "could not parse the response"};
  }
}
