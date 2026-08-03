import {useCallback, useEffect, useState} from "react";
import {GIWA_SEPOLIA, getInjectedProvider, switchToGiwa} from "@/lib/chain";

export interface WalletState {
  account: string | null;
  chainId: number | null;
  onGiwa: boolean;
  available: boolean;
  connecting: boolean;
  error: string | null;
  connect: () => Promise<void>;
}

export function useWallet(): WalletState {
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [available, setAvailable] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const provider = getInjectedProvider();
    setAvailable(!!provider);
    if (!provider) return;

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
  }, []);

  const connect = useCallback(async () => {
    const provider = getInjectedProvider();
    if (!provider) {
      setError("브라우저 지갑을 찾을 수 없습니다");
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const accounts = (await provider.request({method: "eth_requestAccounts"})) as string[];
      setAccount(accounts?.[0] ?? null);
      await switchToGiwa(provider);
      const id = (await provider.request({method: "eth_chainId"})) as string;
      setChainId(parseInt(id, 16));
    } catch (err) {
      const message = (err as {message?: string})?.message ?? "연결에 실패했습니다";
      setError(message.slice(0, 120));
    } finally {
      setConnecting(false);
    }
  }, []);

  return {
    account,
    chainId,
    onGiwa: chainId === GIWA_SEPOLIA.id,
    available,
    connecting,
    error,
    connect,
  };
}
