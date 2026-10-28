import type {NextApiRequest, NextApiResponse} from "next";
import {blockTime, isAddress} from "@/lib/chain";
import {buildEarnings} from "@/lib/core/earnings";
import {loadChainCampaigns, toCampaigns} from "@/lib/server/campaignCache";
import {fetchPersonEarnings, INDEXER_ENABLED} from "@/lib/server/indexer";
import {readSession} from "@/lib/server/session";

/**
 * 로그인한 지갑의 적립 내역 — `GET /api/me/earnings` (MISSION-GAPS.md A11 · 피그마 N4).
 *
 * 색인기의 지급(v1) · 적립(v2) · 받기(v2) 이벤트에서 만든다 (RPC 0번). 시각은 블록 번호에서 낸다(GIWA 는 정확히 1초 블록).
 * 색인기가 없으면 `unavailable` — RPC 로 전 구간을 훑으면 쿼터에 걸린다 (CLAUDE.md §알려진 함정). 빈 목록으로 거짓 답하지 않는다.
 * 금액은 최소 단위 10진 문자열로 낸다 — 18자리 토큰은 2^53 을 넘는다.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({error: "GET only"});
  }
  const who = readSession(req)?.address;
  if (!who || !isAddress(who)) return res.status(401).json({status: "signed_out", code: "no_session"});
  if (!INDEXER_ENABLED) return res.status(200).json({status: "unavailable", code: "earnings_unreadable"});
  try {
    const [{earned, claims}, chains] = await Promise.all([fetchPersonEarnings(who.toLowerCase()), loadChainCampaigns()]);
    const {rows, tokens} = buildEarnings(earned, claims, toCampaigns(chains));
    return res.status(200).json({
      status: "ok",
      rows: rows.map((r) => ({...r, amountRaw: r.amountRaw.toString(), at: blockTime(r.blockNumber)})),
      tokens: tokens.map((t) => ({...t, earnedRaw: t.earnedRaw.toString(), receivedRaw: t.receivedRaw.toString(), waitingRaw: t.waitingRaw.toString()})),
    });
  } catch (err) {
    console.error("[api/me/earnings] read failed:", (err as Error).message);
    return res.status(200).json({status: "unavailable", code: "earnings_unreadable"});
  }
}
