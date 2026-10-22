import {createPublicClient, http, parseAbi, parseUnits, type Address} from "viem";
import {evmChain} from "./evmChains";
import {GIWA_SEPOLIA, registeredTokenSymbol} from "./index";

/**
 * 미션을 만들 때 토큰의 소수 자릿수 · 심볼을 읽는다 — 화면에서 "100 USDT" 를 최소 단위(`spendRaw` · `minRaw`)로 바꾸려고.
 *
 * NFT(ERC-721)는 `decimals` 가 없다. 그때는 0 으로 보고 개수로 받는다.
 */
const ABI = parseAbi(["function decimals() view returns (uint8)", "function symbol() view returns (string)", "function balanceOf(address) view returns (uint256)"]);

export interface TokenInfo {
  decimals: number;
  symbol: string;
}

export async function readTokenInfo(chainId: number, token: string): Promise<TokenInfo | null> {
  const c = evmChain(chainId);
  if (!c || !/^0x[0-9a-fA-F]{40}$/.test(token)) return null;
  const pub = createPublicClient({transport: http(c.rpc, {retryCount: 1})});
  const address = token as Address;
  const symbol = await pub.readContract({address, abi: ABI, functionName: "symbol"}).catch(() => null);
  if (symbol === null) return null;
  const decimals = await pub.readContract({address, abi: ABI, functionName: "decimals"}).catch(() => 0);
  /* GIWA 위 우리 토큰은 제품 이름으로 (`registeredTokenSymbol`) */
  return {decimals: Number(decimals), symbol: (chainId === GIWA_SEPOLIA.id && registeredTokenSymbol(token)) || symbol};
}

/** 사람이 적은 양 → 최소 단위 정수 문자열. 못 바꾸면 빈 문자열 */
export function toRawAmount(amount: string, decimals: number): string {
  try {
    const raw = parseUnits(amount.trim(), decimals);
    return raw > 0n ? raw.toString() : "";
  } catch {
    return "";
  }
}

/** 지갑 잔고(최소 단위). 새 시즌 예치 전에 "예치하고 얼마 남는지" 를 보이려고. 못 읽으면 null */
export async function readTokenBalance(chainId: number, token: string, owner: string): Promise<bigint | null> {
  const c = evmChain(chainId);
  if (!c || !/^0x[0-9a-fA-F]{40}$/.test(token) || !/^0x[0-9a-fA-F]{40}$/.test(owner)) return null;
  const pub = createPublicClient({transport: http(c.rpc, {retryCount: 1})});
  return pub.readContract({address: token as Address, abi: ABI, functionName: "balanceOf", args: [owner.toLowerCase() as Address]}).catch(() => null);
}
