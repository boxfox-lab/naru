import type {PaidEvent} from "@/lib/chain/onchain";
import type {Address} from "viem";

/**
 * 색인 서버(`backend/`) 클라이언트. **서버에서만 부른다.**
 *
 * 왜 있는가: 지급 로그를 에스크로 시작 블록부터 읽으면 580덩이이고, GIWA 쿼터가
 * 24초에 162건이라 한 요청 안에 끝낼 수 없다. 그래서 프로젝트 페이지 순위표가
 * 8초 제한에 걸려 "순위를 못 읽음" 으로 굳었다 (2026-10-06 실배포).
 * 색인 서버는 같은 값을 밀리초에 준다 — 커서를 들고 있어서 전 구간을 다시 훑지
 * 않는다.
 *
 * ⚠️ **127.0.0.1 이다. 브라우저에서 부를 수 없다.** 브라우저가 쓰는 경로는
 * `pages/api/` 를 거쳐야 한다.
 *
 * ⚠️ **없으면 던진다. 빈 배열로 바꾸지 않는다.** 부르는 쪽이 RPC 로 되돌아갈지
 * "못 읽음" 을 띄울지 정한다 — 못 읽은 것이 "지급이 없다" 가 되면 순위표가 조용히
 * 빈다.
 */

const BASE = (process.env.INDEXER_URL ?? "").trim().replace(/\/+$/, "");

/** 색인 서버가 설정되어 있는가. 비어 있으면 부르는 쪽이 RPC 로 간다 */
export const INDEXER_ENABLED = BASE.length > 0;

/** 색인이 어디까지 왔는지. 응답마다 같이 온다 */
export interface IndexedAt {
  cursors: Record<string, string>;
}

const TIMEOUT_MS = Number((process.env.INDEXER_TIMEOUT_MS ?? "").trim() || "3000");

async function get<T>(path: string): Promise<T> {
  if (!INDEXER_ENABLED) throw new Error("INDEXER_URL 이 설정되지 않았다");
  const res = await fetch(`${BASE}${path}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {accept: "application/json"},
  });
  if (!res.ok) throw new Error(`색인 서버 ${path} → ${res.status}`);
  return (await res.json()) as T;
}

interface PayoutRow {
  id: string;
  campaignId: number;
  termId: number;
  influencer: string;
  amountRaw: string;
  blockNumber: string;
}

interface PayoutPage extends IndexedAt {
  rows: PayoutRow[];
  hasMore: boolean;
  nextAfterId: string | null;
}

/**
 * 에스크로의 지급 전부. `readAllPaid` 와 같은 모양을 준다.
 *
 * ⚠️ **`hasMore` 를 끝까지 따라간다.** 한 번에 1000건까지만 오므로 거기서 멈추면
 * 상위권만 맞고 나머지가 사라지는데, 화면에서는 구분이 안 된다. 안전장치로
 * 반복 횟수를 막아 두고, 막혔으면 던진다 — 조용히 잘린 목록을 주지 않는다.
 */
export async function fetchAllPaid(): Promise<PaidEvent[]> {
  const out: PaidEvent[] = [];
  let after: string | null = null;
  for (let page = 0; page < 100; page++) {
    const q = `limit=1000${after ? `&afterId=${after}` : ""}`;
    const data: PayoutPage = await get<PayoutPage>(`/v1/payouts?${q}`);
    for (const r of data.rows) {
      out.push({
        campaignId: r.campaignId,
        termId: r.termId,
        influencer: r.influencer as Address,
        amountRaw: BigInt(r.amountRaw),
        blockNumber: BigInt(r.blockNumber),
      });
    }
    if (!data.hasMore) return out;
    after = data.nextAfterId;
  }
  throw new Error("지급 목록이 100쪽을 넘었다. 페이지 상한을 올려야 한다");
}

/** 색인 진척. 화면이 "읽는 중" 과 "지급 없음" 을 가를 때 쓴다 */
export function fetchStatus(): Promise<IndexedAt> {
  return get<IndexedAt>("/v1/status");
}
