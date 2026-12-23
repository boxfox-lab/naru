import type {NextApiRequest, NextApiResponse} from "next";
import {claimHandler, openClaim, payClaim, workUsed} from "@/lib/server/missionClaim";
import {runTxClaim} from "@/lib/server/txClaim";
import {checkTxMission, isTxHash} from "@/lib/server/txMission";

/**
 * 온체인 tx 미션 청구 — `POST /api/mission/tx` {campaignId, termId, hash}.
 *
 * 받는 사람은 세션 지갑뿐이다. tx 를 보낸 주소도 그 지갑이어야 한다 (`txMission.ts`) — 받는 쪽 미션(`actorTopic`)은
 * 보낸 주소 대신 이벤트 인자가, 위임 계정 미션(`actorEmitter`)은 이벤트를 남긴 주소가 그 지갑이어야 한다.
 * 같은 tx 로 두 번은 체인이 막는다 — 근거 열쇠가 `tx:<체인>:<해시>` 다 (GIWA 는 `tx:<해시>`). 받는 쪽 미션은 한 tx 에
 * 여러 명이 받을 수 있어 뒤에 `:<받은 지갑>` 을 붙인다 (`txEvidence`).
 * `distinctTopic` 미션은 tx 가 아니라 이벤트 값 하나가 일이다 — 열쇠가 이벤트 로그에서 나오므로 판정을 먼저 하고, 판정이
 * 돌려준 열쇠(`ev:…`)로 중복을 본다 (`eventEvidence`). 순서 · 열쇠 선택은 `runTxClaim`.
 */
export default claimHandler("onchain_tx", async (req: NextApiRequest, res: NextApiResponse) => {
  const ctx = await openClaim(req, res, "onchain_tx");
  if (!ctx) return;
  const hash = ctx.body.hash;
  if (!isTxHash(hash)) return res.status(200).json({status: "invalid", code: "tx_bad_hash"});
  return runTxClaim(res, ctx, hash, {workUsed, checkTxMission, payClaim});
});
