import {keccak256, stringToHex, toHex} from "viem";
import type {Observation} from "../observe/types.js";
import {canonicalizeText, draftHash, firstDifference, type NormalizeInput} from "./normalize.js";

/**
 * 조건·브리프 판정 (PROTOCOL.md §5, RULES.md §2.2·§4).
 *
 * ⭐ **사전 체크와 사후 검수가 같은 함수를 쓴다.**
 * 초안 텍스트에 돌리면 사전 체크, 게시본에 돌리면 사후 검수다.
 * 둘이 다르면 "사전엔 통과였는데 사후엔 실패"가 나서 분쟁이 폭발한다.
 */

/** RULES.md §4 — 기계가 판정하는 규칙만. 정성 규칙은 사람(브랜드)이 사전승인에서 본다 */
export interface DeterministicRules {
  mustInclude?: string[];
  mustNotInclude?: string[];
  minLength?: number;
  /** 게시물 작성자가 이 핸들이어야 한다 (@ 없이). 사후 검수 전용 */
  expectedHandle?: string;
}

export interface CheckResult {
  label: string;
  passed: boolean;
  detail?: string;
}

export interface BriefCheck {
  passed: boolean;
  checks: CheckResult[];
  /** 통과한 규칙의 비트맵. ContentPreApproval.checksPassed에 기록한다 (PROTOCOL §5.4) */
  checksPassed: number;
}

/**
 * 결정적 규칙 검사 — 사전·사후 공용 코어.
 *
 * @param text 초안 원문 또는 게시본 정규화 텍스트
 */
export function checkBrief(text: string, rules: DeterministicRules): BriefCheck {
  const checks: CheckResult[] = [];

  for (const needle of rules.mustInclude ?? []) {
    checks.push({label: `필수 포함 "${needle}"`, passed: loose(text).includes(loose(needle))});
  }
  for (const needle of rules.mustNotInclude ?? []) {
    checks.push({label: `금지어 미포함 "${needle}"`, passed: !loose(text).includes(loose(needle))});
  }
  if (rules.minLength !== undefined) {
    const length = [...text].length;
    checks.push({
      label: `최소 길이 ${rules.minLength}자`,
      passed: length >= rules.minLength,
      detail: `실제 ${length}자`,
    });
  }

  // 비트맵은 규칙 순서에 의존하므로 rules.json 순서가 곧 계약이다
  let checksPassed = 0;
  checks.forEach((c, i) => {
    if (c.passed && i < 32) checksPassed |= 1 << i;
  });

  return {passed: checks.every((c) => c.passed), checks, checksPassed};
}

/*//////////////////////////////////////////////////////////////
                        사전 체크 (게시 전)
//////////////////////////////////////////////////////////////*/

export interface PrecheckResult extends BriefCheck {
  /** 승인 대상 초안의 해시. ContentPreApproval에 봉인된다 */
  draftHash: `0x${string}`;
  canonical: string;
}

/**
 * "이 글을 올리면 조건이 달성되는가"를 게시 전에 답한다.
 *
 * 여기서 통과하면 브랜드 승인 후 **지급이 보장된다** (PROTOCOL §5.5).
 * 인플루언서가 만들고 못 받을 리스크를 0으로 만드는 것이 이 단계의 목적이다.
 */
export function precheckDraft(draftText: string, rules: DeterministicRules): PrecheckResult {
  const canonical = canonicalizeText({text: draftText});
  return {
    ...checkBrief(canonical, rules),
    draftHash: draftHash({text: draftText}),
    canonical,
  };
}

/*//////////////////////////////////////////////////////////////
                        사후 검수 (게시 후)
//////////////////////////////////////////////////////////////*/

/** 승인본과 게시본의 동일성을 얼마나 엄격히 볼 것인가 */
export type MatchMode = "exact" | "rules";

