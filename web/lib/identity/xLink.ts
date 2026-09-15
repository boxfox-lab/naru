import {hasLinkCode as has, linkCode} from "./link";

/**
 * X 인증 코드 — `link.ts` 의 얇은 껍데기.
 *
 * ⚠️ **값이 달라졌다.** 재료(`x-link:{소문자 주소}` 의 keccak)는 그대로지만 길이가
 * 8자에서 16자로 늘었다 (`link.ts` 의 `CODE_LEN`). 새 코드는 옛 코드로 시작하는
 * 접두 확장이라 눈으로는 비슷해 보이는데, `hasLinkCode` 는 16자 문자열을 통째로
 * 찾으므로 **옛 8자 코드만 담은 글로는 재인증이 안 된다** — 그 사람은 새 코드로
 * 한 번 더 올려야 한다.
 *
 * 그래도 되돌리지 않는다. 8자는 32비트라 남의 코드와 같은 코드가 나오는 지갑을
 * 갈아서 만들 수 있었다 — 길이가 곧 방어인 이유는 `link.ts` 머리말에 적혀 있다.
 */
export function xLinkCode(address: string): string {
  return linkCode("x", address);
}

export function hasLinkCode(text: string, address: string): boolean {
  return has(text, "x", address);
}
