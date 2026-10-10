import type {NextApiRequest, NextApiResponse} from "next";
import {checkFarcaster} from "@/lib/server/farcasterMission";
import {claimHandler, openClaim, payClaim} from "@/lib/server/missionClaim";

/**
 * Farcaster 미션 청구 — `POST /api/mission/farcaster` {campaignId, termId}.
 * 근거 열쇠는 `fc:<행동>:<fid>` — Farcaster 계정 하나로 한 번만 받는다 (지갑을 바꿔도).
 */
export default claimHandler("farcaster", async (req: NextApiRequest, res: NextApiResponse) => {
  const ctx = await openClaim(req, res, "farcaster");
  if (!ctx) return;
  const verdict = await checkFarcaster(ctx.mission, ctx.recipient);
  if (!verdict.ok) return res.status(200).json({status: verdict.code === "fc_unreadable" ? "unavailable" : "rejected", code: verdict.code});
  return payClaim(res, ctx, `fc:${String(ctx.mission.params.action)}:${verdict.fid}`, "farcaster");
});
