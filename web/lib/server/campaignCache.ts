import {listChainCampaigns, type ChainListed} from "@/lib/chain/onchain";

/**
 * 체인 캠페인 목록을 서버에서 한 번만 읽는다.
 *
 * 읽는 곳이 둘이다 — `/api/campaigns`(브라우저가 30초마다 부른다)와 랜딩의
 * `getStaticProps`(HTML 에 실어 보낸다). 각자 읽으면 공용 RPC 를 두 배로 두드린다.
 * 같은 프로세스라 모듈이 하나이므로 여기 캐시를 같이 쓴다.
 *
 * ⚠️ **실패를 빈 목록으로 바꾸지 않는다** (2026-08-07). 예전에는 읽기가 실패하면
 * `[]` 를 돌려줬는데, 그게 랜딩의 정적 HTML 로 굳어서 첫 화면이 통째로
 * "지금 모집 중인 광고가 없습니다" 가 됐다 — 체인에는 그대로 있는데도. 실패는
 * "없다"가 아니다. 마지막으로 성공한 목록이 있으면 그걸 계속 쓴다.
 */

/** 얼마나 오래 들고 있을지. 브라우저 폴링(30초)보다 짧게 둔다 */
const TTL = 20_000;

let cache: {at: number; data: ChainListed[]} | null = null;
/** 마지막으로 **성공한** 읽기. RPC 가 흔들려도 화면이 비지 않게 하는 바닥이다 */
let lastGood: ChainListed[] | null = null;
/** 동시에 여러 요청이 오면 한 번만 읽는다. 첫 요청이 끝나면 나머지가 같은 결과를 받는다 */
let inFlight: Promise<ChainListed[]> | null = null;

export function dropCampaignCache() {
  cache = null;
}

export async function loadChainCampaigns(): Promise<ChainListed[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  if (inFlight) return inFlight;

  inFlight = listChainCampaigns()
    .then((data) => {
      /*
       * 빈 목록도 실패로 본다. 컨트랙트에 캠페인이 하나도 없는 상태는 실제로
       * 있을 수 있지만, 한 번이라도 읽힌 뒤에 비는 건 우리 쪽 문제다 —
       * 캠페인은 사라지지 않는다(취소돼도 목록에는 남는다).
       */
      if (data.length === 0 && lastGood && lastGood.length > 0) return lastGood;
      cache = {at: Date.now(), data};
      lastGood = data;
      return data;
    })
    .catch((err) => {
      if (lastGood) return lastGood;
      throw err;
    })
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
}

/** 화면이 쓰는 모양으로. 체인에서 온 것임을 표시해 로컬 것과 섞이지 않게 한다 */
export function toCampaigns(listed: ChainListed[]) {
  return listed.map((l) => ({
    ...l.campaign,
    metaMissing: l.metaMissing,
    foreignAttestor: l.foreignAttestor,
    fromChain: true as const,
  }));
}
