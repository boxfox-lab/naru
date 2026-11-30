import {defineChain} from "viem";
import {GIWA_SEPOLIA} from "@/lib/chain";

/**
 * 서버가 우리 키로 내는 tx(어테스터 지급 · 신원 · 프로젝트 발급)의 체인 정의 — 셋이 같은 것을 쓴다.
 *
 * **우선순위 팁을 노드 제안 대신 작게 준다.** GIWA 는 기본 수수료가 300 wei 대인데 노드가 제안하는 팁
 * (`eth_maxPriorityFeePerGas`)은 1,000,000 wei 라, 지급 한 건(가스 48만) 비용의 99.97% 가 팁이었다
 * (2026-11-30 실측: 0.00000048 ETH 중 기본 수수료 몫 0.00000015%). 블록은 11% 만 차서 팁 경쟁이 없다.
 * 1만 wei 면 한 건 약 0.000000005 ETH — 같은 잔고로 약 97배 더 보낸다.
 *
 * 블록이 차기 시작하면 낮은 팁은 뒤로 밀린다. 그때는 `SERVER_GAS_TIP_WEI` 를 올린다(Jenkins 잡 환경).
 * 기본 수수료는 보낼 때 2배까지 받아 준다 — 실제로는 그 블록의 기본 수수료만 낸다.
 */
const TIP_WEI = BigInt((process.env.SERVER_GAS_TIP_WEI ?? "").trim() || "10000");

export const SERVER_CHAIN = defineChain({
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [GIWA_SEPOLIA.rpc]}},
  fees: {baseFeeMultiplier: 2, maxPriorityFeePerGas: TIP_WEI},
});
