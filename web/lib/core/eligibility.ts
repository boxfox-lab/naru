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
 * 목록(`me/find`)과 상세(`core/selectors`)가 같은 답을 내야 하므로 여기 하나만 둔다.
 * 갈라 두면 목록에서는 참여 가능인데 상세에서는 조건 미달로 보이게 된다.
 *
 * ⚠️ **문장을 만들지 않는다.** 전에는 사전을 인자로 받아 `팔로워 3,000 / 1,000 이상`
 * 같은 완성된 문장을 돌려줬다. 그래서 도메인 판정이 화면 언어를 알아야 했고,
 * 이 함수를 부르는 셀렉터까지 `Dict` 를 끌고 다녔다. 지금은 값만 돌려주고
 * 문장은 `lib/i18n/format.ts` 가 만든다.
 */

/** 어떤 조건을 봤는가. 값의 모양이 조건마다 달라서 판별 유니온으로 둔다 */
export type EligibilityCheck =
  | {kind: "temp"; ok: boolean; mine: number; need: number}
  | {kind: "followers"; ok: boolean; mine: number; need: number}
  | {kind: "category"; ok: boolean; mine: string[]; need: string};

export function eligibilityChecks(me: Influencer, el: Eligibility): EligibilityCheck[] {
  const out: EligibilityCheck[] = [];

  if (el.minTemp > 0) {
    out.push({kind: "temp", ok: me.temp >= el.minTemp, mine: me.temp, need: el.minTemp});
  }
  if (el.minFollowers > 0) {
    out.push({
      kind: "followers",
      ok: me.followers >= el.minFollowers,
      mine: me.followers,
      need: el.minFollowers,
    });
  }
  if (el.category) {
    out.push({
      kind: "category",
      ok: me.categories.includes(el.category),
      mine: me.categories,
      need: el.category,
    });
  }

  return out;
}

/** 모자란 조건만. 목록 화면이 "무엇이 얼마나 모자란지" 를 적는 데 쓴다 */
export function unmetChecks(me: Influencer, el: Eligibility): EligibilityCheck[] {
  return eligibilityChecks(me, el).filter((c) => !c.ok);
}
