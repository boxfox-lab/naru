import {keccak256, toHex} from "viem";

/**
 * X 계정 연결.
 *
 * 문제: 게시물을 읽어도 "이 사람이 올렸다"는 말할 수 없다. 남의 글 주소를 넣어도
 * 규칙만 맞으면 통과하기 때문이다.
 *
 * 해결: 우리가 준 코드를 그 계정으로 한 번 올리게 한다. 그 계정에 글을 쓸 수 있는
 * 사람만 코드를 게시할 수 있으므로, 게시물의 작성자 핸들을 그 사람 것으로 묶는다.
 * 이후 게시물 제출은 작성자가 묶인 핸들과 같아야 통과한다.
 *
 * OAuth를 쓰지 않는 이유는 X API 키가 없어서다. 키가 생기면 이 파일과
 * `/api/observe`만 바뀌고 나머지 흐름은 그대로다.
 *
 * ⚠️ 코드는 계정 소유를 증명하지, 비밀을 지키지 않는다. 공개된 게시물에 들어가므로
 * 남이 볼 수 있다 — 다만 남의 계정으로는 올릴 수 없으니 목적은 달성된다.
 */
export function xLinkCode(influencerId: string): string {
  return `naru-${keccak256(toHex(`x-link:${influencerId}`)).slice(2, 10)}`;
}

/** 연결용 게시물이 맞는지 — 코드가 본문에 있어야 한다 */
export function hasLinkCode(text: string, influencerId: string): boolean {
  return text.toLowerCase().includes(xLinkCode(influencerId).toLowerCase());
}
