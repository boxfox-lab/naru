import {NO_WALLET, STALE_TERMS, UNJUDGED_TERM, WALLET_REJECTED} from "@/lib/chain/fund";
import {getInjectedProvider, switchToGiwa} from "@/lib/chain";
import type {RuleCopy} from "@/lib/core/catalog";
import type {Campaign} from "@/lib/core/types";
import {useWallet} from "@/hooks/useWallet";
import {useT} from "@/lib/i18n";

/** 관리 화면들(대시보드 · 새 시즌)이 같이 쓰는 것 — 서명 지갑 확인 · 오류 문구 · 예치 뒤 메타 실패 복구 */

/**
 * 서명할 지갑. `connect` 는 **연결된 뒤의 주소를 돌려준다** — 렌더 때 잡아 둔 값은 연결 전 `null` 이라,
 * 그걸로 예치하면 체인에 안 나가고 성공처럼 보였다 (M5 리뷰 H2). 소유 지갑이 아니면 null.
 */
export function useSigner(owner: string) {
  const wallet = useWallet();
  const t = useT();
  return async (): Promise<{account: string} | {error: string}> => {
    const provider = getInjectedProvider();
    if (!provider) return {error: t.auth.wallet.notFound};
    if (!wallet.account) await wallet.connect();
    const accounts = (await provider.request({method: "eth_accounts"}).catch(() => [])) as string[];
    const account = accounts?.[0];
    if (!account) return {error: t.auth.wallet.notFound};
    if (account.toLowerCase() !== owner.toLowerCase()) return {error: t.project.admin.wrongWallet(owner)};
    await switchToGiwa(provider).catch(() => {});
    return {account};
  };
}

export function ruleCopy(t: ReturnType<typeof useT>): RuleCopy {
  return t.project.admin.rule;
}

/** 우리가 만든 오류 문구만 옮긴다. 나머지는 지갑 · 체인 원문이다 */
export function errorText(t: ReturnType<typeof useT>, error: string): string {
  if (error === UNJUDGED_TERM) return t.errors.unjudged_term;
  if (error === STALE_TERMS) return t.project.admin.staleTerms;
  if (error === WALLET_REJECTED) return t.project.admin.signRejected;
  if (error === NO_WALLET) return t.auth.wallet.notFound;
  return error;
}

/** 관리 작업은 체인의 실제 토큰 주소로 한다 — 메타의 `tokenAddress` 는 광고주가 적은 값이다 */
export const onChainToken = (c: Campaign): Campaign => ({...c, tokenAddress: c.chainToken ?? c.tokenAddress});

/** 예치는 됐는데 메타 발급이 실패한 시즌 — 새로고침해도 다시 올릴 수 있게 남겨 둔다 (M5 리뷰 M1) */
const PENDING_KEY = (owner: string) => `naru:pending-season:${owner.toLowerCase()}`;
export type PendingSeason = {campaign: Campaign; onchainId: number};

export function readPending(owner: string): PendingSeason | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY(owner));
    return raw ? (JSON.parse(raw) as PendingSeason) : null;
  } catch {
    return null;
  }
}
export function writePending(owner: string, p: PendingSeason | null) {
  try {
    if (p) localStorage.setItem(PENDING_KEY(owner), JSON.stringify(p));
    else localStorage.removeItem(PENDING_KEY(owner));
  } catch {
    /* 사생활 보호 모드 — 이 탭에서는 상태로 들고 있다 */
  }
}

