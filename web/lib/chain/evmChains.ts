import {GIWA_SEPOLIA} from "./index";

/**
 * 미션이 **판정을 위해 읽는** 체인 — tx 미션 · 보유 미션 (USECASES.md R-C7).
 *
 * 돈(에스크로 · 적립 · 받기)은 계속 GIWA 다. 여기 체인들은 "그 체인에서 이 사람이 무엇을 했나" 를 읽기만 한다.
 * RPC 는 키 없는 공개 노드다. 판정 한 건에 요청 2~3번이라 쿼터 걱정이 적다.
 * ⚠️ publicnode 는 Base · Arbitrum · OP · BNB 에서 영수증 조회를 "아카이브" 로 막는다(토큰 필요 · 2026-10-10 실측) —
 * 그 넷은 체인 공식 RPC 를 쓴다. 바꿀 때는 `eth_getTransactionReceipt` 가 되는지 먼저 본다.
 *
 * ⚠️ 번호는 미션 해시에 들어간다 — 목록에서 빼면 그 체인을 고른 미션이 영영 판정되지 않는다. 더하기만 한다.
 */
export interface EvmChain {
  id: number;
  name: string;
  rpc: string;
  explorer: string;
}

export const EVM_CHAINS: readonly EvmChain[] = [
  {id: GIWA_SEPOLIA.id, name: "GIWA Sepolia", rpc: GIWA_SEPOLIA.rpc, explorer: GIWA_SEPOLIA.explorer},
  {id: 1, name: "Ethereum", rpc: "https://ethereum-rpc.publicnode.com", explorer: "https://etherscan.io"},
  {id: 8453, name: "Base", rpc: "https://mainnet.base.org", explorer: "https://basescan.org"},
  {id: 42161, name: "Arbitrum One", rpc: "https://arb1.arbitrum.io/rpc", explorer: "https://arbiscan.io"},
  {id: 10, name: "OP Mainnet", rpc: "https://mainnet.optimism.io", explorer: "https://optimistic.etherscan.io"},
  {id: 56, name: "BNB Chain", rpc: "https://bsc-dataseed.bnbchain.org", explorer: "https://bscscan.com"},
  {id: 137, name: "Polygon", rpc: "https://polygon-bor-rpc.publicnode.com", explorer: "https://polygonscan.com"},
];

/** 옛 tx 미션(체인 칸 없음)은 GIWA 다 */
export const DEFAULT_MISSION_CHAIN = GIWA_SEPOLIA.id;

export function evmChain(id: unknown): EvmChain | null {
  const n = id === undefined ? DEFAULT_MISSION_CHAIN : id;
  return EVM_CHAINS.find((c) => c.id === n) ?? null;
}

export const chainAddressUrl = (chainId: unknown, address: string) => `${evmChain(chainId)?.explorer ?? GIWA_SEPOLIA.explorer}/address/${address}`;
