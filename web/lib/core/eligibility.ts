import type {Eligibility, Influencer} from "./types";

/**
 * 참여 자격 판정.
 *
 * ⚠️ **안 걸어 둔 조건은 검사하지 않는다.** 컨트랙트도 그렇게 본다 — `Eligibility`의
 * `category`·`platform`이 0이면 "무관"이고, `minScore`·`minFollowers`가 0이면 하한이
 * 없다(CampaignEscrow `_checkEligibility`). 화면이 무조건 검사하면 "팔로워 1000명
 * 이상"만 걸어 둔 캠페인에 아무도 통과하지 못한다 — 분야가 빈 문자열이라
 * `categories.includes("")`가 항상 false 이기 때문이다.
 *
 * 목록(`me/find`)과 상세(`store.myCampaign`)가 같은 답을 내야 하므로 여기 하나만 둔다.
 * 갈라 두면 목록에서는 참여 가능인데 상세에서는 조건 미달로 보이게 된다.
 */

export interface EligibilityCheck {
  label: string;
  ok: boolean;
  /** 상세 화면용 — 내 값과 기준을 나란히 */
  value: string;
  /** 목록 화면용 — 무엇이 얼마나 모자란지 */
  missing?: string;
}

export function eligibilityChecks(me: Influencer, el: Eligibility): EligibilityCheck[] {
  const out: EligibilityCheck[] = [];

  if (el.minTemp > 0) {
    out.push({
      label: "평판 온도",
      ok: me.temp >= el.minTemp,
      value: `${me.temp.toFixed(1)}° / ${el.minTemp}° 이상`,
      missing: `평판 온도 ${(el.minTemp - me.temp).toFixed(1)}° 부족`,
    });
  }
  if (el.minFollowers > 0) {
    out.push({
      label: "팔로워",
      ok: me.followers >= el.minFollowers,
      value: `${me.followers.toLocaleString()} / ${el.minFollowers.toLocaleString()} 이상`,
      missing: `팔로워 ${(el.minFollowers - me.followers).toLocaleString()}명 부족`,
    });
  }
  if (el.category) {
    out.push({
      label: "분야",
      ok: me.categories.includes(el.category),
      value: me.categories.join(" · "),
      missing: `${el.category} 분야가 아님`,
    });
  }

  return out;
}

/** 모자란 조건만 사람 말로 */
export function eligibilityMissing(me: Influencer, el: Eligibility): string[] {
  return eligibilityChecks(me, el)
    .filter((c) => !c.ok)
    .map((c) => c.missing ?? c.label);
}
