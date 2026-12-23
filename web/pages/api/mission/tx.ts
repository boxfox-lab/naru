import type {NextApiRequest, NextApiResponse} from "next";
import {claimHandler, openClaim, payClaim, workUsed} from "@/lib/server/missionClaim";
import {checkTxMission, isTxHash, txEvidence} from "@/lib/server/txMission";

/**
 * 온체인 tx 미션 청구 — `POST /api/mission/tx` {campaignId, termId, hash}.
 *
 * 받는 사람은 세션 지갑뿐이다. tx 를 보낸 주소도 그 지갑이어야 한다 (`txMission.ts`) — 받는 쪽 미션(`actorTopic`)은
 * 보낸 주소 대신 이벤트 인자가 그 지갑이어야 한다.
 * 같은 tx 로 두 번은 체인이 막는다 — 근거 열쇠가 `tx:<체인>:<해시>` 다 (GIWA 는 `tx:<해시>`). 받는 쪽 미션은 한 tx 에
 * 여러 명이 받을 수 있어 뒤에 `:<받은 지갑>` 을 붙인다 (`txEvidence`).
 * `distinctTopic` 미션은 tx 가 아니라 이벤트 값 하나가 일이다 — 열쇠가 이벤트 로그에서 나오므로 판정을 먼저 하고, 판정이
 * 돌려준 열쇠(`ev:…`)로 중복을 본다 (`eventEvidence`). tx 해시 열쇠는 보지 않는다.
 */
export default claimHandler("onchain_tx", async (req: NextApiRequest, res: NextApiResponse) => {
  const ctx = await openClaim(req, res, "onchain_tx");
  if (!ctx) return;
  const hash = ctx.body.hash;
  if (!isTxHash(hash)) return res.status(200).json({status: "invalid", code: "tx_bad_hash"});
  /* 값 단위 미션은 열쇠가 판정에서 나온다. 나머지는 처음 모양 그대로 판정 전에 중복부터 본다 (싼 검사 먼저) */
  const byValue = ctx.mission.params.distinctTopic !== undefined;
  const txKey = txEvidence(ctx.mission, hash, ctx.recipient);
  if (!byValue && (await workUsed(ctx.chain.id, txKey))) return res.status(200).json({status: "used", code: "work_used"});

  const verdict = await checkTxMission({hash, mission: ctx.mission, recipient: ctx.recipient, deadline: ctx.chain.deadline});
  if (!verdict.ok)
    return res.status(200).json({
      status: verdict.code === "tx_unreadable" ? "unavailable" : "rejected",
      code: verdict.code,
      /* 보낸 주소가 다를 때만 실제 발신자를 실어 보낸다 — 화면이 두 주소를 나란히 보여 준다 */
      ...(verdict.code === "tx_not_sender" || verdict.code === "tx_not_actor" ? {sender: verdict.sender} : {}),
    });
  /* 값 단위 미션이 열쇠 없이 통과하는 일은 없어야 한다 — 있으면 tx 해시 열쇠로 새어 한 값을 tx 마다 받게 되므로 지급하지 않는다 */
  if (byValue && !verdict.evidence) return res.status(200).json({status: "unavailable", code: "tx_unreadable"});
  /* 값 단위 미션의 중복은 `payClaim` 이 같은 열쇠로 한 번 더 본다 */
  return payClaim(res, ctx, verdict.evidence ?? txKey, "tx");
});
