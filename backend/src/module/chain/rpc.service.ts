import {Injectable, Logger} from "@nestjs/common";
import {createPublicClient, defineChain, fallback, http, type PublicClient, type Transport} from "viem";
import {
  GIWA_CHAIN_ID,
  GIWA_EXPLORER,
  GIWA_RPC,
  GIWA_RPC_URLS,
  LOG_CONCURRENCY,
  LOG_MAX_SPAN,
} from "@config/env";

/**
 * 체인에 닿는 전송과, 로그를 구간으로 쪼개 읽는 일.
 *
 * **web 에서 그대로 옮겨 왔다** (`lib/chain/onchain.ts` · `lib/chain/rpc.ts`).
 * 두 가지 병을 구분해서 다루는 것이 요점이고, 처방이 반대라서 섞으면 둘 다 악화된다:
 *
 *   구간 거절 — 특정 구간을 RPC 가 거절한다. **쪼개야** 풀린다
 *   쿼터     — 누적 요청 수가 많다. **기다려야** 풀린다 (쪼개면 요청이 늘어 악화)
 *
 * 색인기가 들어오면 이 비용은 첫 기동에 한 번만 낸다. 그 뒤로는 30초에 30블록,
 * 요청 1건이다.
 */

const giwa = defineChain({
  id: GIWA_CHAIN_ID,
  name: "GIWA Sepolia",
  nativeCurrency: {name: "Ether", symbol: "ETH", decimals: 18},
  rpcUrls: {default: {http: [GIWA_RPC]}},
  blockExplorers: {default: {name: "Blockscout", url: GIWA_EXPLORER}},
});

/**
 * viem 기본 재시도(150ms 기준 3회)는 GIWA 회복 시간(약 3초)에 못 미친다.
 * 0.5 · 1 · 2 · 4 · 8 · 16초로 넉넉히 잡는다.
 */
const RPC_RETRY_COUNT = 6;
const RPC_RETRY_DELAY_MS = 500;

/**
 * 유료 RPC 가 있으면 그것부터 묻고 실패하면 공개 노드로 넘어간다 (web `giwaTransport` 와 같다).
 * 유료 쪽 재시도는 짧게 둔다 — 공개 노드 예산(최대 31초)을 주면 유료 노드가 죽었을 때 넘어가기 전에 30초를 기다린다.
 *
 * ⚠️ `GIWA_RPC` 가 로컬 포크면 유료 RPC 를 무시한다. 체인 id 가 같아서 유료 노드가 먼저 대답하면 실체인을 색인한다.
 */
const PAID_RETRY_COUNT = 1;
const PAID_RETRY_DELAY_MS = 300;

const isLocalRpc = (url: string): boolean => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/.test(url);

function giwaTransport(): Transport {
  const pub = http(GIWA_RPC, {retryCount: RPC_RETRY_COUNT, retryDelay: RPC_RETRY_DELAY_MS});
  const paid = isLocalRpc(GIWA_RPC) ? [] : GIWA_RPC_URLS;
  if (paid.length === 0) return pub;
  return fallback([...paid.map((url) => http(url, {retryCount: PAID_RETRY_COUNT, retryDelay: PAID_RETRY_DELAY_MS})), pub], {
    retryCount: 0,
  });
}

const RATE_LIMIT_RETRIES = 5;
/** 첫 대기. 실패할 때마다 두 배 (1 → 2 → 4 → 8 → 16초) */
const RATE_LIMIT_BACKOFF_MS = 1_000;

/**
 * 한 덩이가 거절당하면 절반으로 갈라 다시 묻는다. 여섯 번 갈리면 1만에서
 * 156블록이라, 거기서도 실패하면 범위 문제가 아니다 — 던진다.
 */
const MAX_SPLIT_DEPTH = 6;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

@Injectable()
export class RpcService {
  private readonly logger = new Logger(RpcService.name);

  /** 쿼터를 건드린 시각 + 대기. 이 시각까지는 새 배치를 시작하지 않는다 */
  private cooldownUntil = 0;

  readonly client: PublicClient = createPublicClient({
    chain: giwa,
    transport: giwaTransport(),
  });

  constructor() {
    /* URL 은 찍지 않는다 — 키가 들어 있다 */
    const paid = isLocalRpc(GIWA_RPC) ? 0 : GIWA_RPC_URLS.length;
    this.logger.log(paid ? `유료 RPC ${paid}개 → 공개 노드 순서로 묻는다` : "공개 노드만 쓴다 (GIWA_RPC_URLS 비어 있음)");
  }

