import {keccak256, stringToHex} from "viem";

/**
 * 텍스트 정규화 — 사전승인과 사후검수가 같은 해시를 내게 만든다.
 *
 * ⚠️ 이게 없으면 §5 설계가 성립하지 않는다.
 * X는 본문의 링크를 t.co로 치환해 게시한다. 초안에 `https://naru.link/c/12/0/abc`를
 * 썼어도 게시본 text에는 `https://t.co/aBcD1234`가 들어간다. 그대로 해시하면
 * **승인본과 게시본이 항상 불일치**한다.
 *
 * 해결: 게시본을 원본 URL로 되돌린 뒤 해시한다 (entities.urls[].expanded_url).
 *
 * 정규화 규칙 — 바꾸면 기존 draftHash가 전부 무효가 되므로 RULES.md와 함께 고칠 것:
 *   1. t.co 링크를 expanded_url로 복원
 *   2. 플랫폼이 덧붙인 미디어 링크 제거 (초안에 없던 것)
 *   3. 유니코드 NFC 정규화
 *   4. 개행을 공백으로, 연속 공백을 하나로
 *   5. 앞뒤 공백 제거
 *
 * 대소문자는 **유지한다.** 승인본 대조는 정확해야 한다.
 */

export interface UrlEntity {
  /** 본문에 실제로 들어간 축약 링크 (t.co/…) */
  shortUrl: string;
  /** 원본 링크 */
  expandedUrl: string;
}

export interface NormalizeInput {
  text: string;
  /** 게시본에만 있다. 초안은 비운다 */
  urls?: UrlEntity[];
  /** 플랫폼이 덧붙인 미디어 링크. 초안에 없으므로 제거 대상 */
  mediaUrls?: string[];
}

export function canonicalizeText(input: NormalizeInput): string {
  let text = input.text;

  // 1. 축약 링크를 원본으로 되돌린다
  for (const {shortUrl, expandedUrl} of input.urls ?? []) {
    if (shortUrl) text = text.split(shortUrl).join(expandedUrl);
  }

  // 2. 미디어 링크는 플랫폼이 붙인 것이라 초안에 없다
  for (const mediaUrl of input.mediaUrls ?? []) {
    if (mediaUrl) text = text.split(mediaUrl).join("");
  }

  // 3~5
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** 승인본·게시본의 동일성 판정 기준 */
export function draftHash(input: NormalizeInput): `0x${string}` {
  return keccak256(stringToHex(canonicalizeText(input)));
}

/** 불일치 시 사람이 원인을 볼 수 있게 첫 갈림 지점을 알려준다 */
export function firstDifference(a: string, b: string): {index: number; expected: string; actual: string} | null {
  const min = Math.min(a.length, b.length);
    for (let i = 0; i < min; i++) {
    if (a[i] !== b[i]) {
      return {index: i, expected: a.slice(i, i + 40), actual: b.slice(i, i + 40)};
    }
  }
  if (a.length === b.length) return null;
  return a.length > b.length
    ? {index: min, expected: a.slice(min, min + 40), actual: "(없음)"}
    : {index: min, expected: "(없음)", actual: b.slice(min, min + 40)};
}
