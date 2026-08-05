import type {NextApiRequest, NextApiResponse} from "next";
import {CHAIN_ENABLED} from "@/lib/chain";
import {listChainCampaigns, type ChainListed} from "@/lib/onchain";

/**
 * 체인에 있는 캠페인 전부.
 *
 * 크리에이터 화면이 로컬 상태 대신 이걸 읽는다. 브라우저에서 직접 읽어도 되지만
 * `Attested` 로그를 0번 블록부터 훑는 호출이 있어서, 접속자마다 그걸 시키면
 * 공용 RPC가 먼저 지친다. 여기서 한 번 읽고 잠깐 들고 있는다.
 *
 * 서버가 내용을 만들지는 않는다 — 전부 체인에서 읽은 값이고, 제목이 없으면
 * 없는 채로 내려간다 (`metaMissing`).
 */

const TTL = 20_000;

let cache: {at: number; data: ChainListed[]} | null = null;
/** 동시에 여러 요청이 오면 한 번만 읽는다. 첫 요청이 끝나면 나머지가 같은 결과를 받는다 */
let inFlight: Promise<ChainListed[]> | null = null;

async function load(): Promise<ChainListed[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  if (inFlight) return inFlight;
  inFlight = listChainCampaigns()
    .then((data) => {
      cache = {at: Date.now(), data};
      return data;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({error: "GET only"});
  }
  if (!CHAIN_ENABLED) {
    /* 컨트랙트 주소가 없으면 빈 목록이다. 화면은 표본 시드로 계속 간다 */
    return res.status(200).json({chain: false, campaigns: []});
  }

  /* 강제 갱신 — 예치 직후 방금 만든 캠페인을 바로 보려면 캐시를 건너뛴다 */
  if (req.query.fresh === "1") cache = null;

  try {
    const listed = await load();
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      chain: true,
      campaigns: listed.map((l) => ({
        ...l.campaign,
        metaMissing: l.metaMissing,
        foreignAttestor: l.foreignAttestor,
      })),
    });
  } catch (err) {
    return res.status(200).json({
      chain: true,
      campaigns: [],
      error: ((err as Error)?.message ?? "could not read the chain").slice(0, 200),
    });
  }
}
