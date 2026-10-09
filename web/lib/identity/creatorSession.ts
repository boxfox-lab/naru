import type {Dict} from "@/lib/i18n";
import {toHex} from "viem";
import {
  bindSessionAddress,
  loginWithWallet,
  requestLoginNonce,
  destroySession,
  linkAccount,
  readSession,
  type SessionInfo,
  type LinkResponse,
} from "@/remotes";
import {ensureWalletProvider} from "@/lib/chain/walletConnect";
import {bindMessage, loginMessage} from "./signedMessages";

/**
 * 크리에이터 세션 — 브라우저 쪽.
 *
 * 서버가 지급·참여를 세션으로 막는다 (`lib/server/session.ts`). 그래서 로그인할 때
 * 쿠키를 받아 두고, **대금을 받을 지갑을 서명으로 한 번 묶어야** 한다.
 *
 * ⚠️ 예전에는 브라우저에서 키를 만들어 localStorage 에 넣고 그걸 수취 주소로 썼다.
 * 저장소를 비우면 키가 사라지고 그 주소로 받은 돈은 영영 못 꺼낸다 — 테스트넷이면
 * 몰라도 실제 대금에는 쓸 수 없는 방식이었다. 이제 크리에이터 본인 지갑을 쓴다.
 *
 * 서명은 **묶을 때 한 번뿐**이다. 지급은 `pay()` 가 permissionless 라 서버가 대신
 * 부르고 돈은 어테스테이션의 recipient 로 간다 — 크리에이터가 매번 서명하지 않는다.
 */

export type LoginResult =
  | {ok: true; address: string; id: string}
  | {ok: false; reason: "no_wallet" | "rejected"}
  | {ok: false; reason: "failed"; message: string};

/**
 * 지갑으로 로그인한다.
 *
 * 서버가 준 1회용 nonce 를 서명한다 — 주소만 서명하면 그 서명 하나가 영구
 * 입장권이 되기 때문이다. 서명은 이 한 번뿐이고, 지급은 서버가 대신 부른다.
 */
export async function loginWithWalletFlow(): Promise<LoginResult> {
  let provider;
  try {
    /* 심어진 지갑이 없으면 WalletConnect 모달 (앱 안 브라우저) */
    provider = await ensureWalletProvider();
  } catch (err) {
    if ((err as {code?: number})?.code === 4001) return {ok: false, reason: "rejected"};
    return {ok: false, reason: "failed", message: (err as Error)?.message ?? ""};
  }
  if (!provider) return {ok: false, reason: "no_wallet"};

  try {
    const accounts = (await provider.request({method: "eth_requestAccounts"})) as string[];
    const address = accounts?.[0];
    if (!address) return {ok: false, reason: "rejected"};

    const {nonce} = await requestLoginNonce();
    const signature = (await provider.request({
      method: "personal_sign",
      params: [toHex(loginMessage(nonce)), address],
    })) as string;

    const body = await loginWithWallet({address, signature, nonce});
    if (body?.error || !body?.session) {
      return {ok: false, reason: "failed", message: body?.error ?? ""};
    }
    return {ok: true, address: body.session.address, id: body.session.id};
  } catch (err) {
    if ((err as {code?: number})?.code === 4001) return {ok: false, reason: "rejected"};
    return {ok: false, reason: "failed", message: (err as Error)?.message ?? ""};
  }
}

/**
 * 로그인이 안 된 이유.
 *
 * 사전을 받는다 — 여기서 문장을 만들면 영어 화면에 한국어 안내가 뜬다.
 * `failed` 의 `message` 는 서버·지갑이 준 문장이라 번역할 수 없어 그대로 흘린다.
 */
export function loginReason(t: Dict, r: Exclude<LoginResult, {ok: true}>): string {
  if (r.reason === "no_wallet") return t.auth.wallet.loginNoWallet;
  if (r.reason === "rejected") return t.auth.wallet.loginRejected;
  return r.reason === "failed" && r.message ? r.message : t.auth.wallet.loginFailed;
}

export async function closeSession(): Promise<void> {
  await destroySession();
}

export function currentSession(): Promise<SessionInfo | null> {
  return readSession();
}

export type BindResult =
  | {ok: true; address: string}
  /** 지갑이 없다. 텔레그램·카카오 인앱 브라우저에는 주입된 지갑이 없다 */
  | {ok: false; reason: "no_wallet"}
  /** 사용자가 연결이나 서명을 거절했다 */
  | {ok: false; reason: "rejected"}
  | {ok: false; reason: "failed"; message: string};

/**
 * 대금 받을 지갑을 세션에 묶는다.
 *
 * 이미 묶여 있고 지금 연결된 주소와 같으면 서명을 다시 요구하지 않는다.
 * 서버가 주소를 본문에서 받지 않기 때문에, 이걸 해 두지 않으면 지급이 막힌다.
 */
export async function bindPayoutAddress(influencerId: string): Promise<BindResult> {
  let provider;
  try {
    /* 심어진 지갑이 없으면 WalletConnect 모달 (앱 안 브라우저) */
    provider = await ensureWalletProvider();
  } catch (err) {
    if ((err as {code?: number})?.code === 4001) return {ok: false, reason: "rejected"};
    return {ok: false, reason: "failed", message: (err as Error)?.message ?? ""};
  }
  if (!provider) return {ok: false, reason: "no_wallet"};

  try {
    const accounts = (await provider.request({method: "eth_requestAccounts"})) as string[];
    const address = accounts?.[0];
    if (!address) return {ok: false, reason: "rejected"};

    /* 이미 같은 주소로 묶여 있으면 서명을 또 받지 않는다 */
    const now = await currentSession();
    if (now?.address?.toLowerCase() === address.toLowerCase()) return {ok: true, address};

    const signature = (await provider.request({
      method: "personal_sign",
      params: [toHex(bindMessage(influencerId)), address],
    })) as string;

    const body = await bindSessionAddress(address, signature);
    if (body?.error) return {ok: false, reason: "failed", message: body.error};
    return {ok: true, address};
  } catch (err) {
    /* 4001 = 사용자 거절 */
    const code = (err as {code?: number})?.code;
    if (code === 4001) return {ok: false, reason: "rejected"};
    return {ok: false, reason: "failed", message: (err as Error)?.message ?? ""};
  }
}

/** 지갑이 필요한 이유. `loginReason` 과 같은 규칙이다 */
export function bindReason(t: Dict, r: Exclude<BindResult, {ok: true}>): string {
  if (r.reason === "no_wallet") return t.auth.wallet.bindNoWallet;
  if (r.reason === "rejected") return t.auth.wallet.bindRejected;
  return r.reason === "failed" && r.message ? r.message : t.auth.wallet.bindFailed;
}

/**
 * 계정 연결 — 코드(또는 지갑) 확인을 서버가 한다.
 * 매체는 주소의 호스트에서 서버가 고른다.
 */
export function linkX(url: string): Promise<LinkResponse> {
  return linkAccount(url);
}
