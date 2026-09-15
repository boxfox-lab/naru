import {keccak256, toHex} from "viem";
import type {Platform} from "@/lib/observe/types";

/**
 * 계정 인증 코드.
 *
 * 문제: 게시물을 읽어도 "이 사람이 올렸다"는 말할 수 없다. 남의 글 주소를 넣어도
 * 규칙만 맞으면 통과하기 때문이다.
 *
 * 해결: 우리가 준 코드를 그 계정에 한 번 남기게 한다 (게시물 또는 소개글). 그
 * 계정에 글을 쓸 수 있는 사람만 남길 수 있으므로, 그 계정을 이 지갑에 묶는다.
 *
 * ⚠️ 코드는 **지갑 주소**에서 나온다. 크리에이터 id 로 만들면 다시 로그인할 때
 * 코드가 달라져서, 이미 올려 둔 글로 재인증을 못 한다.
 *
 * ⚠️ 코드는 계정 소유를 증명하지, 비밀을 지키지 않는다. 공개된 자리에 들어가므로
 * 남이 볼 수 있다 — 남의 계정에는 올릴 수 없으니 목적은 달성되지만, **같은 코드를
 * 남이 자기 계정에 올려 그 계정을 이 지갑에 묶어 버리는 것**은 막지 못한다.
 * 그건 발급 쪽에서 막는다 (`lib/server/identityIndex.ts` — 한 계정은 한 지갑에만).
 *
 * ⚠️ 매체마다 코드가 다르다. 같으면 X 에 올린 코드를 텔레그램 인증에 그대로 쓸 수
 * 있고, 그러면 계정 하나를 인증해 놓고 여러 매체를 주장할 수 있다.
 *
 * ⚠️ **길이가 곧 방어다.** 예전에는 8자리(32비트)였다. 코드는 공개된 자리에
 * 적히고 주소는 무한히 만들 수 있으므로, 남의 코드와 **같은 코드가 나오는 지갑**
 * 을 갈아서 만들 수 있었다 — vanity 주소 생성기 속도면 43억 번은 GPU 로 몇 분이다.
 * 그 지갑으로 로그인해 남의 프로필 주소를 내면, 아직 체인 기록이 없는 계정
 * (어테스터가 가스 부족으로 실패했을 때가 그렇다)은 그대로 뺏긴다. 되돌릴 철회
 * 도구도 없다. 16자리(64비트)면 같은 방법이 성립하지 않는다.
 */
const CODE_LEN = 16;

export function linkCode(platform: Platform, address: string): string {
  return `naru-${keccak256(toHex(`${platform}-link:${address.toLowerCase()}`)).slice(2, 2 + CODE_LEN)}`;
}

/** 그 자리에 코드가 있는지 — 게시물 본문이든 소개글이든 같은 판정이다 */
export function hasLinkCode(text: string, platform: Platform, address: string): boolean {
  return text.toLowerCase().includes(linkCode(platform, address).toLowerCase());
}
