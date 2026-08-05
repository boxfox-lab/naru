import type {Dict} from "@/lib/i18n";

/**
 * 광고주 로그인 방식.
 *
 * ## 지금 상태
 * `wallet`(브라우저 지갑)과 `email`만 실제로 동작한다. SSO는 provider가
 * 붙기 전까지 목록에 없다 — 눌러도 안 되는 버튼을 만들지 않는다 (UX.md §8.1).
 *
 * ## SSO를 붙일 때
 * GIWA는 어느 SDK에도 "지원 체인"으로 등록돼 있지 않다(thirdweb 레지스트리에
 * 91342는 없다). 그래도 EOA 로그인은 문제가 없다 — 서명에는 chainId만 있으면
 * 되고, 커스텀 체인은 어느 SDK든 받는다. 예: thirdweb v5
 *
 *   const giwa = defineChain({id: 91342, rpc: "https://sepolia-rpc.giwa.io"});
 *   const wallet = inAppWallet({auth: {options: ["google", "apple", "email"]}});
 *   const account = await wallet.connect({client, chain: giwa, strategy: "google"});
 *
 * 그러면 `AuthResult.address`에 그 주소를 넣고 나머지는 그대로 쓰면 된다.
 *
 * ## 가스리스는 별개다
 * GIWA Sepolia에 EntryPoint v0.6·v0.7·v0.8이 배포돼 있어 4337 자체는 가능하다.
 * 막히는 건 번들러다 — UserOperation을 실어 보낼 곳이 없다. 번들러를 직접
 * 띄우기 전까지, SSO로 로그인해도 광고주는 GIWA ETH로 가스를 낸다.
 * 그래서 SSO는 "지갑 설치가 필요 없다"까지만 파는 게 정직하다.
 */

export type AuthMethod = "wallet" | "email" | "sso";

export interface AuthResult {
  method: AuthMethod;
  /** 예치 트랜잭션에 서명할 주소. 이메일 가입이면 아직 없다 */
  address?: string;
  email?: string;
}

/**
 * 주소에서 광고주명 기본값을 만든다 — 지갑으로 들어오면 이름을 모른다.
 * 문구는 사전에 있다 (`t.auth.signup.defaultBrandName`).
 */
export function brandNameFromAddress(t: Dict, address: string) {
  return t.auth.signup.defaultBrandName(address.slice(2, 6).toUpperCase());
}
