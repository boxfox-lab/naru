import type {Eligibility} from "./demo/types";

/**
 * 참여 자격의 **출처**.
 *
 * 컨트랙트는 크레덴셜 어테스테이션에 적힌 값을 캠페인 조건과 대조한다. 그 대조는
 * 진짜로 돌지만, **우리가 서명해 준 값이 맞다는 보장이 따로 필요하다.** 전에는
 * 클라이언트가 보낸 팔로워 수를 그대로 서명했다 — 컨트랙트 검사가 통과하는 건
 * 우리가 그 숫자를 서명해 줬기 때문이고, 아무도 확인한 적이 없었다.
 *
 * 그래서 값마다 어디서 왔는지를 같이 들고 다닌다. 캠페인이 조건으로 거는 항목은
 * **검증된 출처가 있어야만** 서명한다. 없으면 참여를 거절한다 — 거절이 거짓 보증보다 낫다.
 */
export type CredentialSource =
  /** 크리에이터가 적은 값. 어떤 조건도 만족시키지 못한다 */
  | "self_reported"
  /** 우리가 준 코드를 그 계정으로 올린 걸 서버가 읽어 확인했다 (`/api/session/x`) */
  | "x_post_code"
  /** zkTLS 증명 — 로그인해야 보이는 값까지 확인된다 (Reclaim 등) */
  | "zktls"
  /** 플랫폼 공식 API를 우리가 직접 호출해 읽었다 */
  | "platform_api";

/** 검증된 출처인가. `self_reported` 만 아니다 */
export function isVerified(source: CredentialSource): boolean {
  return source !== "self_reported";
}

export interface CredentialField<T> {
  value: T;
  source: CredentialSource;
}

/**
 * 자격 값 한 벌.
 *
 * 값마다 출처가 붙는다. 지금 검증되는 건 플랫폼 계정(`x_post_code`)뿐이고,
 * 팔로워·평판은 아직 확인 수단이 없다.
 */
export interface CredentialSet {
  followers: CredentialField<number>;
  score: CredentialField<number>;
  category: CredentialField<string>;
  platform: CredentialField<string>;
}

/** 이 조건을 걸려면 어떤 값이 검증돼 있어야 하는가 */
export interface GateCheck {
  field: keyof CredentialSet;
  label: string;
  required: boolean;
}

/**
 * 캠페인이 실제로 거는 조건만 골라낸다.
 *
 * 컨트랙트도 0/빈 값을 "무관"으로 본다. 안 걸린 조건에 증명을 요구하면 아무도
 * 참여하지 못한다 (`lib/demo/eligibility.ts` 와 같은 규칙이다).
 */
export function gatedFields(el: Eligibility): GateCheck[] {
  return [
    {field: "followers" as const, label: "팔로워 수", required: el.minFollowers > 0},
    {field: "score" as const, label: "평판 온도", required: el.minTemp > 0},
    {field: "category" as const, label: "분야", required: !!el.category},
    {field: "platform" as const, label: "플랫폼 계정", required: !!el.platform},
  ].filter((g) => g.required);
}

/**
 * 조건으로 걸린 값 중 검증되지 않은 것.
 *
 * 비어 있지 않으면 참여를 거절해야 한다 — 그 값으로 서명하면 확인하지 않은 것을
 * 확인했다고 선언하는 것이 된다.
 */
export function unverifiedGates(el: Eligibility, cred: CredentialSet): GateCheck[] {
  return gatedFields(el).filter((g) => !isVerified(cred[g.field].source));
}
