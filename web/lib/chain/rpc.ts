import {http, TransactionReceiptNotFoundError, type TransactionReceipt} from "viem";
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
  return http(url, {retryCount: RETRY_COUNT, retryDelay: RETRY_DELAY_MS, onFetchRequest: countRequest});
}

/*
 * 서버가 GIWA 에 낸 요청을 1분마다 메서드별로 센다 — 쿼터(24초 162건)가 어디서 차는지 로그로 보려고.
 * 시즌을 연 직후 청구가 `over rate limit` 으로 줄줄이 실패했는데(2026-10-11 실체인 QA), 무엇이 요청을 쓰는지
 * 볼 수단이 없었다. 브라우저에서는 세지 않는다.
 */
const counts = new Map<string, number>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

async function countRequest(request: Request) {
  if (typeof window !== "undefined") return;
  try {
    const body = JSON.parse(await request.clone().text()) as {method?: string} | {method?: string}[];
    for (const m of Array.isArray(body) ? body : [body]) counts.set(m.method ?? "?", (counts.get(m.method ?? "?") ?? 0) + 1);
  } catch {
    counts.set("?", (counts.get("?") ?? 0) + 1);
  }
  flushTimer ??= setTimeout(() => {
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    console.log(`[rpc] ${total} req/min ${[...counts].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m}=${n}`).join(" ")}`);
    counts.clear();
    flushTimer = null;
  }, 60_000);
}

/**
 * 영수증이 나올 때까지 **영수증만** 묻는다 — 블록 시간(1초)마다.
 *
 * viem 의 `waitForTransactionReceipt` 는 블록 번호를 지켜보면서 tx · 블록 · 영수증을 여러 번 물어,
 * 증명 tx 하나를 기다리는 데 요청 7번쯤을 썼다 (2026-10-08 포크 실측 · 참여 한 건 25번 중 14번).
 * 쿼터가 요청 수에 걸리므로(24초 162건) 기다리는 데 쓰는 요청이 그대로 동시 처리량을 깎는다.
 * GIWA 는 블록이 1초라 대개 1~2번이면 나온다.
 *
 * ⚠️ 시간 안에 안 나오면 던진다 — tx 가 나갔는지 모르는 채 성공으로 넘기지 않는다.
 */
const RECEIPT_POLL_MS = 1_000;
const RECEIPT_TIMEOUT_MS = 120_000;

export async function waitReceipt(
  client: {getTransactionReceipt: (args: {hash: `0x${string}`}) => Promise<TransactionReceipt>},
  hash: `0x${string}`,
): Promise<TransactionReceipt> {
  const until = Date.now() + RECEIPT_TIMEOUT_MS;
  /* 보낸 직후에 물으면 아직 블록이 안 닫혀 늘 "없음" 이다 — 블록 하나를 먼저 기다린다 */
  await new Promise((r) => setTimeout(r, RECEIPT_POLL_MS));
  for (;;) {
    try {
      return await client.getTransactionReceipt({hash});
    } catch (err) {
      /* 아직 블록에 없다 — viem 이 "찾을 수 없음" 으로 던진다. 그 밖의 실패는 그대로 올린다 */
      if (!(err instanceof TransactionReceiptNotFoundError)) throw err;
    }
    if (Date.now() > until) throw new Error(`transaction ${hash} was not mined within ${RECEIPT_TIMEOUT_MS / 1000}s`);
    await new Promise((r) => setTimeout(r, RECEIPT_POLL_MS));
  }
}
