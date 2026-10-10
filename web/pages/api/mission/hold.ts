import type {NextApiRequest, NextApiResponse} from "next";
import {checkHold} from "@/lib/server/holdMission";
import {claimHandler, openClaim, payClaim} from "@/lib/server/missionClaim";

/**
 * 보유 미션 청구 — `POST /api/mission/hold` {campaignId, termId}. 세션 지갑의 잔고를 그 자리에서 읽는다.
 * 근거 열쇠는 `hold:<주소>` 라 한 사람이 한 번만 받는다.
 */
export default claimHandler("hold", async (req: NextApiRequest, res: NextApiResponse) => {
  const ctx = await openClaim(req, res, "hold");
  if (!ctx) return;
  const verdict = await checkHold(ctx.mission, ctx.recipient);
  if (!verdict.ok) {
    return res.status(200).json({status: verdict.code === "hold_unreadable" ? "unavailable" : "rejected", code: verdict.code, balance: verdict.balance?.toString()});
  }
  return payClaim(res, ctx, `hold:${ctx.recipient.toLowerCase()}`, "hold");
});
