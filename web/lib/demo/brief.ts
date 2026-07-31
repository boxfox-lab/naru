import type {Campaign, RuleCheck} from "./types";

/**
 * 브리프 검사기.
 *
 * 프로덕션에서는 어테스터가 판정한다. 여기서는 같은 규칙을 클라이언트에서
 * 흉내 내어, 본문을 고치면 체크가 즉시 바뀌는 걸 보여준다.
 *
 * 시드(seed.ts)와 폰 화면(store.tsx) 양쪽에서 쓰기 때문에 별도 모듈에 둔다.
 * 시드가 store를 import하면 순환 참조가 된다.
 */

const COMPETITORS = ["설화수", "이니스프리", "라네즈", "sulwhasoo", "innisfree", "laneige"];
const MEDICAL = ["치료", "완치", "의학적", "cure", "heals"];

export function checkBrief(body: string, campaign: Campaign): RuleCheck[] {
  const lower = body.toLowerCase();
  const head = body.split("\n").slice(0, 3).join("\n").toLowerCase();
  const code = campaign.discountCode.toLowerCase();

  return campaign.rules.map((rule): RuleCheck => {
    const base = {ruleId: rule.id, text: rule.text};
    switch (rule.id) {
      case "r1":
        return {...base, state: /비건|vegan/i.test(body) ? "pass" : "fail"};
      case "r2": {
        if (!code) return {...base, state: "later", note: "할인코드 미설정"};
        if (head.includes(code)) return {...base, state: "pass"};
        return {
          ...base,
          state: "fail",
          note: lower.includes(code) ? "코드가 첫 3줄 밖에 있습니다" : undefined,
        };
      }
      case "r3":
        return {...base, state: /#ad\b|#paidpartnership|#광고/i.test(body) ? "pass" : "fail"};
      case "r4": {
        const hit = COMPETITORS.find((c) => lower.includes(c.toLowerCase()));
        return {...base, state: hit ? "fail" : "pass", note: hit ? `"${hit}" 발견` : undefined};
      }
      case "r5": {
        const hit = MEDICAL.find((c) => lower.includes(c.toLowerCase()));
        return {...base, state: hit ? "fail" : "pass", note: hit ? `"${hit}" 발견` : undefined};
      }
      case "r6":
        return {...base, state: "later", note: "게시물 확인 시 판정"};
      case "r7":
        return {...base, state: "later", note: "게시 30일 후 판정"};
      default:
        return {...base, state: "later"};
    }
  });
}
