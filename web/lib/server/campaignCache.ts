import {listChainCampaigns, readCampaignIds, readCampaignsBatched, readChainCampaign, type CampaignSources, type ChainListed} from "@/lib/chain/onchain";
import {decodeCampaignMeta, type CampaignMeta} from "@/lib/chain/campaignMeta";
import {fetchAttestations, fetchCampaignStates, fetchJoinedCounts, INDEXER_ENABLED} from "./indexer";
import type {Hex} from "viem";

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

/**
 * `next build` 가 돌고 있는가. Next 가 넣어 주는 값이다.
 *
 * 빌드와 요청은 **기다려도 되는 정도가 다르다.** 빌드는 1분 더 걸려도 되지만,
 * 요청을 1분 붙잡으면 워커 하나가 그만큼 막힌다 (`instances: 1` 이다).
 */
const BUILDING = process.env.NEXT_PHASE === "phase-production-build";

/**
 * 한 번도 못 읽었을 때 다시 묻기 전에 기다리는 시간. 쿼터는 **묻기를 멈추면**
 * 풀린다 (실측 3초 · `CLAUDE.md` §알려진 함정).
 *
 * 빌드에서는 네 번까지 늘려 가며 기다린다. 빌드는 70개 페이지를 한꺼번에
 * 생성하면서 `eth_call` 이 160건 가까이 나가는데 한도가 24초에 162건이라,
 * 4초 한 번으로는 안 풀렸다 (2026-10-07 빌드 로그: 재시도도 `over rate limit`).
 * 한 번 성공하면 `lastGood` 에 앉아 두 번째 로케일은 공짜로 지나간다.
 */
const COLD_RETRY_WAITS_MS = BUILDING ? [4_000, 8_000, 16_000, 32_000] : [4_000];

const sleep = (ms: number) => new Promise((f) => setTimeout(f, ms));

/*
 * `globalThis` 에 둔다 — Next 는 공개 페이지와 `pages/api` 를 따로 묶어 모듈이 두 벌 생긴다. 모듈 변수면 API 가
 * 비운 캐시를 페이지 쪽은 TTL 동안 그대로 써서, 저장 직후 페이지가 옛 값을 그렸다 (2026-10-22 QA).
 */
interface CacheState {
  cache: {at: number; data: ChainListed[]} | null;
  /** 마지막으로 **성공한** 읽기. RPC 가 흔들려도 화면이 비지 않게 하는 바닥이다 */
  lastGood: ChainListed[] | null;
  /** 동시에 여러 요청이 오면 한 번만 읽는다. 첫 요청이 끝나면 나머지가 같은 결과를 받는다 */
  inFlight: Promise<ChainListed[]> | null;
  /**
   * 이 시각까지는 캠페인 번호를 RPC 로 센다. 예치 직후(`/api/campaigns?fresh=1`) 방금 만든 캠페인이 색인기
   * 다음 틱(30초) 전에도 목록에 있어야 한다.
   */
  countFromRpcUntil: number;
}
const g = globalThis as {__naruCampaignCache?: CacheState};
const st = (g.__naruCampaignCache ??= {cache: null, lastGood: null, inFlight: null, countFromRpcUntil: 0});
const FRESH_WINDOW_MS = 60_000;

export function dropCampaignCache() {
  st.cache = null;
  st.countFromRpcUntil = Date.now() + FRESH_WINDOW_MS;
}

/**
 * 낡았으면 **먼저 주고 뒤에서 갱신한다**.
 *
 * 체인 한 바퀴가 실측 10초쯤 걸린다 (2026-08-07). 캠페인 8건을 항목까지 읽고,
 * `Joined`·메타 로그를 10만 블록씩 끊어 훑기 때문이다 — 지금 각각 7덩이·4덩이고
 * 블록이 쌓이는 만큼 계속 는다.
 *
 * 그래서 TTL 이 지날 때마다 **그 순간 들어온 사람이 10초를 다 뒤집어썼다.**
 * 우리는 이미 마지막으로 성공한 목록을 들고 있으니 그걸 즉시 주고, 갱신은
 * 뒤에서 돌린다. 다음 사람이 새 값을 받는다.
 *
 * ⚠️ 들고 있는 게 **하나도 없을 때만** 기다린다 (켠 직후·`?fresh=1` 직후).
 * `fresh=1` 은 예치 직후 방금 만든 캠페인을 보러 오는 길이라, 낡은 값을 주면
 * 안 된다 — `dropCampaignCache()` 가 캐시를 비우므로 이 함수는 기다리게 된다.
 */
