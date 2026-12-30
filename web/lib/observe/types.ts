/**
 * 관측 어댑터 경계.
 *
 * 매체가 X 하나였을 때는 `payout.ts` 가 `observeXPost` 를 직접 불렀다. 매체가 늘면
 * 그 자리마다 분기가 생기고, 하나를 빠뜨리면 크리에이터가 일하고도 못 받는다.
 * 그래서 매체별 차이를 전부 이 인터페이스 뒤로 넣는다.
 *
 * ⚠️ `attestor/src/observe/types.ts` 와 필드 이름을 맞춰 둔다. 두 프로젝트가 독립된
 * pnpm 이라 소스를 공유할 수 없다 — 이름이라도 같아야 한쪽만 고친 게 눈에 보인다.
 */

/**
 * 붙어 있는 매체.
 *
 * ⚠️ 여기 없는 매체는 **아직 안 되는 것이다.** 유튜브는 조사에서 기술적으로는
 * 가능하다고 나왔지만 상품 결정 두 개가 막고 있어 넣지 않았다 (규칙 판정이 제목을
 * 보는가 · 3 유효숫자로 잘린 구독자를 조건으로 쓰는가). 인스타그램은 조사 자체가
 * 없다.
 */
export type Platform = "x" | "telegram" | "naver" | "farcaster" | "tiktok";

/**
 * 관측 출처의 등급. 어테스테이션에 적혀서 감사자가 신뢰도를 구분한다.
 * (`attestor/src/observe/types.ts` 의 `SourceKind` 와 같은 값)
 */
export const SourceKind = {
  OFFICIAL_API: 0,
  SYNDICATION: 1,
  WEB_PREVIEW: 2,
  THIRDPARTY: 3,
} as const;
export type SourceKind = (typeof SourceKind)[keyof typeof SourceKind];

/** 소유를 무엇으로 증명하는가 — 매체마다 다르다 */
export type OwnershipKind =
  /** 우리가 준 코드를 그 계정으로 게시한다 (X · 텔레그램) */
  | "post_code"
  /** 우리가 준 코드를 계정 소개글에 넣는다 (네이버 · TikTok). 글을 버리지 않아도 된다 */
  | "bio_code"
  /** 계정에 이미 붙어 있는 지갑 서명을 읽는다 (Farcaster). 코드가 필요 없다 */
  | "wallet_proof";

export interface Observation {
  platform: Platform;
  /** 매체 안에서 이 게시물을 가리키는 값 */
  postId: string;
  /**
   * 플랫폼 내부의 불변 계정 식별자. 핸들이 바뀌어도 이건 그대로다.
   * 못 얻는 매체는 빈 문자열 — 그때는 핸들로만 대조한다.
   */
  authorId: string;
  authorHandle: string;
  /**
   * 게시된 그대로의 본문.
   *
   * ⚠️ **인증 코드는 여기서 찾는다.** `restored` 에서 찾으면 남의 글에 걸린 링크가
   * 펼쳐지면서 코드 문자열이 들어올 수 있고, 그러면 그 계정의 주인이 아닌 사람이
   * 통과한다.
   */
  text: string;
  /**
   * 규칙 판정용 본문. 매체가 손댄 것을 되돌린 것이다 (X 는 t.co 복원, Farcaster 는
   * 빠져 있는 멘션 복원, 텔레그램은 앵커의 원본 URL). **줄바꿈은 살려 둔다** —
   * "첫 3줄 안에 노출" 같은 규칙이 있어서 줄을 뭉개면 판정이 달라진다.
   */
  restored: string;
  /** 위에서 줄바꿈·연속 공백까지 정리한 것. 동일성 대조용이다 */
  canonical: string;
  /**
   * 이 글이 고쳐져서 더 새 판이 있다 (X 만 안다). 옛 id 는 옛 본문을 계속 보여 준다.
   * 없으면 모른다는 뜻이다 — 고쳐지지 않았다는 뜻이 아니다.
   */
  superseded?: boolean;
  createdAt: number | null;
  /**
   * 이 글이 답글이면 대상 글 id, 아니면 null. 못 아는 매체는 undefined (X 만 안다).
   * ⚠️ undefined 를 null(답글 아님)로 바꾸지 말 것 — 답글 미션이 "아님" 으로 떨어진다
   */
  replyTo?: string | null;
  /** 인용한 글 id. 규칙은 이것과 본문 링크를 같이 본다 (`quotes`) */
  quoted?: string | null;
  /** 글에 붙은 사진 · 영상 수 (X 만 안다). 못 아는 매체는 undefined — `link_or_media` 규칙이 본다 */
  media?: number;
  /** 그중 사진 수 (X 만 안다) — `has_photo` 규칙이 본다. 영상 · GIF 는 세지 않는다 */
  photos?: number;
  metrics: {like?: number; reply?: number; share?: number; view?: number};
  /**
   * 관측 근거의 해시. 제3자가 같은 주소를 다시 쳐서 대조하는 기준점이다.
   *
   * ⚠️ **계산법이 매체마다 다르다.** X 는 응답 바이트를 그대로 해시한다(기존 지급
   * 기록과의 대조 가능성 때문에 바꾸지 않는다). 나머지는 뽑아낸 부분집합을
   * 정규화해서 해시한다 — TikTok 썸네일 URL 에 하루마다 갈리는 서명이,
   * 텔레그램 `data-view` 에 요청마다 바뀌는 nonce 가 들어 있어서, 원문을 해시하면
   * 제3자가 하루 뒤에 같은 주소를 쳐도 값이 달라진다.
   */
  snapshotHash: string;
  fetchedAt: number;
  /**
   * 이 관측만 어댑터와 다른 경로로 봤을 때의 등급. X 가 syndication 이 막혀
   * 제3자 예비 경로로 읽었을 때 `THIRDPARTY` 가 들어간다. 없으면 어댑터의 값이다.
   */
  sourceKind?: SourceKind;
}

