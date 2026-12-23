import type {NextApiResponse} from "next";
import type {ClaimContext} from "@/lib/server/missionClaim";
import {txEvidence, type TxVerdict} from "@/lib/server/txMission";
import type {Hex} from "viem";

/**
 * `POST /api/mission/tx` 의 입구 검사 뒤 몫 — 중복 검사 · 판정 · 지급의 **순서와 근거 열쇠**를 정한다.
 * 체인을 읽는 함수는 `deps` 로 받는다 — 테스트가 스텁으로 갈아 끼워 순서와 넘어간 열쇠를 본다 (`test/txClaim.mts`).
 *
 * - 옛 미션: 근거 열쇠가 `tx:…`(`txEvidence`) 라 판정(체인 읽기) **전에** 이미 쓴 것인지 본다 — 싼 검사 먼저
 * - 값 단위 미션(`distinctTopic`): 열쇠가 이벤트 로그에서 나오므로 판정이 먼저고, 판정이 돌려준 `evidence` 가 그대로 지급에 넘어간다.
 *   이미 쓴 값을 다시 내도 체인을 먼저 읽는다 (마감 뒤라면 `work_used` 대신 `tx_too_late` 가 나올 수 있다)
 */
export interface TxClaimDeps {
  workUsed: (campaignId: number, evidence: string) => Promise<boolean>;
  checkTxMission: (input: {hash: Hex; mission: ClaimContext["mission"]; recipient: ClaimContext["recipient"]; deadline: number}) => Promise<TxVerdict>;
  payClaim: (res: NextApiResponse, ctx: ClaimContext, evidence: string, tag: string) => Promise<unknown>;
}

export async function runTxClaim(res: NextApiResponse, ctx: ClaimContext, hash: Hex, deps: TxClaimDeps) {
  const byValue = ctx.mission.params.distinctTopic !== undefined;
  const txKey = txEvidence(ctx.mission, hash, ctx.recipient);
  if (!byValue && (await deps.workUsed(ctx.chain.id, txKey))) return res.status(200).json({status: "used", code: "work_used"});

  const verdict = await deps.checkTxMission({hash, mission: ctx.mission, recipient: ctx.recipient, deadline: ctx.chain.deadline});
  if (!verdict.ok)
    return res.status(200).json({
      status: verdict.code === "tx_unreadable" ? "unavailable" : "rejected",
      code: verdict.code,
      /* 보낸 주소가 다를 때만 실제 발신자를 실어 보낸다 — 화면이 두 주소를 나란히 보여 준다 */
      ...(verdict.code === "tx_not_sender" || verdict.code === "tx_not_actor" ? {sender: verdict.sender} : {}),
    });
  /*
   * 지급 열쇠는 한 군데서 정한다. 값 단위 미션이 열쇠 없이 통과하면 지급하지 않는다 — tx 해시 열쇠로 새면 한 값을 tx 마다 받게 된다.
   * 값 단위 미션의 중복은 `payClaim` 이 같은 열쇠로 한 번 더 본다.
   */
  const evidence = byValue ? verdict.evidence : txKey;
  if (!evidence) return res.status(200).json({status: "unavailable", code: "tx_unreadable"});
  return deps.payClaim(res, ctx, evidence, "tx");
}