export async function loadChainCampaigns(): Promise<ChainListed[]> {
  if (st.cache && Date.now() - st.cache.at < TTL) return st.cache.data;

  const refresh = startRefresh();
  if (st.cache) {
    /* 낡은 값을 주고 끝낸다. 갱신이 실패해도 여기서 터지면 안 된다 */
    void refresh.catch(() => {});
    return st.cache.data;
  }
  return refresh;
}

/**
 * 로그를 훑는 두 읽기를 색인 서버로 돌린다.
 *
 * 캠페인 본문(`campaigns`·`terms`·`eligibility`)도 색인기에서 온다 (2026-10-08 · `campaign_state`).
 * 상태라 로그로는 못 만들어서 색인기가 틱마다 Multicall 로 통째로 찍는다. 색인기에 아직 없는 번호
 * (방금 예치)만 RPC 로 읽는다. 캠페인 번호 목록(`nextCampaignId` 둘)은 여전히 RPC 다.
 *
 * ⚠️ **색인 서버가 없으면 빈 객체다** — `listChainCampaigns` 가 전처럼 RPC 로
 * 읽는다. 로컬 개발에서 색인 서버 없이도 떠야 한다.
 */
export function sources(): CampaignSources {
  if (!INDEXER_ENABLED) return {};
  return {
    metas: async () => {
      const rows = await fetchAttestations("campaignMeta");
      const out = new Map<number, {meta: CampaignMeta; attester: Hex}[]>();
      for (const r of rows) {
        /* 철회된 선언은 없는 것으로 본다 — 광고주가 제목을 고치는 방법이 이것뿐이다 */
        if (r.revocationTime !== "0") continue;
        const decoded = decodeCampaignMeta(r.data);
        if (!decoded) continue;
        const list = out.get(decoded.campaignId) ?? [];
        /*
         * 오래된 것부터 들어온다 (색인기가 블록·로그 순서로 준다). 나중 것이 뒤에
         * 오는 순서를 유지해야 부르는 쪽의 `at(-1)` 이 최신을 고른다.
         *
         * ⚠️ 발급자를 **거르지 않고 그대로 넘긴다.** 이 캠페인에 돈을 넣은
         * 주소가 붙인 것만 인정하는 판단은 `listChainCampaigns` 에 있다 —
         * 거기서 `chain.brand` 와 대조한다.
         */
        list.push({meta: decoded.meta, attester: r.attester as Hex});
        out.set(decoded.campaignId, list);
      }
      return out;
    },
    /*
     * 번호 목록도 색인기에서. RPC 로 `nextCampaignId` 를 물으면 배포 직후 첫 읽기가 빌드 · 색인기 재시작과
     * 같이 쿼터를 쳐서 매번 한 번 실패했다 (2026-10-08 로그 8회). 방금 예치한 캠페인은 다음 틱(30초)까지
     * 목록에 늦게 뜬다 — 그 캠페인 자체 화면은 `readChainCampaign` 이 RPC 로 읽으므로 바로 열린다.
     */
    ids: async () => {
      if (Date.now() < st.countFromRpcUntil) return readCampaignIds();
      try {
        return [...(await fetchCampaignStates()).keys()].sort((a, b) => a - b);
      } catch {
        return readCampaignIds();
      }
    },
    chains: async (ids) => {
      let indexed: Map<number, Awaited<ReturnType<typeof readChainCampaign>>>;
      try {
        indexed = await fetchCampaignStates();
      } catch (err) {
        /* 색인기가 없거나 장면 전이다. 전처럼 RPC 로 끊어 읽는다 — 목록을 색인기 하나에 묶지 않는다 */
        console.error(`[campaignCache] 색인기의 캠페인 상태를 못 읽었다. RPC 로 읽는다: ${(err as Error).message}`);
        return readCampaignsBatched(ids);
      }
      /* 색인기 다음 틱 전에 예치된 캠페인만 RPC 로 — 예치 직후 `?fresh=1` 로 보러 오는 길이다 */
      const missing = ids.filter((id) => !indexed.has(id));
      const fromRpc = new Map(await Promise.all(missing.map(async (id) => [id, await readChainCampaign(id)] as const)));
      return ids.map((id) => indexed.get(id) ?? fromRpc.get(id) ?? null);
    },
    joined: async () => {
      try {
        return await fetchJoinedCounts();
      } catch {
        /* 못 읽었다. 0명과 섞이지 않게 아예 모른다고 돌려준다 (RPC 경로와 같다) */
        return null;
      }
    },
  };
}

