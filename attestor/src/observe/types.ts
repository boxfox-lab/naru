/**
 * 관측 어댑터 경계 (RULES.md §3.4).
 *
 * 이 파일이 MVP 스크래핑과 프로덕션 유료 API 사이의 유일한 접점이다.
 * 어댑터를 바꿔도 조건 판정·attest·pay 경로는 그대로다.
 */

/** 관측 출처. 어테스테이션에 기록되어 감사자가 신뢰도를 구분한다 (RULES.md §3.3) */
export const SourceKind = {
  OFFICIAL_API: 0,
  SYNDICATION: 1,
  WEB_PREVIEW: 2,
  THIRDPARTY: 3,
} as const;
export type SourceKind = (typeof SourceKind)[keyof typeof SourceKind];

export type Metric = "repost" | "like" | "reply" | "quote" | "bookmark" | "impression" | "reaction";

export interface Observation {
  platform: "x" | "telegram";
  postId: string;
  /** 플랫폼 내부 계정 ID. 온보딩에서 바인딩된 값과 대조한다 */
  authorId: string;
  /** @handle (X) 또는 채널명 (Telegram) */
  authorHandle: string;
  text: string;
  /**
   * 본문의 축약 링크 → 원본 링크 대응.
   * X는 게시 시 모든 URL을 t.co로 치환하므로, 이게 없으면 승인본과 게시본의
   * 해시가 항상 달라진다 (rules/normalize.ts).
   */
  urls?: Array<{shortUrl: string; expandedUrl: string}>;
  /** 플랫폼이 덧붙인 미디어 링크. 초안에 없으므로 정규화 시 제거한다 */
  mediaUrls?: string[];
  metrics: Partial<Record<Metric, number>>;
  createdAt: number | null;
  source: { kind: SourceKind; endpoint: string; fetchedAt: number };
  /** 응답 원문 바이트. snapshotHash = keccak256(raw) — 제3자 대조의 근거 */
  raw: Uint8Array;
}

/**
 * 관측 결과 3분기.
 *
 * ⚠️ `unavailable`과 `deleted`를 절대 합치지 말 것.
 * MVP 경로(syndication)는 랜덤하게 빈 응답을 200으로 돌려준다. 이를 삭제/미달성으로
 * 오판하면 KOL이 일하고도 못 받는다 — 우리가 파는 것의 정반대다 (RULES.md §3.2).
 */
export type ObserveResult =
  | { status: "ok"; observation: Observation }
  | { status: "deleted"; postId: string; checkedAt: number }
  | { status: "unavailable"; reason: string };

export interface ObserveAdapter {
  readonly name: string;
  readonly sourceKind: SourceKind;
  getPost(postId: string): Promise<ObserveResult>;
}

/** https://x.com/{handle}/status/{id} 에서 게시물 ID를 뽑는다 */
export function parseXPostId(input: string): string {
  const trimmed = input.trim();
  // 초창기 트윗은 ID가 한두 자리다 (jack/status/20). 상한만 둔다
  if (/^\d{1,25}$/.test(trimmed)) return trimmed;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`URL 또는 게시물 ID가 아닙니다: ${input}`);
  }

  const host = url.hostname.replace(/^www\./, "");
  if (!["x.com", "twitter.com", "mobile.x.com", "mobile.twitter.com"].includes(host)) {
    throw new Error(`X 게시물 URL이 아닙니다: ${url.hostname}`);
  }

  const match = url.pathname.match(/\/status(?:es)?\/(\d{1,25})/);
  if (!match?.[1]) throw new Error(`게시물 ID를 찾을 수 없습니다: ${url.pathname}`);
  return match[1];
}
