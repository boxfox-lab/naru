import {keccak256, toHex} from "viem";
import {TELEGRAM_USER_PLATFORM} from "./telegram";
import type {Address, Hex} from "viem";
import {ADAPTERS, adapterForOnchain} from "../observe";
import type {ObserveAdapter, Profile} from "../observe/types";
import type {QualificationSet, QualificationSource} from "@/lib/core/qualification";
import {findIdentities, type Identity, type IdentityLookup} from "./identity";
import type {Session} from "./session";

/**
 * 자격을 만든다 — 서버 전용.
 *
 * 여기가 "무엇을 근거로 이 사람이 조건을 만족한다고 선언하는가" 를 정하는 자리다.
 * 자격 어테스테이션은 우리 어테스터 키로 서명되므로, 여기서 통과시킨 값은 우리가
 * 보증하는 값이 된다. 그래서 읽어낸 것만 통과시킨다.
 *
 * ⚠️ **크리에이터가 값을 보내는 인자가 없다.** 있으면 언젠가 그걸 믿게 된다.
 * 팔로워를 999,999 로 적어 보내 통과시켰던 게 그 경로였다.
 *
 * ⚠️ **근거는 체인의 신원 기록이다** (`lib/server/identity.ts`). 쿠키가 아니다.
 *
 * ⚠️ **캠페인이 요구하는 매체의 신원을 고른다.** 매체가 여럿이 되면서 "가장 최근
 * 하나" 로는 안 된다 — 텔레그램을 인증하는 순간 그 사람의 기존 X 캠페인이
 * 체인에서 `PlatformMismatch` 로 막힌다.
 */

export interface ResolvedQualification {
  set: QualificationSet;
  /**
   * 이 선언의 근거 요약. 자격 어테스테이션의 `sourceHash` 에 들어간다.
   * 전에는 상수여서 아무 정보가 없었다.
   */
  sourceHash: Hex;
  /** 근거로 쓴 신원 기록 (있으면) */
  identityUid?: Hex;
  /**
   * 신원 기록을 **읽지 못했다**. 인증이 없다는 뜻이 아니다.
   *
   * 부르는 쪽은 이걸 미확인과 다르게 다뤄야 한다 — 미확인은 "인증해 주세요" 지만
   * 이건 크리에이터가 할 수 있는 일이 없는 상태다 (`no_account_link` 로 안내하면
   * 이미 인증한 계정을 다시 인증하라는 말이 된다).
   */
  unreadable?: true;
}

const none = (): QualificationSource => "unverified";

/** 캠페인이 요구하는 매체 (온체인 `Eligibility.platform` 표기). 안 걸렸으면 비운다 */
export interface Wanted {
  platform?: string;
  /**
   * 이미 읽어 둔 신원. 주면 체인을 다시 읽지 않는다.
   *
   * ⚠️ **`/api/payout` 때문에 있다.** 거기는 지급 한 번에 신원을 두 번 읽고 있었다 —
   * 매체 대조에서 한 번, 여기서 또 한 번. 한 번의 읽기가
   * `ESCROW_FROM_BLOCK`~head 를 100,000 블록씩 끊어 도는 직렬 왕복 수십 번이라
   * 지연이 두 배가 되고, `readIdentities` 는 한 건이라도 끝내 못 읽으면 던지므로
   * (fail-closed) `identity_unreadable` 로 떨어질 확률도 두 배가 된다. 그때
   * 크리에이터는 규칙을 다 통과했는데 대금을 못 받는다.
   *
   * ⚠️ **세션 주소로 읽은 것만 넘긴다.** 다른 주소로 읽은 목록을 넣으면 남의 자격을
   * 이 사람 이름으로 서명하게 된다.
   */
  lookup?: IdentityLookup;
}

/**
 * 어느 신원을 근거로 쓸지 고른다.
 *
 * 캠페인이 매체를 걸었으면 그 매체 것만 쓴다 — 다른 매체 것을 들고 가면 체인이
 * 거절한다. 안 걸었으면 가장 최근 것을 쓴다 (지금까지의 동작).
 */
function pick(found: Identity[], want: Wanted): Identity | null {
  /*
   * 텔레그램 사용자 신원은 그룹 가입 확인용 HMAC 값이다 — 매체 계정이 아니다. 섞으면 매체를 안 건
   * 캠페인에서 "가장 최근 신원" 으로 이게 뽑혀 팔로워 0 으로 참여가 막힌다 (M4 리뷰 H1).
   */
  const all = found.filter((i) => i.platform !== TELEGRAM_USER_PLATFORM);
  if (all.length === 0) return null;
  if (want.platform) {
    const target = want.platform.trim().toLowerCase();
    const hit = all.filter((i) => i.platform.trim().toLowerCase() === target);
    return hit.length > 0 ? (hit[hit.length - 1] as Identity) : null;
  }
  /* `findIdentities` 는 매체별 최신을 준다. 그중 확인 시각이 가장 늦은 것 */
  return all.reduce((a, b) => (b.verifiedAt >= a.verifiedAt ? b : a));
}

