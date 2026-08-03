import {keccak256, toHex} from "viem";
import type {Hex} from "viem";
import {observeXProfile} from "../observe/xProfile";
import type {QualificationSet, QualificationSource} from "../qualification";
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
 * 새 검증 수단이 생기면 여기 어댑터를 하나 더 붙인다. 부르는 쪽은 안 바뀐다.
 */

/** zkTLS 제공자 설정이 있는가 (미연동) */
export const ZKTLS_ENABLED = !!(process.env.RECLAIM_APP_ID ?? "").trim();

export interface ResolvedQualification {
  set: QualificationSet;
  /**
   * 이 선언의 근거 요약. 자격 어테스테이션의 `sourceHash` 에 들어간다.
   *
   * 전에는 `keccak256("naru.credential.v1")` 상수여서 아무 정보가 없었다 —
   * 이제 무엇을 무엇으로 확인했는지가 온체인에 남는다.
   */
  sourceHash: Hex;
}

const none = (): QualificationSource => "unverified";

/**
 * 세션만 보고 자격 한 벌을 만든다.
 *
 * - `platform` — 서버가 코드 게시를 읽어 확인한 계정 (세션의 `xHandle`)
 * - `followers` — 그 계정을 서버가 플랫폼에서 직접 조회한 값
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

  let profileSnapshot: string | null = null;

  if (session.xHandle) {
    /* 코드 게시로 확인된 계정이다. 그래서 플랫폼은 검증된 값이다 */
    set.platform = {value: "X", source: "x_post_code"};

    /*
     * 그 계정의 팔로워 수를 서버가 직접 읽는다.
     *
     * 세션의 핸들만 쓴다 — 본문에서 받으면 남의 계정 숫자로 자기 조건을 채울 수 있다.
     * 못 읽으면 `unverified` 로 남고, 조건에 걸려 있으면 참여가 거절된다.
     * 관측 실패를 조건 미달로 바꾸지 않는다 (RULES.md §3.2).
     */
    const seen = await observeXProfile(session.xHandle);
    if (seen.status === "ok") {
      set.followers = {value: seen.profile.followers, source: "platform_api"};
      profileSnapshot = seen.profile.snapshotHash;
    }
  }

  /* 값이 아니라 "무엇을 근거로 했는지" 를 해시에 담는다 */
  const provenance = JSON.stringify({
    v: 2,
    who: session.id,
    handle: session.xHandle ?? null,
    profileSnapshot,
    sources: {
      followers: set.followers.source,
      score: set.score.source,
      category: set.category.source,
      platform: set.platform.source,
    },
  });

  return {set, sourceHash: keccak256(toHex(provenance))};
}
