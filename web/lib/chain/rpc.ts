import {fallback, http, TransactionReceiptNotFoundError, type TransactionReceipt, type Transport} from "viem";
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
  return http(url, {retryCount: RETRY_COUNT, retryDelay: RETRY_DELAY_MS, onFetchRequest: countRequest()});
}

/**
 * GIWA 에 닿는 서버 전송 — 유료 RPC 를 먼저 쓰고, 실패하면 공개 노드로 넘어간다 (2026-11-09).
 *
 * 유료 RPC 는 GASOK 파트너 혜택(Quicknode · Alchemy)이다. `GIWA_RPC_URLS` 에 쉼표로 적은 순서대로
 * 묻고, 전부 실패하면 `GIWA_SEPOLIA.rpc`(공개 노드 또는 `NEXT_PUBLIC_GIWA_RPC`)로 간다. 비어 있으면
 * 공개 노드 하나만 써서 전과 똑같다. 공개 노드의 쿼터(24초 162건)가 지급 경로를 막던 것을 풀려는 것이다.
 *
 * 유료 쪽은 재시도를 짧게 둔다 — 공개 노드용 예산(최대 31초)을 그대로 주면 유료 노드가 죽었을 때
 * 넘어가기 전에 30초를 기다린다. 컨트랙트 revert 는 `fallback` 이 다음 노드로 넘기지 않고 바로 던진다.
 *
 * ⚠️ **`GIWA_RPC_URLS` 에 `NEXT_PUBLIC_` 을 붙이지 말 것.** URL 에 키가 들어 있다. 번들에 박히면
 * 브라우저로 나가고, Alchemy 는 카드에 물려 있어 남이 쓴 만큼 청구된다. 브라우저에서는 이 값이 비어
 * 있으므로 공개 노드만 쓴다 — 브라우저의 거래는 어차피 사용자 지갑이 보낸다.
 *
 * ⚠️ **로컬 포크(`NEXT_PUBLIC_GIWA_RPC=http://127.0.0.1:8545`)면 유료 RPC 를 무시한다.** 체인 id 가
 * 같아서 유료 노드가 먼저 대답하면 포크가 아니라 실체인을 읽고 실체인에 tx 를 낸다.
 */
const PAID_RETRY_COUNT = 1;
const PAID_RETRY_DELAY_MS = 300;

export function paidRpcUrls(): string[] {
  if (typeof window !== "undefined") return [];
  if (isLocalRpc(GIWA_SEPOLIA.rpc)) return [];
  return (process.env.GIWA_RPC_URLS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

function isLocalRpc(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
  } catch {
    return false;
  }
}

/**
 * `eth_getLogs` 를 유료 노드에 보내지 않는다 — 기본값 (2026-11-30).
 *
 * 유료 RPC 첫 키는 Alchemy 무료 요금제다. 무료는 `eth_getLogs` 를 **10블록**까지만 받는데 우리는 1만 블록 덩이로 묻는다 —
 * 유료 노드로 보내면 매번 거절당하고 넘어가며 요청만 늘린다. 로그는 디스크 캐시(`logCacheStore.ts`)로 꼬리만 읽으니
 * 공개 노드로 충분하고, 유료 노드는 지급 · 영수증 · 상태 읽기에 쓴다. 로그도 큰 구간을 받는 요금제면 `GIWA_RPC_PAID_LOGS=1`.
 */
const LOGS_ON_PAID = (process.env.GIWA_RPC_PAID_LOGS ?? "").trim() === "1";

export function giwaTransport(): Transport {
  const paid = paidRpcUrls();
  const pub = rpcTransport(GIWA_SEPOLIA.rpc);
  if (paid.length === 0) return pub;
  const both = fallback(
    [
      /* 요청 집계에 URL 대신 순번을 쓴다 — URL 에 키가 들어 있어 로그에 남기면 안 된다 */
      ...paid.map((url, i) =>
        http(url, {retryCount: PAID_RETRY_COUNT, retryDelay: PAID_RETRY_DELAY_MS, onFetchRequest: countRequest(`#${i + 1}`)}),
      ),
      pub,
    ],
    {retryCount: 0},
  );
  if (LOGS_ON_PAID) return both;
  return (config) => {
    const main = both(config);
    const logs = pub(config);
    return {...main, request: ((args, opts) => (args.method === "eth_getLogs" ? logs.request(args, opts) : main.request(args, opts))) as typeof main.request};
  };
}

/*
 * 서버가 GIWA 에 낸 요청을 1분마다 메서드별로 센다 — 쿼터(24초 162건)가 어디서 차는지 로그로 보려고.
 * 시즌을 연 직후 청구가 `over rate limit` 으로 줄줄이 실패했는데(2026-10-11 실체인 QA), 무엇이 요청을 쓰는지
 * 볼 수단이 없었다. 브라우저에서는 세지 않는다.
 */
const counts = new Map<string, number>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** `tag` 는 유료 노드 순번(`#1`)이다. 공개 노드는 빈 값이라 로그 모양이 전과 같다 */
const countRequest = (tag = "") => async (request: Request) => {
  if (typeof window !== "undefined") return;
  const bump = (method: string) => {
    const key = tag ? `${tag}:${method}` : method;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  try {
    const body = JSON.parse(await request.clone().text()) as {method?: string} | {method?: string}[];
    for (const m of Array.isArray(body) ? body : [body]) bump(m.method ?? "?");
  } catch {
    bump("?");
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