/** 신원에 적힌 매체 표기로 관측기를 고른다. 모르는 표기면 null */
function adapterFor(identity: Identity): ObserveAdapter | null {
  return adapterForOnchain(identity.platform) ?? null;
}

/**
 * 세션의 주소로 자격 한 벌을 만든다.
 *
 * - `platform`·`handle` — 체인의 신원 기록. 서버가 소유 증명을 확인해 발급한 것
 * - `followers` — 신원 기록에 적힌 값. 오래됐으면 그 자리에서 다시 읽는다
 * - `score`·`category` — 읽어낼 소스가 없다. 우리가 만든 개념이라 외부에 없다
 */
export async function resolveQualification(
  session: Session,
  want: Wanted = {},
): Promise<ResolvedQualification> {
  const set: QualificationSet = {
    followers: {value: 0, source: none()},
    /* 평판 온도는 우리 지급 이력에서 계산해야 한다. 아직 그 경로가 없다 */
    score: {value: 0, source: none()},
    /* 분야는 크리에이터가 고르는 값이라 확인할 대상이 없다 */
    category: {value: "", source: none()},
    platform: {value: "", source: none()},
  };

  let identityUid: Hex | undefined;
  let handle: string | null = null;
  let snapshot: string | null = null;
  let followersAge: number | null = null;
  let adapter: ObserveAdapter | null = null;
  let platform: string | null = null;

  /* 체인이 먼저다. 쿠키는 그걸 못 읽었을 때의 보조 */
  const lookup: IdentityLookup =
    want.lookup ??
    (session.address ? await findIdentities(session.address as Address) : {status: "ok", identities: []});
  const all = lookup.status === "ok" ? lookup.identities : [];
  const identity = pick(all, want);
  if (identity) {
    identityUid = identity.uid;
    handle = identity.handle;
    snapshot = identity.sourceHash;
    platform = identity.platform || "X";
    adapter = adapterFor(identity);
    set.platform = {
      value: platform,
      source: adapter?.ownership === "wallet_proof" ? "wallet_proof" : "x_post_code",
    };
    /*
     * ⚠️ **0 을 확인된 값으로 선언하지 않는다.**
     *
     * 어테스테이션의 팔로워 자리는 uint 라 "못 읽었다" 를 적을 데가 없다.
     * 그래서 인증할 때 프로필 관측이 실패하면 `/api/session/link` 가 0 을 적는다
     * (`followers ?? 0`) — 텔레그램 채널 페이지가 429 를 내거나 형식이 바뀌면
     * 그렇게 된다. 그 0 을 `platform_api` 로 되살리면 **관측 실패가 조건 미달로
     * 바뀐다**: `unverifiedGates` 는 확인된 값이라 안 잡고 `mismatchedGates` 는
     * 팔로워를 안 보므로, `minFollowers` 가 걸린 캠페인에서 자격 어테스테이션
     * 발급 가스를 쓴 뒤 컨트랙트가 `FollowersTooLow` 로 되돌린다.
     * 0 은 낡은 값과 똑같이 다뤄 아래에서 다시 읽는다 — 다시 읽어도 안 되면
     * `unverified` 로 남아 참여·지급이 "미확인" 으로 안내된다.
     *
     * 조건이 없는 캠페인(`minFollowers === 0`)은 `gatedFields` 가 팔로워를 아예
     * 빼므로 이 판단이 아무것도 막지 않는다.
     *
     * ⚠️ **눈금을 1 이라고 적지 않는다.**
     *
     * 신원 기록에 적힌 팔로워는 인증 시점에 **매체가 잘라 준 값**일 수 있다
     * (TikTok 은 10,000 이상에서 유효숫자 3자리로 반올림한다). 어테스테이션에는
     * 눈금 자리가 없어서 값만 남는데, 그걸 `resolution: 1` 로 되살리면 반올림된
     * 값을 정확히 읽은 값이라고 선언하게 된다 — 인증 후 24시간 안에는 아래의
     * 재관측도 안 돌기 때문에, 그 사이에 임계값이 눈금 안에 든 캠페인이 통째로
     * 뚫린다. 매체에게 눈금 규칙을 다시 물어 채운다.
     */
    if (identity.followers > 0) {
      followersAge = Math.floor(Date.now() / 1000) - identity.verifiedAt;
      set.followers = {
        value: identity.followers,
        source: "platform_api",
        resolution: adapter?.followersResolution?.(identity.followers) ?? 1,
      };
    }
  } else if (session.xHandle && wantsX(want)) {
    /*
     * 체인 기록이 없다 (어테스터 설정 없이 인증했거나 `issueIdentity` 가 가스
     * 부족으로 실패했다 — 그때 `/api/session/link` 는 `onchain: false` 로 연결만
     * 알리고 쿠키에 핸들을 남긴다).
     *
     * ⚠️ 전에는 `!want.platform` 일 때만 이 자리로 왔다. 그런데 살아 있는 캠페인은
     * 전부 매체를 `"X"` 로 걸어 두고 있어서, 쿠키가 아는 유일한 매체가 X 인데도
     * 이 폴백이 통째로 죽어 있었다 — 방금 X 를 인증한 사람이 "X 계정을 인증해
     * 주세요" 를 받았다. 쿠키가 말할 수 있는 건 X 뿐이므로, 요구 매체가 없거나
     * X 일 때만 쓴다.
     */
    handle = session.xHandle;
    platform = "X";
    adapter = adapterForOnchain("X");
    set.platform = {value: "X", source: "x_post_code"};
  }

  /*
   * 팔로워를 다시 읽는다.
   *
   * 신원 기록의 값은 인증 시점의 것이다. 하루가 지났으면 조건 판정에 쓰기엔 낡았다 —
   * 그 자리에서 다시 읽어 최신 값을 쓴다. 못 읽으면 기록에 적힌 값을 그대로 쓴다
   * (관측 실패를 조건 미달로 바꾸지 않는다).
   *
   * ⚠️ 매체가 값을 잘라서 주면 그 눈금을 같이 적는다. 임계값이 눈금 안에 들면
   * `unverifiedGates` 가 미확인으로 다룬다.
   */
  const stale = followersAge === null || followersAge > 24 * 3600;
  if (handle && adapter && stale) {
    const seen = await adapter.observeProfile(handle);
    if (seen.status === "ok" && sameAccount(identity, seen.profile)) {
      set.followers = {
        value: seen.profile.followers,
        source: "platform_api",
        resolution: seen.profile.resolution,
      };
      snapshot = seen.profile.snapshotHash;
    }
  }

  /* 값이 아니라 "무엇을 근거로 했는지" 를 해시에 담는다 */
  const provenance = JSON.stringify({
    v: 4,
    address: session.address ?? null,
    platform,
    handle,
    identityUid: identityUid ?? null,
    snapshot,
    followersResolution: set.followers.resolution ?? 1,
    sources: {
      followers: set.followers.source,
      score: set.score.source,
      category: set.category.source,
      platform: set.platform.source,
    },
  });

  return {
    set,
    sourceHash: keccak256(toHex(provenance)),
    identityUid,
    /* 폴백으로 값을 채웠으면 못 읽은 것을 알릴 필요가 없다 */
    ...(lookup.status === "unreadable" && !platform ? ({unreadable: true} as const) : {}),
  };
}

