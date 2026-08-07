import {keccak256, toHex} from "viem";

/**
 * X 계정 인증 코드.
 *
 * 문제: 게시물을 읽어도 "이 사람이 올렸다"는 말할 수 없다. 남의 글 주소를 넣어도
 * 규칙만 맞으면 통과하기 때문이다.
 *
 * 해결: 우리가 준 코드를 그 계정으로 한 번 올리게 한다. 그 계정에 글을 쓸 수 있는
 * 사람만 코드를 게시할 수 있으므로, 게시물의 작성자 핸들을 그 사람 것으로 묶는다.
 *
 * ⚠️ 코드는 **지갑 주소**에서 나온다. 예전에는 크리에이터 id 였는데, 지갑이 신원이
 * 되면서 그러면 안 된다 — 세션이 바뀌거나 다시 로그인하면 코드가 달라져서, 이미
 * 올려 둔 글로 재인증을 못 하게 된다. 주소로 묶으면 언제 다시 와도 같은 코드다.
 *
 * ⚠️ 코드는 계정 소유를 증명하지, 비밀을 지키지 않는다. 공개된 게시물에 들어가므로
 * 남이 볼 수 있다 — 다만 남의 계정으로는 올릴 수 없으니 목적은 달성된다.
 */
export function xLinkCode(address: string): string {
  return `naru-${keccak256(toHex(`x-link:${address.toLowerCase()}`)).slice(2, 10)}`;
}

/** 인증용 게시물이 맞는지 — 코드가 본문에 있어야 한다 */
export function hasLinkCode(text: string, address: string): boolean {
  return text.toLowerCase().includes(xLinkCode(address).toLowerCase());
}
