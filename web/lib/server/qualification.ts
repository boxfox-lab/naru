import {keccak256, toHex} from "viem";
import type {Address, Hex} from "viem";
import {observeXProfile} from "../observe/xProfile";
import type {QualificationSet, QualificationSource} from "../qualification";
import {findIdentity} from "./identity";
import type {Session} from "./session";

/**
 * 자격을 만든다 — 서버 전용.
 *
 * 여기가 "무엇을 근거로 이 사람이 조건을 만족한다고 선언하는가" 를 정하는 자리다.
 * 자격 어테스테이션은 우리 어테스터 키로 서명되므로, 여기서 통과시킨 값은 우리가
 * 보증하는 값이 된다. 그래서 읽어낸 것만 통과시킨다.
 *
 * ⚠️ **입력이 세션 하나뿐이다.** 크리에이터가 값을 보내는 인자가 없다 — 있으면
 * 언젠가 그걸 믿게 된다. 팔로워를 999,999 로 적어 보내 통과시켰던 게 그 경로였다.
 *
 * ⚠️ **근거는 체인의 신원 기록이다** (`lib/server/identity.ts`). 쿠키가 아니다.
 * 쿠키만 보면 세션이 만료된 크리에이터가 이미 인증했는데도 자격을 잃는다.
 * 주소로 체인을 읽으면 그런 일이 없다.
 */

/** zkTLS 제공자 설정이 있는가 (미연동) */
export const ZKTLS_ENABLED = !!(process.env.RECLAIM_APP_ID ?? "").trim();

export interface ResolvedQualification {
  set: QualificationSet;
  /**
   * 이 선언의 근거 요약. 자격 어테스테이션의 `sourceHash` 에 들어간다.
   * 전에는 상수여서 아무 정보가 없었다.
   */
  sourceHash: Hex;
  /** 근거로 쓴 신원 기록 (있으면) */
  identityUid?: Hex;
}

const none = (): QualificationSource => "unverified";

/**
 * 세션의 주소로 자격 한 벌을 만든다.
 *
 * - `platform`·`handle` — 체인의 신원 기록. 서버가 코드 게시를 확인해 발급한 것
 * - `followers` — 신원 기록에 적힌 값. 오래됐으면 그 자리에서 다시 읽는다
 * - `score`·`category` — 읽어낼 소스가 없다. 우리가 만든 개념이라 외부에 없다
 */
export async function resolveQualification(session: Session): Promise<ResolvedQualification> {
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

  /* 체인이 먼저다. 쿠키는 그걸 못 읽었을 때의 보조 */
  const identity = session.address ? await findIdentity(session.address as Address) : null;
  if (identity) {
    identityUid = identity.uid;
    handle = identity.handle;
    snapshot = identity.sourceHash;
    followersAge = Math.floor(Date.now() / 1000) - identity.verifiedAt;
    set.platform = {value: identity.platform || "X", source: "x_post_code"};
    set.followers = {value: identity.followers, source: "platform_api"};
  } else if (session.xHandle) {
    /* 체인 기록이 없다 (어테스터 설정 없이 인증했거나 기록이 실패했다) */
    handle = session.xHandle;
    set.platform = {value: "X", source: "x_post_code"};
  }

  /*
   * 팔로워를 다시 읽는다.
   *
   * 신원 기록의 값은 인증 시점의 것이다. 하루가 지났으면 조건 판정에 쓰기엔 낡았다 —
   * 그 자리에서 다시 읽어 최신 값을 쓴다. 못 읽으면 기록에 적힌 값을 그대로 쓴다
   * (관측 실패를 조건 미달로 바꾸지 않는다).
   */
  const stale = followersAge === null || followersAge > 24 * 3600;
  if (handle && stale) {
    const seen = await observeXProfile(handle);
    if (seen.status === "ok") {
      set.followers = {value: seen.profile.followers, source: "platform_api"};
      snapshot = seen.profile.snapshotHash;
    }
  }

  /* 값이 아니라 "무엇을 근거로 했는지" 를 해시에 담는다 */
  const provenance = JSON.stringify({
    v: 3,
    address: session.address ?? null,
    handle,
    identityUid: identityUid ?? null,
    snapshot,
    sources: {
      followers: set.followers.source,
      score: set.score.source,
      category: set.category.source,
      platform: set.platform.source,
    },
  });

  return {set, sourceHash: keccak256(toHex(provenance)), identityUid};
}
