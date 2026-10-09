import {useCallback, useEffect, useState} from "react";
import {GIWA_SEPOLIA, getInjectedProvider, switchToGiwa} from "@/lib/chain";
import {
  activeWalletConnect,
  disconnectWalletConnect,
  ensureWalletProvider,
  restoreWalletConnect,
  WALLET_EVENT,
  WALLETCONNECT_ENABLED,
} from "@/lib/chain/walletConnect";

/**
 * 무엇이 잘못됐는가.
 *
 * 완성된 문장이 아니라 코드다 — 이 훅은 한국어 화면과 영어 화면에서 같이 돌고,
 * 어느 쪽에서 쓰이는지 여기서는 알 수 없다. 문장은 `walletErrorText`가 만든다.
 * `raw` 는 지갑이 준 메시지 그대로다. 번역할 수 없으니 그대로 흘린다.
 */
export type WalletError =
  | {code: "notFound"}
  | {code: "connectFailed"}
  /** 사용자가 지갑 창에서 취소했다 — 고장이 아니다 */
  | {code: "rejected"}
  | {code: "raw"; message: string};

export interface WalletState {
  account: string | null;
  chainId: number | null;
  onGiwa: boolean;
  available: boolean;
  /**
   * 지갑이 있는지 **아직 확인 전**인가.
   *
   * `available` 은 서버 렌더에서도 `false` 라, 이걸 안 보면 "지갑을 찾을 수
   * 없어요" 가 먼저 그려졌다가 지갑이 있는 사람 화면에서 사라진다. 깜빡임보다
   * 나쁜 건 그 사이에 그 문구를 읽고 창을 닫는 것이다.
   */
  checking: boolean;
  connecting: boolean;
  error: WalletError | null;
  connect: () => Promise<void>;
  /**
   * 연결을 끊는다.
   *
   * 지갑에 "끊기" 표준이 없다. `wallet_revokePermissions`는 메타마스크에만 있고
   * 그마저 버전을 탄다. 그래서 되는 만큼 지갑 쪽 권한을 회수해 보고, 실패하든
   * 말든 우리 쪽 상태는 반드시 비운다 — 화면에서 끊겼는데 지갑에 흔적이 남는 건
   * 되돌릴 수 있지만, 눌렀는데 아무 일도 안 일어나는 건 고장으로 보인다.
   */
  disconnect: () => Promise<void>;
}

export function useWallet(): WalletState {
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [available, setAvailable] = useState(false);
  const [checking, setChecking] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<WalletError | null>(null);
  /* WalletConnect 가 붙거나 떨어지면 올린다 — 구독할 지갑이 바뀌었다 */
  const [walletVersion, setWalletVersion] = useState(0);

  useEffect(() => {
    const bump = () => setWalletVersion((v) => v + 1);
    window.addEventListener(WALLET_EVENT, bump);
    /* 지난번에 WalletConnect 로 연결했으면 모달 없이 되살린다 */
    void restoreWalletConnect();
    return () => window.removeEventListener(WALLET_EVENT, bump);
  }, []);

  useEffect(() => {
    const provider = getInjectedProvider();
    /* 심어진 지갑이 없어도 WalletConnect 로 연결할 수 있으면 "지갑 없음" 이 아니다 */
    setAvailable(!!provider || WALLETCONNECT_ENABLED);
    setChecking(false);
    if (!provider) {
      setAccount(null);
      setChainId(null);
      return;
    }

    const sync = async () => {
      try {
        const accounts = (await provider.request({method: "eth_accounts"})) as string[];
        setAccount(accounts?.[0] ?? null);
        const id = (await provider.request({method: "eth_chainId"})) as string;
        setChainId(parseInt(id, 16));
      } catch {
        /* 지갑이 잠겨 있으면 무시한다 */
      }
    };
    void sync();

    const onAccounts = (...args: never[]) => setAccount((args[0] as string[])?.[0] ?? null);
    const onChain = (...args: never[]) => setChainId(parseInt(args[0] as string, 16));
    provider.on?.("accountsChanged", onAccounts);
    provider.on?.("chainChanged", onChain);
    return () => {
      provider.removeListener?.("accountsChanged", onAccounts);
      provider.removeListener?.("chainChanged", onChain);
    };
  }, [walletVersion]);

  const connect = useCallback(async () => {
    setConnecting(true);
    setError(null);
    try {
      /* 심어진 지갑이 없으면 WalletConnect 모달이 뜬다 (X · 텔레그램 앱 안 브라우저) */
      const provider = await ensureWalletProvider();
      if (!provider) {
        setError({code: "notFound"});
        return;
      }
      const accounts = (await provider.request({method: "eth_requestAccounts"})) as string[];
      setAccount(accounts?.[0] ?? null);
      await switchToGiwa(provider);
      const id = (await provider.request({method: "eth_chainId"})) as string;
      setChainId(parseInt(id, 16));
    } catch (err) {
      /*
       * 취소는 오류가 아니다.
       *
       * 지갑이 주는 문장(`User rejected the request.`)을 그대로 흘리면 한국어
       * 화면에 영어 경고가 붉게 뜬다 — 사용자가 스스로 닫은 창인데 고장으로
       * 읽힌다. EIP-1193 의 4001 이 그 코드다 (2026-08-07).
       */
      const code = (err as {code?: number})?.code;
      if (code === 4001) {
        setError({code: "rejected"});
      } else {
        const message = (err as {message?: string})?.message;
        setError(message ? {code: "raw", message: message.slice(0, 120)} : {code: "connectFailed"});
      }
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(async () => {
    /* WalletConnect 는 세션을 실제로 끊는다 — 지갑 앱 쪽에서도 연결이 사라진다 */
    if (activeWalletConnect()) {
      await disconnectWalletConnect();
      setAccount(null);
      setChainId(null);
      setError(null);
      return;
    }
    const provider = getInjectedProvider();
    try {
      await provider?.request({
        method: "wallet_revokePermissions",
        params: [{eth_accounts: {}}],
      });
    } catch {
      /* 지원하지 않는 지갑이다. 아래에서 우리 쪽 상태만 비운다 */
    }
    setAccount(null);
    setChainId(null);
    setError(null);
  }, []);

  return {
    account,
    chainId,
    onGiwa: chainId === GIWA_SEPOLIA.id,
    available,
    checking,
    connecting,
    error,
    connect,
    disconnect,
  };
}
