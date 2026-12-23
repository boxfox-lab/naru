import type {NextApiRequest, NextApiResponse} from "next";
import {checkDelegated, delegatedEvidence} from "@/lib/server/delegatedMission";
import {claimHandler, openClaim, payClaim} from "@/lib/server/missionClaim";

/**
 * 위임 계정 미션 청구 — `POST /api/mission/delegated` {campaignId, termId}. 세션 지갑의 계정 코드를 그 자리에서 읽는다.
 * 근거 열쇠는 `delegated:<주소>` 라 한 지갑이 한 번만 받는다.
 */
export default claimHandler("delegated_account", async (req: NextApiRequest, res: NextApiResponse) => {
  const ctx = await openClaim(req, res, "delegated_account");
  if (!ctx) return;
  const verdict = await checkDelegated(ctx.mission, ctx.recipient);
  if (!verdict.ok) return res.status(200).json({status: verdict.code === "account_unreadable" ? "unavailable" : "rejected", code: verdict.code});
  return payClaim(res, ctx, delegatedEvidence(ctx.recipient), "delegated");
});