  head(): Promise<bigint> {
    return this.client.getBlockNumber();
  }

  /**
   * `[fromBlock, toBlock]` 을 RPC 한도만큼 쪼개 전부 읽는다. 오래된 것부터 온다.
   *
   * **한 덩이라도 끝내 실패하면 던진다** — 못 읽은 것을 "없다" 로 바꾸지 않는다.
   * 그 구분이 무너지면 "아직 지급이 없다" 와 "RPC 가 흔들렸다" 가 같은 값이 되고,
   * 커서가 그 구간을 읽은 것으로 전진해 버린다. 영구히 비는 구간이 생긴다.
   */
  async getLogsChunked<T>(
    fromBlock: bigint,
    toBlock: bigint,
    fetch: (from: bigint, to: bigint) => Promise<T[]>,
  ): Promise<T[]> {
    const ranges: Array<[bigint, bigint]> = [];
    for (let from = fromBlock; from <= toBlock; from += LOG_MAX_SPAN) {
      const to = from + LOG_MAX_SPAN - 1n > toBlock ? toBlock : from + LOG_MAX_SPAN - 1n;
      ranges.push([from, to]);
    }
    if (ranges.length > 1) {
      this.logger.log(`로그 ${ranges.length}덩이 (${fromBlock}~${toBlock})`);
    }

    const out: T[] = [];
    for (let i = 0; i < ranges.length; i += LOG_CONCURRENCY) {
      const batch = ranges.slice(i, i + LOG_CONCURRENCY);
      /* 앞 배치가 쿼터를 건드렸으면 다음 배치를 늦춘다 */
      await this.waitOutCooldown();
      const done = await Promise.all(batch.map(([f, t]) => this.fetchSplitting(f, t, fetch, 0)));
      for (const chunk of done) out.push(...chunk);
    }
    return out;
  }

  private coolDown(ms: number): void {
    const until = Date.now() + ms;
    if (until > this.cooldownUntil) this.cooldownUntil = until;
  }

  private async waitOutCooldown(): Promise<void> {
    const left = this.cooldownUntil - Date.now();
    if (left > 0) await sleep(left);
  }

  private async fetchSplitting<T>(
    from: bigint,
    to: bigint,
    fetch: (from: bigint, to: bigint) => Promise<T[]>,
    depth: number,
  ): Promise<T[]> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fetch(from, to);
      } catch (err) {
        /*
         * 쿼터는 쪼개서 풀리지 않는다. 같은 구간을 기다렸다 다시 묻고, 남은
         * 배치도 같이 늦춘다 — 한 덩이만 쉬면 나머지가 곧바로 또 막는다.
         */
        if (isRateLimited(err)) {
          if (attempt >= RATE_LIMIT_RETRIES) throw err;
          const wait = RATE_LIMIT_BACKOFF_MS * 2 ** attempt;
          this.coolDown(wait);
          await sleep(wait);
          continue;
        }
        if (from >= to || depth >= MAX_SPLIT_DEPTH) throw err;
        const mid = from + (to - from) / 2n;
        const head = await this.fetchSplitting(from, mid, fetch, depth + 1);
        const tail = await this.fetchSplitting(mid + 1n, to, fetch, depth + 1);
        return [...head, ...tail];
      }
    }
  }
}

/**
 * 쿼터에 막힌 것인가.
 *
 * viem 이 감싸는 층이 여러 겹이라 코드·상태·문구를 다 본다. 놓치면 쪼개기로
 * 넘어가 부하를 키운다. GIWA 는 HTTP 429 + `-32016` 으로 준다 (2026-09-30 실측).
 */
export function isRateLimited(err: unknown): boolean {
  const e = err as {
    code?: number;
    status?: number;
    details?: string;
    shortMessage?: string;
    message?: string;
  };
  if (e?.code === -32016 || e?.code === -32005 || e?.status === 429) return true;
  const text = `${e?.details ?? ""} ${e?.shortMessage ?? ""} ${e?.message ?? ""}`.toLowerCase();
  return (
    text.includes("rate limit") ||
    text.includes("too many request") ||
    text.includes("limit exceeded") ||
    text.includes("429")
  );
}
