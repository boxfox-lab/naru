import type {ChainCampaign} from "@/lib/chain/campaignMeta";
import {readChainCampaign as readFromRpc} from "@/lib/chain/onchain";
import {V2_FIRST_CAMPAIGN_ID} from "@/lib/chain";
import {fetchCampaignState, fetchCampaignStates, INDEXER_ENABLED} from "./indexer";

/**
 * 캠페인 한 건 — **색인기에서 먼저**, 없으면 RPC (서버 전용).
 *
 * 전에는 참여 · 지급 · 진행 조회가 부를 때마다 RPC 로 8번(캠페인 · 자격 · 항목 6) 읽었다. 동시 접속
 * 수십 명이면 그것만으로 GIWA 쿼터(24초 162건)가 찼다. 색인기는 틱마다 Multicall 로 전부 찍어 둔다.
 *
 * RPC 로 내려가는 경우:
 * - 색인기에 아직 없다 — 방금 예치된 캠페인(다음 틱 전)이거나 장면이 아직 없다
 * - 색인기가 응답하지 않는다 — 참여 · 지급을 색인기 하나에 묶지 않는다
 *
 * 색인기 값은 30초쯤 낡을 수 있다. 예산 · 마감은 컨트랙트가 다시 판정하므로 돈은 새지 않는다 — 낡은
 * 값 때문에 생기는 일은 "예산이 남은 줄 알고 발급했다가 되돌려짐" 이고, 그 경로는 이미 처리된다.
 *
 * ⚠️ 없는 번호는 `null` · 못 읽으면 던진다 — `readChainCampaign` 과 같은 약속이다.
 */
export async function readChainCampaign(id: number): Promise<ChainCampaign | null> {
  if (INDEXER_ENABLED) {
    try {
      const hit = await fetchCampaignState(id);
      if (hit) return hit;
    } catch (err) {
      console.error(`[chainCampaign] 색인기에서 #${id} 를 못 읽었다. RPC 로 읽는다: ${(err as Error).message}`);
    }
  }
  const rpc = await readRpcShared(id);
  if (rpc || !(await justOpened(id))) return rpc;
  /*
   * 방금 예치한 시즌이다 — 색인기는 다음 틱 전이고, RPC 는 그 블록이 아직 없는 뒤처진 노드에 걸리면 "없음" 을 준다
   * (실체인 QA #1000009: 예치 직후 참여가 `no such campaign`). 몇 초 기다려 다시 묻는다.
   */
  for (let i = 0; i < JUST_OPENED_RETRIES; i++) {
    await new Promise((f) => setTimeout(f, 1_500));
    const again = await readRpcShared(id);
    if (again) return again;
  }
  return null;
}

/*
 * RPC 로 읽은 캠페인을 잠깐(10초) 같이 쓴다 — 색인기에 없는 동안(방금 연 시즌 · 첫 30초) 참여 · 청구 · 진행 조회 ·
 * 어테스터가 **각자** 캠페인 한 건에 RPC 8번씩을 냈다. 시즌을 열고 공유한 직후 몰리면 그것만으로 쿼터가 찼다
 * (실체인 QA #1000010 · #1000011: `over rate limit` 으로 청구가 줄줄이 실패). 같은 번호를 동시에 물으면 한 번만 묻는다.
 * 예산 · 마감은 컨트랙트가 다시 판정하므로 10초 낡은 값으로 돈이 새지 않는다. 없는 번호(`null`)는 들고 있지 않는다.
 */
const RPC_SHARE_MS = 10_000;
const rpcShared = new Map<number, {at: number; value: Promise<ChainCampaign | null>}>();

function readRpcShared(id: number): Promise<ChainCampaign | null> {
  const hit = rpcShared.get(id);
  if (hit && Date.now() - hit.at < RPC_SHARE_MS) return hit.value;
  const value = readFromRpc(id).then(
    (c) => {
      if (!c) rpcShared.delete(id);
      return c;
    },
    (err) => {
      rpcShared.delete(id);
      throw err;
    },
  );
  if (rpcShared.size > 200) rpcShared.clear();
  rpcShared.set(id, {at: Date.now(), value});
  return value;
}

const JUST_OPENED_RETRIES = 3;
/** 색인기가 아는 가장 큰 번호 바로 뒤(10건 안)만 "방금 연 것" 으로 본다 — 없는 번호로 서버를 기다리게 하지 않는다 */
const JUST_OPENED_SPAN = 10;

async function justOpened(id: number): Promise<boolean> {
  if (!INDEXER_ENABLED) return false;
  try {
    const known = [...(await fetchCampaignStates()).keys()].filter((k) => (k >= V2_FIRST_CAMPAIGN_ID) === (id >= V2_FIRST_CAMPAIGN_ID));
    const max = known.length ? Math.max(...known) : id >= V2_FIRST_CAMPAIGN_ID ? V2_FIRST_CAMPAIGN_ID - 1 : -1;
    return id > max && id <= max + JUST_OPENED_SPAN;
  } catch {
    return false;
  }
}