function startRefresh(): Promise<ChainListed[]> {
  if (st.inFlight) return st.inFlight;

  st.inFlight = listChainCampaigns(sources())
    .then((data) => {
      /*
       * 빈 목록도 실패로 본다. 컨트랙트에 캠페인이 하나도 없는 상태는 실제로
       * 있을 수 있지만, 한 번이라도 읽힌 뒤에 비는 건 우리 쪽 문제다 —
       * 캠페인은 사라지지 않는다(취소돼도 목록에는 남는다).
       */
      if (data.length === 0 && st.lastGood && st.lastGood.length > 0) {
        /* 들고 있던 것을 그대로 다시 문다. 시각을 안 올리면 매 요청이 재조회를 깨운다 */
        st.cache = {at: Date.now(), data: st.lastGood};
        return st.lastGood;
      }
      st.cache = {at: Date.now(), data};
      st.lastGood = data;
      return data;
    })
    .catch(async (err) => {
      /*
       * 읽기가 깨졌다. 마지막 성공본을 TTL 만큼 물고 있는다 — 시각을 안 올리면
       * RPC 가 죽어 있는 동안 요청마다 10초짜리 조회를 새로 깨운다.
       */
      if (st.lastGood) {
        st.cache = {at: Date.now(), data: st.lastGood};
        return st.lastGood;
      }
      /*
       * 바닥이 없다 = **한 번도 못 읽었다** (빌드 중이거나 켠 직후). 여기서 던지면
       * 랜딩이 "지금 모집 중인 광고가 없습니다" 로 생성돼 나간다 — 검색엔진과
       * 링크 미리보기가 보는 것이 그것이다. 2026-10-07 배포에서 실제로 그랬다.
       *
       * 쿼터에 막힌 것은 **기다렸다 다시 물으면 풀린다** (실측 3초 · CLAUDE.md).
       * 캠페인 본문 읽기는 `eth_call` 묶음이라 쿼터가 유일한 현실적 실패 원인이고,
       * 그게 아니라도 한 번 더 묻는 값이 비어 나가는 것보다 싸다. 한 번만 한다 —
       * 여기서 더 돌면 못 읽는 동안 요청마다 몇 배씩 때린다.
       */
      let last = err;
      for (const wait of COLD_RETRY_WAITS_MS) {
        console.error(
          `[campaignCache] 첫 읽기 실패. ${wait / 1000}초 쉬고 다시 묻는다: ${(last as Error)?.message?.split("\n")[0] ?? last}`,
        );
        await sleep(wait);
        try {
          const data = await listChainCampaigns(sources());
          st.cache = {at: Date.now(), data};
          st.lastGood = data;
          return data;
        } catch (again) {
          last = again;
        }
      }
      throw last;
    })
    .finally(() => {
      st.inFlight = null;
    });

  return st.inFlight;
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