/**
 * 관측 결과 3분기.
 *
 * ⚠️ `unavailable` 과 `deleted` 를 절대 합치지 말 것. 관측이 안 되는 것과 글이
 * 없는 것은 다르다 — 합치면 크리에이터가 일하고도 못 받는다 (RULES.md §3.2).
 * 이 규칙이 매체마다 다르게 위험하다:
 *   · X — CDN 이 멀쩡한 글에도 빈 200 을 돌려줄 때가 있다
 *   · TikTok — 없는 글도 HTTP 200 이다 (본문의 `statusCode` 를 봐야 한다)
 *   · 텔레그램 — 비-embed 페이지는 없는 글에 채널 소개문을 붙여 준다
 *   · 유튜브·네이버 — 비공개 글의 실제 응답을 확인하지 못했다
 */
export type ObserveResult =
  | {status: "ok"; observation: Observation}
  | {status: "deleted"; postId: string}
  | {status: "unavailable"; reason: string};

export interface Profile {
  handle: string;
  /** 플랫폼 내부의 불변 계정 식별자. 못 얻으면 빈 문자열 */
  authorId: string;
  followers: number;
  /**
   * 팔로워 값의 **눈금**. 1 이면 그 자리에서 읽은 정확한 값이다.
   *
   * 매체가 값을 잘라서 내주는 경우가 있다 — TikTok 은 10,000 이상에서 유효숫자
   * 3자리로, 유튜브는 전 구간에서 그렇다. 조건 임계값이 이 눈금 안에 들면
   * 통과인지 미달인지 우리가 말할 수 없다. 그 판단은 `core/qualification.ts` 가
   * 한다 — 여기서는 눈금만 정직하게 적는다.
   */
  resolution: number;
  /**
   * 계정 소개글. 소유 증명을 소개글로 하는 매체가 쓴다.
   *
   * ⚠️ **`null` 은 "못 읽었다" 다. 빈 소개글(`""`)과 다르다.** 소개글을 본문과
   * 다른 요청으로 읽는 매체가 있어서(네이버는 RSS 를 따로 친다) 그쪽만 실패할 수
   * 있다. 합치면 코드를 제대로 넣어 둔 사람에게 "코드가 없다" 라고 말하게 된다.
   */
  bio: string | null;
  /** 계정 개설 시각(초). 갓 만든 계정을 거를 때 쓸 수 있다. 못 얻으면 null */
  createdAt: number | null;
  snapshotHash: string;
  fetchedAt: number;
}

export type ProfileResult =
  | {status: "ok"; profile: Profile}
  /** 그 계정이 없다 (또는 정지) */
  | {status: "missing"}
  /** 지금은 읽지 못했다. **조건 미달이 아니다** */
  | {status: "unavailable"; reason: string};

/**
 * 주소 파싱 결과.
 *
 * ⚠️ 예전 `parseXPostId` 는 영어 문장을 던졌고 `payout.ts` 가 그걸 `{error}` 로
 * 흘려서 한국어 화면에 영어가 실렸다. 코드를 돌려주고 화면이 옮긴다.
 */
export type ParseResult =
  | {ok: true; ref: string}
  | {ok: false; code: "unsupported_host" | "bad_post_url" | "short_link"};

/** 소유 증명의 매체별 추가 가드가 거절하는 이유 */
export type OwnershipReject = "not_a_channel" | "forwarded_post" | "no_wallet_verification";

