import {SourceKind, type ObserveAdapter, type ObserveResult, type Observation} from "../types.js";

/**
 * MVP 관측 경로 — X 공개 신디케이션 CDN.
 *
 * 임베드 위젯이 쓰는 공개 엔드포인트라 인증도 유료 계정도 필요 없다.
 * 대신 불안정하다 (RULES.md §3.2):
 *   - 빈 본문을 200으로 돌려주는 경우가 있다 → 삭제로 오판하면 안 된다
 *   - IP 차단이 관측된다
 *   - retweet_count를 주지 않는다 → 리포스트 조건은 프로덕션 전환 후
 *
 * 얻을 수 있는 것: 게시물 존재 여부, 본문, 작성자, 작성 시각, 좋아요·답글 수.
 * → `post.published` 조건에는 충분하다.
 */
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

interface TweetResult {
  __typename?: string;
  id_str?: string;
  text?: string;
  created_at?: string;
  favorite_count?: number;
  conversation_count?: number;
  user?: {id_str?: string; screen_name?: string; name?: string};
  entities?: {
    urls?: Array<{url?: string; expanded_url?: string}>;
    media?: Array<{url?: string}>;
  };
  tombstone?: unknown;
}

export class XSyndicationAdapter implements ObserveAdapter {
  readonly name = "x:syndication";
  readonly sourceKind = SourceKind.SYNDICATION;

  constructor(private readonly retries = 3) {}

  async getPost(postId: string): Promise<ObserveResult> {
    let lastReason = "unknown";

    for (let attempt = 1; attempt <= this.retries; attempt++) {
      const result = await this.fetchOnce(postId);
      // 삭제는 확정 판정이므로 재시도하지 않는다
      if (result.status !== "unavailable") return result;
      lastReason = result.reason;
      if (attempt < this.retries) await sleep(400 * attempt);
    }

    return {status: "unavailable", reason: `${this.retries}회 시도 실패: ${lastReason}`};
  }

  private async fetchOnce(postId: string): Promise<ObserveResult> {
    const url = `${ENDPOINT}?id=${encodeURIComponent(postId)}&lang=en&features=${encodeURIComponent(FEATURES)}&token=${deriveToken(postId)}`;
    const fetchedAt = Math.floor(Date.now() / 1000);

    let res: Response;
    try {
      res = await fetch(url, {
        headers: {
          // 임베드 위젯과 동일한 컨텍스트로 요청한다
          "User-Agent": "Mozilla/5.0 (compatible; NaruAttestor/0.1)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      return {status: "unavailable", reason: `네트워크 오류: ${(err as Error).message}`};
    }

    // 404는 삭제·비공개·존재하지 않음. 셋을 구분할 수 없으므로 동일 취급한다 (PROTOCOL §6.5)
    if (res.status === 404) return {status: "deleted", postId, checkedAt: fetchedAt};
    if (res.status === 429) return {status: "unavailable", reason: "rate limited (429)"};
    if (!res.ok) return {status: "unavailable", reason: `HTTP ${res.status}`};

    const buf = new Uint8Array(await res.arrayBuffer());

    // ⚠️ 빈 200 — 이 엔드포인트의 알려진 결함이다. 삭제가 아니라 관측 실패로 처리한다
    if (buf.byteLength === 0) return {status: "unavailable", reason: "빈 응답 (200)"};

    let json: TweetResult;
    try {
      json = JSON.parse(new TextDecoder().decode(buf)) as TweetResult;
    } catch {
      return {status: "unavailable", reason: "JSON 파싱 실패"};
    }

    if (json.__typename === "TweetTombstone" || json.tombstone) {
      return {status: "deleted", postId, checkedAt: fetchedAt};
    }
    if (!json.user?.screen_name || typeof json.text !== "string") {
      return {status: "unavailable", reason: "예상과 다른 응답 구조"};
    }

    const observation: Observation = {
      platform: "x",
      postId: json.id_str ?? postId,
      authorId: json.user.id_str ?? "",
      authorHandle: json.user.screen_name,
      text: json.text,
      urls: (json.entities?.urls ?? [])
        .filter((u): u is {url: string; expanded_url: string} => !!u.url && !!u.expanded_url)
        .map((u) => ({shortUrl: u.url, expandedUrl: u.expanded_url})),
      mediaUrls: (json.entities?.media ?? []).map((m) => m.url).filter((u): u is string => !!u),
      metrics: {
        // retweet_count는 이 엔드포인트가 주지 않는다 (RULES.md §3.1)
        like: json.favorite_count,
        reply: json.conversation_count,
      },
      createdAt: json.created_at ? Math.floor(Date.parse(json.created_at) / 1000) : null,
      source: {kind: this.sourceKind, endpoint: ENDPOINT, fetchedAt},
      raw: buf,
    };
    return {status: "ok", observation};
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
