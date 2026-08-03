import {keccak256, toHex} from "viem";
import type {Hex} from "viem";
import type {CredentialSet, CredentialSource} from "../credentials";
import {observeXProfile} from "../observe/xProfile";
import type {Session} from "./session";

/**
 * 자격 값을 모은다 — 서버 전용.
 *
 * 여기가 "무엇을 근거로 이 사람이 조건을 만족한다고 선언하는가" 를 정하는 자리다.
 * 크레덴셜 어테스테이션은 우리 어테스터 키로 서명되므로, 여기서 통과시킨 값은
 * 우리가 보증하는 값이 된다. 그래서 확인한 것만 통과시킨다.
 *
 * 새 검증 수단이 생기면 이 파일에 어댑터를 하나 더 붙이면 된다 —
 * zkTLS(Reclaim)든 플랫폼 공식 API든 호출하는 쪽은 안 바뀐다.
 */

/** 크리에이터가 적어 보낸 값. 조건에 걸린 항목이면 이것만으로는 통과하지 못한다 */
export interface SelfReported {
  followers?: number;
  score?: number;
  category?: string;
  platform?: string;
}

/**
 * zkTLS 증명이 붙어 있는가.
 *
 * 아직 연동하지 않았다. Reclaim 같은 zkTLS 제공자의 App ID·Secret 이 있어야
 * 증명을 검증할 수 있고, 그게 없는 동안은 이 경로가 항상 null 이다 —
 * 있는 척하지 않는다 (UX.md §8.1).
 *
 * 붙일 때 바뀌는 건 이 함수 하나다. 호출하는 쪽(`resolveCredential`)과
 * 참여·지급 라우트는 그대로다.
 */
export const ZKTLS_ENABLED = !!(process.env.RECLAIM_APP_ID ?? "").trim();

async function verifyZkTlsProof(_proof: unknown): Promise<{followers: number} | null> {
  if (!ZKTLS_ENABLED) return null;
  /*
   * 여기서 할 일:
   *   1. 증명의 어테스터 서명을 검증한다 (Reclaim attestor 집합의 공개키)
   *   2. claim 의 provider 가 우리가 기대한 것인지 본다 (Twitter User Profile)
   *   3. context 에서 followers_count 를 뽑는다
   *   4. 증명 id 를 돌려줘서 sourceHash 에 남긴다
   * App ID·Secret 이 없어서 아직 구현하지 않았다.
   */
  throw new Error("zkTLS 검증이 아직 구현되지 않았습니다");
}

export interface ResolvedCredential {
  set: CredentialSet;
  /**
   * 이 선언의 근거를 요약한 해시.
   *
   * 크레덴셜 어테스테이션의 `sourceHash` 에 들어간다. 전에는
   * `keccak256("naru.credential.v1")` 이라는 상수여서 아무 정보가 없었다 —
   * 이제 값마다 출처가 무엇이었는지가 온체인에 남는다.
   */
  sourceHash: Hex;
}

/**
 * 세션과 크리에이터가 적은 값으로 자격 한 벌을 만든다.
 *
 * 플랫폼 계정만 검증된다 — 서버가 코드 게시를 직접 읽어 확인한 핸들이 세션에 있다.
 * 팔로워·평판·분야는 확인 수단이 없어서 `self_reported` 로 남는다.
 */
export async function resolveCredential(
  session: Session,
  reported: SelfReported,
  zkProof?: unknown,
): Promise<ResolvedCredential> {
  const src = (s: CredentialSource) => s;

  let followers = {value: reported.followers ?? 0, source: src("self_reported")};
  let profileSnapshot: string | null = null;

  /*
   * 팔로워 수를 어테스터가 직접 읽는다.
   *
   * 세션의 핸들만 쓴다 — 그 핸들은 서버가 코드 게시를 확인한 값이라, 이 조회는
   * "확인된 계정의 팔로워 수" 가 된다. 본문에서 핸들을 받으면 남의 계정 숫자로
   * 자기 조건을 채울 수 있다.
   *
   * 못 읽으면 `self_reported` 로 남는다 → 조건에 걸려 있으면 참여가 거절된다.
   * 관측 실패를 조건 미달로 바꾸지 않고, 확인 안 된 값을 서명하지도 않는다.
   */
  if (session.xHandle) {
    const seen = await observeXProfile(session.xHandle);
    if (seen.status === "ok") {
      followers = {value: seen.profile.followers, source: src("platform_api")};
      profileSnapshot = seen.profile.snapshotHash;
    }
  }

  if (followers.source === "self_reported" && zkProof) {
    const proven = await verifyZkTlsProof(zkProof);
    if (proven) followers = {value: proven.followers, source: src("zktls")};
  }

  const set: CredentialSet = {
    followers,
    score: {value: reported.score ?? 0, source: src("self_reported")},
    category: {value: reported.category ?? "", source: src("self_reported")},
    /* 서버가 코드 게시를 읽어 확인한 계정. 이것만 지금 검증된다 */
    platform: session.xHandle
      ? {value: reported.platform ?? "X", source: src("x_post_code")}
      : {value: reported.platform ?? "", source: src("self_reported")},
  };

  /* 출처를 그대로 해시에 담는다. 값이 아니라 "무엇을 근거로 했는지" 가 남아야 한다 */
  const provenance = JSON.stringify({
    v: 1,
    who: session.id,
    handle: session.xHandle ?? null,
    /* 팔로워를 직접 읽었으면 그 관측 원문의 해시. 제3자가 같은 핸들로 대조할 수 있다 */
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
