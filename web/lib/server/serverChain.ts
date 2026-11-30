import {defineChain, nonceManager, type Address, type TransactionReceipt} from "viem";
import {GIWA_SEPOLIA} from "@/lib/chain";
import {waitReceipt} from "@/lib/chain/rpc";

/**
 * 서버가 우리 키로 내는 tx(어테스터 지급 · 신원 · 프로젝트 발급)의 수수료 — 셋이 같은 것을 쓴다.
 *
 * **우선순위 팁을 노드 제안 대신 작게 준다.** GIWA 는 기본 수수료가 300 wei 대인데 노드가 제안하는 팁
 * (`eth_maxPriorityFeePerGas`)은 1,000,000 wei 라, 지급 한 건(가스 48만) 비용의 99.97% 가 팁이었다
 * (2026-11-30 실측). 블록은 11% 만 차서 팁 경쟁이 없다. 1만 wei 면 한 건 약 0.000000005 ETH — 약 97배 싸다.
 *
 * ⚠️ 팁은 **호출마다 직접 넘긴다**(`SERVER_TX_FEES`). 체인 설정(`fees`)만 두면, 노드가 `eth_fillTransaction` 을
 * 받아 주는 경우(유료 RPC) viem 이 노드가 채운 팁을 그대로 쓴다. 직접 넘긴 값은 그보다 먼저다.
 *
 * 블록이 차기 시작하면 낮은 팁은 뒤로 밀린다 — `SERVER_GAS_TIP_WEI`(정수 wei)를 올린다. 정수가 아니면 경고하고 기본값을 쓴다.
 */
const DEFAULT_TIP_WEI = 10_000n;
const rawTip = (process.env.SERVER_GAS_TIP_WEI ?? "").trim();
if (rawTip && !/^\d+$/.test(rawTip)) console.error(`[serverChain] SERVER_GAS_TIP_WEI="${rawTip}" 는 정수 wei 가 아니다 — ${DEFAULT_TIP_WEI} 를 쓴다`);
const TIP_WEI = /^\d+$/.test(rawTip) ? BigInt(rawTip) : DEFAULT_TIP_WEI;

export const SERVER_TX_FEES = {maxPriorityFeePerGas: TIP_WEI} as const;

export const SERVER_CHAIN = defineChain({
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [GIWA_SEPOLIA.rpc]}},
  fees: {baseFeeMultiplier: 2, maxPriorityFeePerGas: TIP_WEI},
});

/**
 * 영수증 기다리기 + 안 채굴되면 nonce 를 노드 기준으로 되돌린다.
 *
 * 프로세스 안 nonceManager 는 "지난번 + 1" 을 준다. 낮은 팁 tx 가 mempool 에서 밀려 버려지면 그 nonce 가 영영 비어
 * 뒤의 지급이 전부 queued 로 갇힌다 — 재시작해야 풀린다. 시간 초과가 나면 다음 tx 가 노드의 pending 개수부터 다시 센다.
 */
export async function waitServerReceipt(
  client: Parameters<typeof waitReceipt>[0],
  hash: `0x${string}`,
  from: Address,
): Promise<TransactionReceipt> {
  try {
    return await waitReceipt(client, hash);
  } catch (err) {
    if (/was not mined within/.test((err as Error).message ?? "")) {
      nonceManager.reset({address: from, chainId: GIWA_SEPOLIA.id});
      console.error(`[serverChain] ${hash} 가 채굴되지 않아 nonce 를 다시 센다 — 팁(SERVER_GAS_TIP_WEI ${TIP_WEI})이 낮은지 본다`);
    }
    throw err;
  }
}
