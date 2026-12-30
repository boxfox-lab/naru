import type {NextApiRequest, NextApiResponse} from "next";
import {claimHandler, openClaim, payClaim} from "@/lib/server/missionClaim";
import {checkPartnerConnect, connectEvidence} from "@/lib/server/partnerConnect";
import {readSession} from "@/lib/server/session";
import {xAccountOf} from "@/lib/server/xAccount";

/**
 * 파트너 연결 미션 청구 — `POST /api/mission/connect` {campaignId, termId}. 세션 지갑으로만 파트너 서버에 묻는다.
 * X 계정을 먼저 본다 — 못 받을 사람 때문에 파트너 서버를 부르지 않는다.
 */
export default claimHandler("partner_connect", async (req: NextApiRequest, res: NextApiResponse) => {
  const ctx = await openClaim(req, res, "partner_connect");
  if (!ctx) return;
  const x = await xAccountOf(ctx.recipient, {linked: readSession(req)?.xHandle});
  if (!x.ok) return res.status(200).json({status: x.code === "no_account_link" || x.code === "identity_outdated" ? "rejected" : "unavailable", code: x.code});
  const verdict = await checkPartnerConnect(ctx.mission, ctx.recipient);
  if (!verdict.ok) return res.status(200).json({status: verdict.code === "connect_unreadable" ? "unavailable" : "rejected", code: verdict.code});
  return payClaim(res, ctx, connectEvidence(String(ctx.mission.params.partner), x.account), "connect");
});
