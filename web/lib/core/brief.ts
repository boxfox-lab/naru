import {keccak256, toHex} from "viem";
import type {BriefRule, Campaign, RuleCheck} from "./types";

/**
 * 브리프 검사기 — **돈이 나가는 판정이 여기서 난다.**
 *
 * ⚠️ 예전 머리말은 이걸 "프로덕션에서는 어테스터가 판정하고 여기서는 클라이언트에서
 * 흉내 낸 것" 이라고 적어 두었다. 지금은 아니다 (2026-08-07 정정). `/api/payout` 이
 * 게시본을 다시 관측한 뒤 **이 함수로 판정하고**, 통과해야 어테스테이션을 발급해
 * `pay()` 를 부른다. 여기를 느슨하게 고치면 규칙을 어긴 글에 돈이 나간다.
 *
 * 화면(초안 검수)과 서버(지급)가 같은 함수를 쓰는 것이 요점이다. 갈라 두면
 * "사전엔 통과였는데 사후엔 실패" 가 생긴다.
 */

const COMPETITORS = ["설화수", "이니스프리", "라네즈", "sulwhasoo", "innisfree", "laneige"];
const MEDICAL = ["치료", "완치", "의학적", "cure", "heals"];
/** 수익 보장은 국내에서 표시광고법·자본시장법 문제가 되고, 해외도 대체로 금지된다 */
const RETURN_PROMISE = [
  "수익 보장",
  "수익보장",
  "원금 보장",
  "확정 수익",
  "떡상",
  "무조건 오",
  "guaranteed return",
  "guaranteed profit",
  "risk-free",
  "to the moon",
];

/**
 * ⚠️ 판정 기준은 `rule.check`다. `rule.id`로 분기하면 안 된다 — 캠페인 종류마다
 * 같은 id가 다른 규칙을 가리킨다 (types.ts §RuleCheckKind).
 *
 * 부르는 곳은 셋이다: 초안 검수 화면 · 게시본 재판정 · `/api/payout`.
 */
export function checkBrief(body: string, campaign: Campaign): RuleCheck[] {
  const lower = body.toLowerCase();
  const head = body.split("\n").slice(0, 3).join("\n").toLowerCase();
  const code = campaign.discountCode.toLowerCase();

  const forbid = (base: {ruleId: string; text: string}, words: string[]): RuleCheck => {
    const hit = words.find((w) => lower.includes(w.toLowerCase()));
    return {...base, state: hit ? "fail" : "pass", note: hit ? {code: "found", word: hit} : undefined};
  };

  return campaign.rules.map((rule): RuleCheck => {
    const base = {ruleId: rule.id, text: rule.text};
    switch (rule.check) {
      case "vegan_mention":
        return {...base, state: /비건|vegan/i.test(body) ? "pass" : "fail"};
      case "code_in_head": {
        if (!code) return {...base, state: "later", note: {code: "noCode"}};
        if (head.includes(code)) return {...base, state: "pass"};
        return {
          ...base,
          state: "fail",
          note: lower.includes(code) ? {code: "outsideHead"} : undefined,
        };
      }
      case "ad_disclosure":
        return {...base, state: /#ad\b|#paidpartnership|#광고/i.test(body) ? "pass" : "fail"};
      case "no_competitor_brand":
        return forbid(base, COMPETITORS);
      case "no_medical_claim":
        return forbid(base, MEDICAL);
      case "no_return_promise":
        return forbid(base, RETURN_PROMISE);
      /* 톤·비방은 기계가 못 본다. 광고주가 초안 검수에서 판정하고, 승인하면 거기서 끝난다 */
      case "manual":
        return {...base, state: "later", note: {code: "manual"}};
      case "retention":
        return {...base, state: "later", note: {code: "retention"}};
      default:
        /* 기준이 안 적힌 규칙. 추측해서 거부하지 않는다 */
        return {...base, state: "later", note: {code: "unspecified"}};
    }
  });
}


/* ─────────────────────────── briefHash ───────────────────────────
 * 요청사항을 잠그는 값이다. 예치할 때 이 해시가 컨트랙트에 들어가고,
 * 사전승인 어테스테이션의 첫 워드도 이 값이어야 한다 (PROTOCOL.md §5.4).
 *
 * 그래서 지어낼 수 없다. 규칙이 한 글자만 달라도 해시가 달라져야
 * "나중에 조건을 바꿔 지급을 거부할 수 없다"는 말이 성립한다.
 *
 * 직렬화 방식은 어테스터와 한 글자도 다르면 안 된다. 바꾸면 기존
 * 캠페인의 사전승인이 전부 깨진다.
 *   `${kind}:${text}` 를 id 오름차순으로 줄바꿈으로 잇는다.
 * ───────────────────────────────────────────────────────────────── */

export function canonicalBrief(rules: BriefRule[]) {
  return rules
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((r) => `${r.kind}:${r.text}`)
    .join("\n");
}

/** 0x + 64자리. 그대로 bytes32로 쓴다 */
export function computeBriefHash(rules: BriefRule[]) {
  return keccak256(toHex(canonicalBrief(rules)));
}

/** 화면에 줄여서 보여줄 때 */
export function shortBrief(hash: string) {
  return hash.length > 14 ? `${hash.slice(0, 10)}…${hash.slice(-6)}` : hash;
}
