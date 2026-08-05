import type {Eligibility} from "./core/types";

/**
 * 참여 자격과 그 **출처**.
 *
 * 컨트랙트는 자격 어테스테이션(PROTOCOL §4 InfluencerCredential)에 적힌 값을 캠페인
 * 조건과 대조한다. 그 대조는 진짜로 돌지만, **우리가 서명해 준 값이 맞다는 보장이
 * 따로 필요하다.**
 *
 * ⚠️ **크리에이터가 값을 보내는 경로는 없다.** 전에는 요청 본문의 `credential` 을
 * 그대로 서명해서, 팔로워를 999,999 로 적어 보내면 통과했다. 그 필드를 없앴다 —
 * 자격은 전부 서버가 읽어서 만든다. 읽어내지 못하면 `unverified` 이고, 그 값을
 * 조건으로 건 캠페인은 참여가 거절된다.
 */
export type QualificationSource =
  /**
   * 확인된 출처가 없다. 어떤 조건도 만족시키지 못한다.
   *
   * "자기신고" 가 아니다 — 신고할 자리가 없다. 서버가 못 읽으면 없는 것이다.
   */
  | "unverified"
  /** 우리가 준 코드를 그 계정으로 올린 걸 서버가 읽어 확인했다 (`/api/session/x`) */
  | "x_post_code"
  /** 서버가 플랫폼에서 직접 읽었다 (`lib/observe/xProfile.ts`) */
  | "platform_api"
  /** zkTLS 증명 — 로그인해야 보이는 값까지 확인된다 (미연동) */
  | "zktls";

export function isVerified(source: QualificationSource): boolean {
  return source !== "unverified";
}

export interface QualifiedValue<T> {
  value: T;
  source: QualificationSource;
}

/** 자격 값 한 벌. 전부 서버가 만든다 */
export interface QualificationSet {
  followers: QualifiedValue<number>;
  score: QualifiedValue<number>;
  category: QualifiedValue<string>;
  platform: QualifiedValue<string>;
}

/**
 * 조건 항목.
 *
 * 이름을 들고 다니지 않는다 — 이 함수는 서버(`/api/join`)에서도 돌고, 서버는
 * 보는 사람이 어느 언어로 읽는지 모른다. 이름은 화면에서 `gateLabel`로 붙인다
 * (`lib/i18n/format.ts`).
 */
export interface GateCheck {
  field: keyof QualificationSet;
}

/**
 * 캠페인이 실제로 거는 조건만 골라낸다.
 *
 * 컨트랙트도 0·빈 값을 "무관" 으로 본다. 안 걸린 조건에 증명을 요구하면 아무도
 * 참여하지 못한다 (`lib/core/eligibility.ts` 와 같은 규칙이다).
 */
export function gatedFields(el: Eligibility): GateCheck[] {
  const out: GateCheck[] = [];
  if (el.minFollowers > 0) out.push({field: "followers"});
  if (el.minTemp > 0) out.push({field: "score"});
  if (el.category) out.push({field: "category"});
  if (el.platform) out.push({field: "platform"});
  return out;
}

/**
 * 조건으로 걸린 값 중 서버가 확인하지 못한 것.
 *
 * 비어 있지 않으면 참여를 거절해야 한다 — 그 값으로 서명하면 확인하지 않은 것을
 * 확인했다고 선언하는 것이 된다.
 */
export function unverifiedGates(el: Eligibility, q: QualificationSet): GateCheck[] {
  return gatedFields(el).filter((g) => !isVerified(q[g.field].source));
}
