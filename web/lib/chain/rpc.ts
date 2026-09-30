import {http} from "viem";
import {GIWA_SEPOLIA} from "./index";

/**
 * 체인에 닿는 HTTP 전송. **재시도 예산이 GIWA 쿼터에 맞춰져 있다.**
 *
 * GIWA RPC 는 누적 요청 수에 쿼터가 있다. 실측 (2026-09-30):
 *
 *   24초에 162건  → HTTP 429 · `{"code":-32016,"message":"over rate limit"}`
 *   3초쯤 쉬면    → 풀린다
 *
 * viem 은 429 를 재시도하지만 기본값이 150ms 기준 3회(150·300·600ms)라 회복 시간에
 * 못 미친다. 그러면 `eth_call` 이 그냥 실패하는데, 받는 쪽에 `catch { return null }`
 * 이 있으면 **"못 읽었다"가 "없다"로 바뀐다** — 랜딩이 `0건`·`₩0` 이 되던 경로다
 * (2026-09-30. 캠페인 15건 읽기가 전부 null 이었고, 원인은 `readChainCampaign` 이
 * 실패를 null 로 삼킨 것이었다).
 *
 * 그래서 예산을 회복 시간에 맞춘다: 500ms 부터 두 배씩 6회 —
 * 0.5 · 1 · 2 · 4 · 8 · 16초. 3초 회복에 넉넉하다.
 *
 * ⚠️ **체인에 닿는 클라이언트는 전부 이걸 쓴다.** `http(RPC)` 를 직접 부르면 그
 * 경로만 기본 예산으로 돌아가고, 쿼터가 몰릴 때 거기만 조용히 실패한다.
 *
 * 로그 조회는 이것 위에 한 겹 더 있다 — 구간 거절은 쪼개야 풀리고 쿼터는 기다려야
 * 풀리므로 처방이 다르다 (`onchain.ts` 의 `fetchSplitting`·`isRateLimited`).
 */
const RETRY_COUNT = Number((process.env.NEXT_PUBLIC_RPC_RETRY_COUNT ?? "").trim() || "6");
const RETRY_DELAY_MS = Number((process.env.NEXT_PUBLIC_RPC_RETRY_DELAY_MS ?? "").trim() || "500");

export function rpcTransport(url: string = GIWA_SEPOLIA.rpc) {
  return http(url, {retryCount: RETRY_COUNT, retryDelay: RETRY_DELAY_MS});
}
