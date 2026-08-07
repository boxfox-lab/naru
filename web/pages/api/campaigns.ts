import type {NextApiRequest, NextApiResponse} from "next";
import {CHAIN_ENABLED} from "@/lib/chain";
import {dropCampaignCache, loadChainCampaigns, toCampaigns} from "@/lib/server/campaignCache";

/**
 * 체인에 있는 캠페인 전부.
 *
 * 크리에이터 화면이 로컬 상태 대신 이걸 읽는다. 읽기·캐시는 랜딩의
 * `getStaticProps` 와 함께 쓴다 (`lib/server/campaignCache.ts`).
 *
 * 서버가 내용을 만들지는 않는다 — 전부 체인에서 읽은 값이고, 제목이 없으면
 * 없는 채로 내려간다 (`metaMissing`).
 */

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({error: "GET only"});
  }
  if (!CHAIN_ENABLED) {
    /* 컨트랙트 주소가 없으면 빈 목록이다. 대신 채워 넣을 것은 없다 */
    return res.status(200).json({chain: false, campaigns: []});
  }

  /* 강제 갱신 — 예치 직후 방금 만든 캠페인을 바로 보려면 캐시를 건너뛴다 */
  if (req.query.fresh === "1") dropCampaignCache();

  try {
    const listed = await loadChainCampaigns();
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({chain: true, campaigns: toCampaigns(listed)});
  } catch (err) {
    return res.status(200).json({
      chain: true,
      campaigns: [],
      error: ((err as Error)?.message ?? "could not read the chain").slice(0, 200),
    });
  }
}