export interface ObserveAdapter {
  readonly platform: Platform;
  /**
   * 온체인 `Eligibility.platform`·신원 어테스테이션에 쓰는 표기.
   *
   * ⚠️ **정하면 못 바꾼다.** 예치된 캠페인의 `eligibility` 에 setter 가 없다
   * (`CampaignEscrow.sol`). 이미 예치된 캠페인이 `"X"` 를 쓰고 있어서 그건 그대로 둔다.
   */
  readonly onchain: string;
  readonly sourceKind: SourceKind;
  readonly ownership: OwnershipKind;
  /** 이 어댑터가 받는 호스트 (`www.` 를 뗀 것) */
  readonly hosts: readonly string[];
  parseRef(input: string): ParseResult;
  /**
   * 계정 주소에서 핸들을 뽑는다. 소개글·지갑으로 소유를 증명하는 매체가 쓴다
   * (그쪽은 크리에이터가 게시물이 아니라 프로필 주소를 낸다).
   */
  parseHandle(input: string): ParseResult;
  observePost(ref: string): Promise<ObserveResult>;
  /** 계정 관측. 인자는 핸들(매체에 따라 채널명·blogId·fname) */
  observeProfile(handle: string): Promise<ProfileResult>;
  /**
   * 이 매체가 그 크기의 팔로워를 얼마나 굵게 잘라 주는가. 없으면 1(정확한 값)이다.
   *
   * ⚠️ 관측할 때는 `Profile.resolution` 이 눈금을 들고 오는데, **체인의 신원
   * 기록에는 눈금이 안 실린다** (스키마에 자리가 없다). 그 값을 나중에 다시 쓸 때
   * 눈금을 1 이라고 적으면, 매체가 반올림해 준 값을 우리가 정확히 읽은 값이라고
   * 선언하게 된다 — `followersAmbiguous` 가 통째로 무력해진다. 그래서 값만 보고
   * 눈금을 되계산할 수 있게 매체가 규칙을 내놓는다.
   */
  followersResolution?(followers: number): number;
  /**
   * 인증 게시물이 소유 증명으로 쓰일 수 있는지 — 매체별 추가 가드.
   * 통과하면 null. (텔레그램: 그룹이 아닌가·전달된 글이 아닌가)
   */
  ownershipGuard?(obs: Observation): Promise<OwnershipReject | null>;
  /**
   * 이 계정이 **직접 쓴 글인가** — 지급 경로의 가드.
   *
   * ⚠️ 작성자 대조(`authorHandle`·`authorId`)만으로는 부족한 매체가 있다.
   * 텔레그램은 남의 채널 글을 한 번 전달하면 주소도 `data-post` 도 자기 채널
   * 것이 되고 본문은 원본 그대로다 — 대조가 통과하고 규칙도 통과해서, 광고문을
   * 쓴 사람이 아닌 여러 채널이 같은 글로 각자 지급을 받는다.
   *
   * `ownershipGuard` 가 인증 경로에서 같은 것을 보고 있었지만 그건 계정을 묶을
   * 때 한 번뿐이라 지급을 막지 못했다. 그래서 따로 뗀다 — 소유 증명(채널인가)
   * 까지 지급마다 다시 물으면 그 확인이 실패할 때 정상 지급이 막힌다.
   */
  authorGuard?(obs: Observation): Promise<OwnershipReject | null>;
  /**
   * 코드 게시 대신 지갑 대조로 소유를 증명한다 (Farcaster).
   * 이 함수가 있으면 코드 게시 경로를 쓰지 않는다.
   */
  proveByWallet?(
    handle: string,
    address: string,
  ): Promise<
    | {status: "ok"; authorId: string; handle: string; sourceHash: string}
    | {status: "rejected"; code: OwnershipReject}
    | {status: "missing"}
    | {status: "unavailable"; reason: string}
  >;
}

/** 해시·동일성 대조용. 줄바꿈까지 공백 하나로 눕힌다 */
export function canonicalize(restored: string): string {
  return restored.replace(/\s+/g, " ").trim();
}

/** `@` 를 떼고 소문자로. 핸들 비교는 대소문자를 구분하지 않는다 */
export function normalizeHandle(handle: string): string {
  return handle.trim().replace(/^@/, "").toLowerCase();
}

/**
 * 매체가 자른 팔로워 값의 눈금을 잰다.
 *
 * TikTok·유튜브가 화면에 띄우는 `17.9K` 는 유효숫자 3자리다. 그 값을 되받으면
 * 17,900 인데 실제로는 17,850~17,949 어디든 될 수 있다 — 눈금이 100 이다.
 * `roundedAbove` 아래에서는 정확한 값이 오므로 눈금이 1 이다.
 */
export function significandResolution(value: number, roundedAbove: number, digits = 3): number {
  if (value < roundedAbove) return 1;
  if (value <= 0) return 1;
  const magnitude = Math.floor(Math.log10(value));
  return Math.max(1, 10 ** (magnitude - (digits - 1)));
}

/** 재시도용 잠깐 멈춤 */
export function pause(ms: number): Promise<void> {
  return new Promise((f) => setTimeout(f, ms));
}

/**
 * 관측 실패는 재시도한다. 삭제는 확정 판정이라 재시도하지 않는다.
 * 매체마다 같은 규칙을 다시 쓰지 않도록 여기 모아 둔다.
 */
export async function retryObserve(
  once: () => Promise<ObserveResult>,
  retries = 3,
): Promise<ObserveResult> {
  let last = "unknown";
  for (let attempt = 1; attempt <= retries; attempt++) {
    const result = await once();
    if (result.status !== "unavailable") return result;
    last = result.reason;
    if (attempt < retries) await pause(400 * attempt);
  }
  return {status: "unavailable", reason: `failed after ${retries} attempts: ${last}`};
}
