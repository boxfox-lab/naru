/**
 * 체인 어댑터 — 온체인 호출은 전부 이 파일을 통한다.
 *
 * UX.md §9 설계 제약: 컨트랙트 배포 여부가 뒤집혀도 화면이 무너지지 않아야 한다.
 * `NEXT_PUBLIC_ESCROW_ADDRESS` 하나로 동작과 라벨이 함께 바뀐다.
 */

/**
 * RPC는 바꿀 수 있어야 한다.
 * 로컬 포크(`anvil --fork-url`)도 chainId가 같은 91342라, 이 값만 바꾸면
 * 배포 전에도 실제 서명 흐름을 그대로 돌려볼 수 있다.
 */
const RPC = (process.env.NEXT_PUBLIC_GIWA_RPC ?? "").trim() || "https://sepolia-rpc.giwa.io";

export const GIWA_SEPOLIA = {
  id: 91342,
  name: "GIWA Sepolia",
  rpc: RPC,
  explorer: "https://sepolia-explorer.giwa.io",
  currency: {name: "Ether", symbol: "ETH", decimals: 18},
} as const;

/** OP Stack predeploy — GIWA에 이미 배포되어 있다 (GIWA-INFRA.md 참조) */
export const EAS_ADDRESS = "0x4200000000000000000000000000000000000021";
export const SCHEMA_REGISTRY_ADDRESS = "0x4200000000000000000000000000000000000020";
/** Dojang — 업비트가 발급하는 EAS 기반 신원 어테스테이션 */
export const DOJANG_SCROLL_ADDRESS = "0xd5077b67dcb56caC8b270C7788FC3E6ee03F17B9";
export const DOJANG_UPBIT_ATTESTER_ID =
  "0xd99b42e778498aa3c9c1f6a012359130252780511687a35982e8e52735453034";

export const ESCROW_ADDRESS = (process.env.NEXT_PUBLIC_ESCROW_ADDRESS ?? "").trim();

/** 예치 트랜잭션을 실제로 보낼 수 있는가 (UX.md §8.2) */
export const CHAIN_ENABLED = /^0x[0-9a-fA-F]{40}$/.test(ESCROW_ADDRESS);

export function txUrl(hash: string) {
  return `${GIWA_SEPOLIA.explorer}/tx/${hash}`;
}

export function addressUrl(address: string) {
  return `${GIWA_SEPOLIA.explorer}/address/${address}`;
}

export function shortHash(value: string, head = 6, tail = 4) {
  if (!value) return "";
  if (value.length <= head + tail + 2) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

/** MetaMask에 GIWA Sepolia를 추가하고 전환한다 */
export async function switchToGiwa(provider: EthereumProvider) {
  const chainIdHex = `0x${GIWA_SEPOLIA.id.toString(16)}`;
  try {
    await provider.request({method: "wallet_switchEthereumChain", params: [{chainId: chainIdHex}]});
  } catch (err) {
    const code = (err as {code?: number})?.code;
    // 4902 = 지갑에 등록되지 않은 체인
    if (code !== 4902) throw err;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: chainIdHex,
          chainName: GIWA_SEPOLIA.name,
          rpcUrls: [GIWA_SEPOLIA.rpc],
          blockExplorerUrls: [GIWA_SEPOLIA.explorer],
          nativeCurrency: GIWA_SEPOLIA.currency,
        },
      ],
    });
  }
}

export interface EthereumProvider {
  request(args: {method: string; params?: unknown[]}): Promise<unknown>;
  on?(event: string, handler: (...args: never[]) => void): void;
  removeListener?(event: string, handler: (...args: never[]) => void): void;
}

export function getInjectedProvider(): EthereumProvider | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as {ethereum?: EthereumProvider}).ethereum ?? null;
}