/**
 * 다시 읽은 계정이 **신원에 적힌 그 계정인가.**
 *
 * ⚠️ 위의 재관측은 `handle` 로 묻는데, 핸들은 바뀐다. 텔레그램 채널·TikTok·네이버
 * 모두 주인이 바꿀 수 있고, 비운 핸들은 남이 가져갈 수 있다. 그래서 핸들로 읽어 온
 * 값이 이 지갑이 인증한 그 계정의 값이라는 보장이 없다 — 그 값으로 자격
 * 어테스테이션에 서명하면 우리가 남의 팔로워 수를 이 사람 것으로 보증하게 되고,
 * `minFollowers` 게이트가 그대로 뚫린다. 지급 경로는 불변 식별자로 대조하고 있어서
 * (`/api/payout`) 이 자리만 갈려 있었다.
 *
 * 그래서 **확인된 것만 통과시킨다.** 양쪽에 불변 식별자가 있고 같을 때만 새 값을
 * 쓰고, 어긋나면 버린다. 버려도 조건 미달이 되지는 않는다 — 인증 시점에 그 계정을
 * 직접 읽고 적어 둔 값이 남아 있고, 위 흐름은 관측 실패 때 이미 그 값을 쓴다.
 *
 * ⚠️ **대조할 수 없을 때는 통과시킨다.** 옛 X 어테스테이션에는 식별자가 없고
 * (`Identity.authorId` 가 null), 텔레그램은 프로필 페이지에 내부 id 가 없어서
 * `observeProfile` 이 빈 문자열을 준다. 거기서 막으면 그 매체의 팔로워가 영영
 * 인증 시점 값에 묶인다 — 그때는 계정을 다시 인증하면 새 값으로 갱신된다
 * (`issueIdentity` 가 확인할 때마다 최신 팔로워로 새 어테스테이션을 낸다).
 */
export function sameAccount(identity: Identity | null, profile: Profile): boolean {
  const known = (identity?.authorId ?? "").trim();
  const seen = profile.authorId.trim();
  if (!known || !seen) return true;
  return known === seen;
}

/** 쿠키 폴백이 말할 수 있는 매체는 X 하나뿐이다 */
function wantsX(want: Wanted): boolean {
  const p = (want.platform ?? "").trim().toLowerCase();
  return !p || p === "x";
}

/** 붙어 있는 매체의 온체인 표기 전부. 화면이 "무엇을 인증할 수 있는가" 를 물을 때 쓴다 */
export function supportedPlatforms(): string[] {
  return ADAPTERS.map((a) => a.onchain);
}
