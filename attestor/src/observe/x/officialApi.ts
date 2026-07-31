import {SourceKind, type ObserveAdapter, type ObserveResult, type Observation} from "../types.js";

/**
 * 프로덕션 관측 경로 — X API v2 (종량제, 읽기 $0.005/건).
 *
 * syndication과 달리 `retweet_count`·`quote_count`·`bookmark_count`·`impression_count`가
 * 전부 나오므로 임계형 조건을 제한 없이 걸 수 있다 (RULES.md §3.1).
 *
 * 어댑터 인터페이스가 동일하므로 X_SOURCE=official 로 바꾸면 그대로 교체된다.
 * 조건 판정·attest·pay 코드는 한 줄도 바뀌지 않는다.
 */
const ENDPOINT = "https://api.x.com/2/tweets";

interface ApiResponse {
  data?: {
    id: string;
    text: string;
    created_at?: string;
    author_id?: string;
    entities?: {urls?: Array<{url?: string; expanded_url?: string; media_key?: string}>};
    public_metrics?: {
      retweet_count?: number;
      reply_count?: number;
      like_count?: number;
      quote_count?: number;
      bookmark_count?: number;
      impression_count?: number;
    };
  };
  includes?: {users?: Array<{id: string; username: string}>};
  errors?: Array<{title?: string; detail?: string}>;
}

export class XOfficialApiAdapter implements ObserveAdapter {
  readonly name = "x:official";
  readonly sourceKind = SourceKind.OFFICIAL_API;

  constructor(private readonly bearerToken: string) {
    if (!bearerToken) throw new Error("X_SOURCE=official 이면 X_BEARER_TOKEN 이 필요합니다");
  }

  async getPost(postId: string): Promise<ObserveResult> {
    const url =
      `${ENDPOINT}/${encodeURIComponent(postId)}` +
      `?tweet.fields=created_at,public_metrics,author_id,text,entities` +
      `&expansions=author_id&user.fields=username`;
    const fetchedAt = Math.floor(Date.now() / 1000);

    let res: Response;
    try {
      res = await fetch(url, {
        headers: {Authorization: `Bearer ${this.bearerToken}`, Accept: "application/json"},
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      return {status: "unavailable", reason: `네트워크 오류: ${(err as Error).message}`};
    }

    if (res.status === 429) return {status: "unavailable", reason: "rate limited (429)"};
    if (res.status === 401 || res.status === 403) {
      return {status: "unavailable", reason: `인증 실패 (${res.status}) — 토큰·요금제 확인`};
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0) return {status: "unavailable", reason: "빈 응답"};

    let json: ApiResponse;
    try {
      json = JSON.parse(new TextDecoder().decode(buf)) as ApiResponse;
    } catch {
      return {status: "unavailable", reason: "JSON 파싱 실패"};
    }

    // 삭제된 게시물은 200 + errors[].title === "Not Found Error"
    if (!json.data) {
      const title = json.errors?.[0]?.title ?? "";
      if (/not found/i.test(title)) return {status: "deleted", postId, checkedAt: fetchedAt};
      return {status: "unavailable", reason: title || `HTTP ${res.status}`};
    }

    const m = json.data.public_metrics ?? {};
    const author = json.includes?.users?.find((u) => u.id === json.data?.author_id);

    const observation: Observation = {
      platform: "x",
      postId: json.data.id,
      authorId: json.data.author_id ?? "",
      authorHandle: author?.username ?? "",
      text: json.data.text,
      // media_key가 붙은 항목은 플랫폼이 덧붙인 미디어 링크다
      urls: (json.data.entities?.urls ?? [])
        .filter((u): u is {url: string; expanded_url: string} => !!u.url && !!u.expanded_url && !u.media_key)
        .map((u) => ({shortUrl: u.url, expandedUrl: u.expanded_url})),
      mediaUrls: (json.data.entities?.urls ?? [])
        .filter((u) => !!u.media_key && !!u.url)
        .map((u) => u.url!),
      metrics: {
        repost: m.retweet_count,
        like: m.like_count,
        reply: m.reply_count,
        quote: m.quote_count,
        bookmark: m.bookmark_count,
        impression: m.impression_count,
      },
      createdAt: json.data.created_at ? Math.floor(Date.parse(json.data.created_at) / 1000) : null,
      source: {kind: this.sourceKind, endpoint: ENDPOINT, fetchedAt},
      raw: buf,
    };
    return {status: "ok", observation};
  }
}
