import type {OwnershipKind, Platform} from "./types";

/**
 * 매체 목록 — **브라우저가 쓰는 판**.
 *
 * 화면은 매체마다 안내 문구와 넣어야 할 주소가 달라서 이 정보가 필요한데,
 * `lib/observe/index.ts` 를 들여오면 관측기 전부가 클라이언트 번들에 딸려 온다
 * (그중 일부는 `Buffer` 를 써서 브라우저에서 아예 안 돈다).
 *
 * 그래서 데이터만 떼어 둔다. 어댑터와 어긋나면 `test/observe.mts` 가 잡는다 —
 * 두 벌이 갈리면 화면이 없는 매체를 권하게 된다.
 */
export interface PlatformChoice {
  platform: Platform;
  /** 온체인 표기. 화면에는 안 쓴다 (`platformName` 이 옮긴다) */
  onchain: string;
  ownership: OwnershipKind;
  /** 무엇을 넣어야 하는지 보여 주는 예시 주소 */
  example: string;
  /**
   * 크리에이터에게 **권하는** 매체인가.
   *
   * ⚠️ 끈다고 어댑터가 사라지지는 않는다. 주소를 넣으면 여전히 알아보고
   * 정직한 오류를 낸다 — 모르는 주소로 처리하면 "왜 안 되는지" 를 말할 수 없다.
   * 끄는 것은 **우리가 먼저 권하지 않는다** 는 뜻이다.
   *
   * 배포 호스트에서 `pnpm check:live` 로 실제로 읽히는 매체만 켠다. 못 읽는
   * 매체를 켜 두면 크리에이터가 일하고도 못 받는다 — 우리가 파는 것의 정반대다.
   */
  enabled: boolean;
}

/**
 * 온체인 표기(`NaverBlog`·`X`…)로 고른다. 모르는 표기면 null.
 *
 * ⚠️ 온체인 표기를 `platformName` 에 그대로 넘기면 안 된다 — 사전 키는 매체
 * 코드(`naver`)라 `NaverBlog` 는 못 찾고 온체인 표기가 화면에 그대로 실린다.
 */
export function choiceForOnchain(onchain: string | null | undefined): PlatformChoice | null {
  const want = (onchain ?? "").trim().toLowerCase();
  if (!want) return null;
  return PLATFORM_CHOICES.find((c) => c.onchain.toLowerCase() === want) ?? null;
}

export const PLATFORM_CHOICES: readonly PlatformChoice[] = [
  {platform: "x", onchain: "X", ownership: "post_code", example: "https://x.com/…/status/…", enabled: true},
  {platform: "telegram", onchain: "Telegram", ownership: "post_code", example: "https://t.me/…/123", enabled: true},
  {platform: "naver", onchain: "NaverBlog", ownership: "bio_code", example: "https://blog.naver.com/…", enabled: true},
  {
    platform: "tiktok",
    onchain: "TikTok",
    ownership: "bio_code",
    example: "https://www.tiktok.com/@…",
    /*
     * ⚠️ **꺼 둔다 (2026-09-16).** 게시물은 읽히는데 **프로필이 HTTP 503 으로
     * 막힌다** (`pnpm check:live` 실측, 국내 가정용 IP). TikTok 의 소유 증명은
     * 소개글 코드라 프로필을 못 읽으면 계정 연결 자체가 안 된다 — 고르게 해 두면
     * 크리에이터가 코드를 넣고도 실패만 반복한다.
     *
     * 켜기 전에 **배포 호스트에서** `pnpm check:live` 가 통과해야 한다.
     */
    enabled: false,
  },
  {
    platform: "farcaster",
    onchain: "Farcaster",
    ownership: "wallet_proof",
    example: "https://farcaster.xyz/…",
    enabled: true,
  },
];

/**
 * 크리에이터에게 고르게 하는 매체만.
 *
 * 화면은 이걸 쓴다. `PLATFORM_CHOICES` 는 **알아보기** 용이라 꺼진 것도 들어 있다 —
 * 이미 연결해 둔 사람과, 주소를 붙여 넣은 사람에게 제대로 답하려면 필요하다.
 */
export const LINKABLE_CHOICES: readonly PlatformChoice[] = PLATFORM_CHOICES.filter((c) => c.enabled);