export interface PostAuditResult {
  /** 지급 가능 여부 — 이 값이 정산을 결정한다 */
  payable: boolean;
  checks: CheckResult[];
  checksPassed: number;
  /** 게시본에서 계산한 해시 */
  publishedHash: `0x${string}`;
  /** 승인본과 동일한가 (approvedDraftHash를 준 경우에만 판정) */
  identical: boolean | null;
  difference: {index: number; expected: string; actual: string} | null;
  canonical: string;
}

/**
 * 게시본이 가이드대로 올라갔는지 검수한다. 결과가 정산 여부를 결정한다.
 *
 * 두 가지를 본다:
 *   1. 결정적 규칙 재검사 — 게시 후 편집으로 필수 문구를 지우는 것을 막는다
 *   2. 승인본과의 동일성 — X는 편집 기능이 있고 TG는 자유 편집이다
 *
 * @param approvedCanonical 승인 시점의 정규화 텍스트. 없으면 동일성 판정을 건너뛴다
 */
export function auditPublished(
  observation: Observation,
  rules: DeterministicRules,
  options: {mode?: MatchMode; approvedCanonical?: string} = {},
): PostAuditResult {
  const mode = options.mode ?? "exact";

  // 게시본을 초안과 같은 형태로 되돌린다 (t.co 복원 + 미디어 링크 제거)
  const input: NormalizeInput = {
    text: observation.text,
    urls: observation.urls,
    mediaUrls: observation.mediaUrls,
  };
  const canonical = canonicalizeText(input);

  const checks: CheckResult[] = [{label: "게시물 존재", passed: true}];

  if (rules.expectedHandle) {
    const expected = rules.expectedHandle.replace(/^@/, "").toLowerCase();
    const actual = observation.authorHandle.toLowerCase();
    checks.push({
      label: `작성자 @${expected}`,
      passed: actual === expected,
      detail: actual === expected ? undefined : `실제 @${observation.authorHandle}`,
    });
  }

  const brief = checkBrief(canonical, rules);
  checks.push(...brief.checks);

  let identical: boolean | null = null;
  let difference: PostAuditResult["difference"] = null;

  if (options.approvedCanonical !== undefined) {
    identical = canonical === options.approvedCanonical;
    if (!identical) difference = firstDifference(options.approvedCanonical, canonical);
    checks.push({
      label: "승인본과 동일",
      passed: identical,
      detail: identical ? undefined : `${difference?.index ?? 0}번째 글자부터 다름`,
    });
  }

  const rulesOk = checks.every((c) => c.label === "승인본과 동일" || c.passed);
  const payable = mode === "exact" ? checks.every((c) => c.passed) : rulesOk;

  return {
    payable,
    checks,
    checksPassed: brief.checksPassed,
    publishedHash: draftHash(input),
    identical,
    difference,
    canonical,
  };
}

/*//////////////////////////////////////////////////////////////
                            해시 헬퍼
//////////////////////////////////////////////////////////////*/

/** 조건 식별자를 해시로 봉인한다. rules.json의 condition과 1:1 대응 */
export function conditionHash(descriptor: string): `0x${string}` {
  return keccak256(stringToHex(descriptor));
}

/** 브리프 명세의 해시. Term.briefHash에 봉인되어 사후 변경이 불가능해진다 */
export function briefHash(rules: DeterministicRules): `0x${string}` {
  // 키 순서를 고정해 직렬화가 결정적이게 한다 (RULES.md §6)
  const canonical = JSON.stringify({
    minLength: rules.minLength ?? null,
    mustInclude: [...(rules.mustInclude ?? [])].sort(),
    mustNotInclude: [...(rules.mustNotInclude ?? [])].sort(),
  });
  return keccak256(stringToHex(canonical));
}

/** 관측 원문의 해시. 제3자가 같은 URL을 다시 쳐서 대조하는 기준점 */
export function snapshotHash(raw: Uint8Array): `0x${string}` {
  return keccak256(toHex(raw));
}

/** 규칙 문구 매칭은 대소문자·공백에 관대하게. 동일성 판정과 달리 편의가 우선이다 */
function loose(value: string): string {
  return value.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}
