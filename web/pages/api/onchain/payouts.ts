import type {NextApiRequest, NextApiResponse} from "next";
import {isAddress, isV2} from "@/lib/chain";
import {fetchEarnedFor, INDEXER_ENABLED} from "@/lib/server/indexer";

/**
 * 이 사람이 이 캠페인에서 받은 내역 — `GET /api/onchain/payouts?c=&who=` (색인기).
 *
 * 내역은 공개 이벤트(`Paid` · `Accrued`)를 모은 것이라 누구나 같은 값을 체인에서 다시 셀 수 있다. 패널의 잔고 ·
 * 항목 · 참여 여부는 계속 브라우저가 체인을 직접 읽는다 — 우리 서버를 믿지 않고 확인할 수 있다는 주장은 거기에 있다.
 * 색인기가 없으면 `indexer: false` 를 주고, 화면이 전처럼 체인 로그를 읽는다.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const id = Number(req.query.c);
  const who = typeof req.query.who === "string" ? req.query.who : "";
  if (!Number.isSafeInteger(id) || id < 0 || !isAddress(who)) return res.status(400).json({error: "c and who are required"});
  if (!INDEXER_ENABLED) return res.status(200).json({indexer: false});
  try {
    const rows = await fetchEarnedFor(id, who.toLowerCase(), isV2(id));
    res.setHeader("Cache-Control", "private, max-age=15");
    return res.status(200).json({indexer: true, rows});
  } catch {
    return res.status(200).json({indexer: false});
  }
}
