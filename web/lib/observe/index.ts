import {farcasterAdapter} from "./farcaster";
import {naverAdapter} from "./naverBlog";
import {tiktokAdapter} from "./tiktok";
import {telegramAdapter} from "./telegram";
import {xAdapter} from "./x";
import type {ObserveAdapter, ParseResult, Platform} from "./types";

/**
 * 매체 레지스트리.
 *
 * 크리에이터가 내는 것은 주소 하나다. **매체는 그 주소의 호스트에서 고른다 —
 * 본문 필드로 받지 않는다.** 받으면 주소와 다른 매체를 주장할 수 있고, 그러면
 * 핸들 중복 검사가 엉뚱한 네임스페이스에서 돌아 한 계정을 여러 지갑에 묶는 것을
 * 막지 못한다 (`lib/server/identityIndex.ts`).
 */

export const ADAPTERS: readonly ObserveAdapter[] = [xAdapter, telegramAdapter, farcasterAdapter, naverAdapter, tiktokAdapter];

const BY_PLATFORM = new Map<Platform, ObserveAdapter>(ADAPTERS.map((a) => [a.platform, a]));

/**
 * 온체인 `Eligibility.platform` 에 쓰는 표기.
 *
 * ⚠️ **정하면 못 바꾼다.** 예치된 캠페인의 `eligibility` 에 setter 가 없다
 * (`CampaignEscrow.sol:407`). 이미 `"X"` 로 예치된 캠페인들이 있어서 X 는 그 표기를
 * 그대로 쓴다.
 */
export const PLATFORM_ONCHAIN: Record<Platform, string> = Object.fromEntries(
  ADAPTERS.map((a) => [a.platform, a.onchain]),
) as Record<Platform, string>;

export function adapterOf(platform: Platform): ObserveAdapter {
  const found = BY_PLATFORM.get(platform);
  if (!found) throw new Error(`no adapter for ${platform}`);
  return found;
}

/** 온체인 표기(`"X"`·`"Telegram"`…)로 어댑터를 찾는다. 모르는 표기면 null */
export function adapterForOnchain(onchain: string): ObserveAdapter | null {
  const want = onchain.trim().toLowerCase();
  if (!want) return null;
  return ADAPTERS.find((a) => a.onchain.toLowerCase() === want) ?? null;
}

/**
 * 주소의 호스트로 매체만 고른다.
 *
 * 소유 증명은 매체에 따라 게시물 주소를 받기도 하고 프로필 주소를 받기도 해서,
 * 무엇을 파싱할지는 어댑터가 정한다.
 */
export function adapterForUrl(input: string): ObserveAdapter | null {
  let host: string;
  try {
    host = new URL(input.trim()).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
  return ADAPTERS.find((a) => a.hosts.includes(host)) ?? null;
}

export type Routed =
  | {ok: true; adapter: ObserveAdapter; ref: string}
  | {ok: false; code: Exclude<ParseResult, {ok: true}>["code"]};

/** 주소 하나에서 매체와 게시물 참조를 함께 뽑는다 */
export function routePostUrl(input: string): Routed {
  const trimmed = input.trim();
  let host: string;
  try {
    host = new URL(trimmed).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    /*
     * 주소가 아니다. X 는 게시물 ID 숫자만 넣어도 받아 왔으니 그 경로는 남긴다 —
     * 다른 매체는 ID 만으로 계정을 알 수 없어서 받을 수 없다.
     */
    const asId = xAdapter.parseRef(trimmed);
    return asId.ok ? {ok: true, adapter: xAdapter, ref: asId.ref} : {ok: false, code: "bad_post_url"};
  }

  const adapter = ADAPTERS.find((a) => a.hosts.includes(host));
  if (!adapter) return {ok: false, code: "unsupported_host"};

  const parsed = adapter.parseRef(trimmed);
  return parsed.ok ? {ok: true, adapter, ref: parsed.ref} : {ok: false, code: parsed.code};
}

export type {ObserveAdapter, Platform};
