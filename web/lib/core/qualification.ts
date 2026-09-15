import type {Eligibility} from "./types";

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
  /**
   * 우리가 준 코드를 그 계정에 올린 걸 서버가 읽어 확인했다 (`/api/session/link`).
   *
   * 이름에 `x` 가 남아 있는 이유: 이 문자열은 자격 어테스테이션의 출처 표시로
   * 이미 체인에 나가 있다. 뜻은 "코드 게시로 확인" 이고 매체를 가리지 않는다.
   */
  | "x_post_code"
  /** 계정에 이미 붙어 있는 지갑 서명을 읽어 확인했다 (Farcaster) */
  | "wallet_proof"
  /** 서버가 플랫폼에서 직접 읽었다 (`lib/observe/*Profile.ts`) */
  | "platform_api"
  /** zkTLS 증명 — 로그인해야 보이는 값까지 확인된다 (미연동) */
  | "zktls";

export function isVerified(source: QualificationSource): boolean {
  return source !== "unverified";
}

export interface QualifiedValue<T> {
  value: T;
  source: QualificationSource;
  /**
   * 이 값의 **눈금**. 없거나 1 이면 정확히 읽은 값이다.
   *
   * 매체가 값을 잘라서 내주는 경우가 있다 — TikTok 은 팔로워 10,000 이상에서
   * 유효숫자 3자리로 반올림한다. `17,900` 을 받았을 때 실제 값은 17,850~17,949
   * 어디든이다. 조건이 `17,900 이상` 이면 통과인지 미달인지 우리가 말할 수 없다.
   */
  resolution?: number;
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
 *
 * **눈금이 굵은 값도 여기 들어온다.** 매체가 팔로워를 잘라서 주는데 임계값이 그
 * 눈금 안에 들면, 통과라고도 미달이라고도 말할 수 없다. 통과로 넘기면 확인 못 한
 * 값으로 서명하는 것이고, 미달로 떨어뜨리면 자격 있는 사람이 일도 못 해 보고
 * 막힌다 (RULES.md §3.2). 둘 다 하지 않고 미확인으로 둔다.
 */
export function unverifiedGates(el: Eligibility, q: QualificationSet): GateCheck[] {
  return gatedFields(el).filter((g) => {
    if (!isVerified(q[g.field].source)) return true;
    if (g.field === "followers") return followersAmbiguous(el.minFollowers, q.followers);
    return false;
  });
}

/**
 * 임계값이 관측값의 눈금 안에 들어 있는가.
 *
 * 눈금이 1(정확한 값)이면 언제나 false — 지금까지처럼 컨트랙트가 그대로 비교한다.
 */
export function followersAmbiguous(min: number, seen: QualifiedValue<number>): boolean {
  const step = seen.resolution ?? 1;
  if (step <= 1 || min <= 0) return false;
  /* 눈금 아래로 잘렸어도 확실히 넘는다 */
  if (seen.value - step >= min) return false;
  /* 눈금 위로 올려 봐도 확실히 못 넘는다 — 진짜 미달이다. 컨트랙트가 거절하게 둔다 */
  if (seen.value + step < min) return false;
  return true;
}

/**
 * 값은 확인됐는데 캠페인 조건과 **다른** 것.
 *
 * 예전에는 이걸 체인까지 들고 가서 `PlatformMismatch` 로 되돌아왔다 — 되돌아오기
 * 전에 자격 어테스테이션 발급 가스를 이미 썼다. 매체가 늘면 이 어긋남이 흔해진다
 * (텔레그램을 인증한 사람이 X 캠페인을 누르는 것이 정상적인 상황이다).
 */
export function mismatchedGates(el: Eligibility, q: QualificationSet): GateCheck[] {
  const out: GateCheck[] = [];
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (el.platform && isVerified(q.platform.source) && !same(el.platform, q.platform.value)) {
    out.push({field: "platform"});
  }
  if (el.category && isVerified(q.category.source) && !same(el.category, q.category.value)) {
    out.push({field: "category"});
  }
  return out;
}
