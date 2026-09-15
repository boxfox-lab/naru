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
  {platform: "x", onchain: "X", ownership: "post_code", example: "https://x.com/…/status/…"},
  {platform: "telegram", onchain: "Telegram", ownership: "post_code", example: "https://t.me/…/123"},
  {platform: "naver", onchain: "NaverBlog", ownership: "bio_code", example: "https://blog.naver.com/…"},
  {platform: "tiktok", onchain: "TikTok", ownership: "bio_code", example: "https://www.tiktok.com/@…"},
  {
    platform: "farcaster",
    onchain: "Farcaster",
    ownership: "wallet_proof",
    example: "https://farcaster.xyz/…",
  },
];
