import type {NextApiRequest, NextApiResponse} from "next";
import {claimHandler, openClaim, payClaim, workUsed} from "@/lib/server/missionClaim";
import {checkTxMission, isTxHash} from "@/lib/server/txMission";

/**
 * 온체인 tx 미션 청구 — `POST /api/mission/tx` {campaignId, termId, hash}.
 *
 * 받는 사람은 세션 지갑뿐이다. tx 를 보낸 주소도 그 지갑이어야 한다 (`txMission.ts`) — 받는 쪽 미션(`actorTopic`)은
 * 보낸 주소 대신 이벤트 인자가 그 지갑이어야 한다.
 * 같은 tx 로 두 번은 체인이 막는다 — 근거 열쇠가 `tx:<체인>:<해시>` 다 (GIWA 는 `tx:<해시>`). 받는 쪽 미션은 한 tx 에
 * 여러 명이 받을 수 있어 뒤에 `:<받은 지갑>` 을 붙인다.
 */
export default claimHandler("onchain_tx", async (req: NextApiRequest, res: NextApiResponse) => {
  const ctx = await openClaim(req, res, "onchain_tx");
  if (!ctx) return;
  const hash = ctx.body.hash;
  if (!isTxHash(hash)) return res.status(200).json({status: "invalid", code: "tx_bad_hash"});
  const chainId = ctx.mission.params.chain;
  /* 체인마다 해시 공간이 따로다. GIWA(체인 칸 없는 옛 미션 포함)는 처음 모양을 지킨다 */
  const txKey = chainId === undefined || chainId === 91342 ? `tx:${hash.toLowerCase()}` : `tx:${chainId}:${hash.toLowerCase()}`;
  const evidence = ctx.mission.params.actorTopic === undefined ? txKey : `${txKey}:${ctx.recipient.toLowerCase()}`;
  if (await workUsed(ctx.chain.id, evidence)) return res.status(200).json({status: "used", code: "work_used"});

  const verdict = await checkTxMission({hash, mission: ctx.mission, recipient: ctx.recipient, deadline: ctx.chain.deadline});
  if (!verdict.ok)
    return res.status(200).json({
      status: verdict.code === "tx_unreadable" ? "unavailable" : "rejected",
      code: verdict.code,
      /* 보낸 주소가 다를 때만 실제 발신자를 실어 보낸다 — 화면이 두 주소를 나란히 보여 준다 */
      ...(verdict.code === "tx_not_sender" || verdict.code === "tx_not_actor" ? {sender: verdict.sender} : {}),
    });
  return payClaim(res, ctx, evidence, "tx");
});
