import type {NextApiRequest, NextApiResponse} from "next";
import {dailyKey} from "@/lib/core/mission";
import {revertCode} from "@/lib/server/attestor";
import {claimHandler, openClaim, workUsed} from "@/lib/server/missionClaim";
import {payMission} from "@/lib/server/missions";
import {memberAdd, memberRemove} from "@/lib/server/store";
import {payStreaks} from "@/lib/server/streak";

/**
 * 매일 체크인 — `POST /api/mission/daily` {campaignId, termId} (MISSION-GAPS.md B1).
 *
 * 근거 열쇠는 `daily:<지갑>:<YYYYMMDD 한국 시간>` — 하루 한 번은 체인이 막는다(`workUsed`). 1인 상한(= 일수)도 체인이 막는다.
 * 하루 최대 인원(`dailyCap`)은 체인이 모르므로 **서버가** 센다: 색인기 DB 에 자리를 먼저 잡고(`memberAdd`), 적립이 실패하면 돌려놓는다.
 * 자리를 못 읽으면 주지 않는다 — 상한이 있는데 세지 못한 채 주면 첫날에 예산이 몰린다(결정 1).
 *
 * 체크인이 적립되면 그 체크인을 기준으로 하는 연속 보너스(`daily_streak`)를 같이 판정한다 (`payStreaks`). 보너스가 실패해도
 * 체크인 응답은 성공이다 — 결과는 `streak` 칸에 따로 싣는다.
 *
 * 마감 뒤에는 받지 않는다. 다른 미션은 유예(마감 + claimGrace) 안에 관측된 일을 받지만, 체크인은 "오늘 왔다" 가 일이라 마감이 끝이다.
 */
export default claimHandler("daily_checkin", async (req: NextApiRequest, res: NextApiResponse) => {
  const ctx = await openClaim(req, res, "daily_checkin");
  if (!ctx) return;
  const now = Date.now();
  if (now / 1000 > ctx.chain.deadline) return res.status(200).json({status: "campaign_closed", code: "campaign_closed"});

  const who = ctx.recipient.toLowerCase();
  const day = dailyKey(now);
  const evidence = `daily:${who}:${day}`;
  if (await workUsed(ctx.chain.id, evidence)) return res.status(200).json({status: "used", code: "daily_done_today", day});

  const cap = Number(ctx.mission.params.dailyCap ?? 0);
  const slot = `${ctx.chain.id}:${ctx.termId}:${day}`;
  let reserved = false;
  if (cap > 0) {
    const taken = await memberAdd("daily", slot, who, cap).catch(() => null);
    if (!taken) return res.status(200).json({status: "unavailable", code: "daily_cap_unreadable"});
    if (taken.status === "full") return res.status(200).json({status: "rejected", code: "daily_full", day});
    reserved = taken.status === "added";
  }

  try {
    const result = await payMission({chain: ctx.chain, termId: ctx.termId, recipient: ctx.recipient, mission: ctx.mission, evidence});
    const streak = await payStreaks(ctx.chain, ctx.termId, ctx.recipient, day);
    return res.status(200).json({status: "paid", day, ...result, streak});
  } catch (err) {
    /* 적립이 안 됐으면 그 자리는 다른 사람 몫이다 — 돌려놓는다 */
    if (reserved) await memberRemove("daily", slot, who).catch(() => {});
    const message = (err as Error).message ?? "payout failed";
    console.error("[api/mission/daily] pay failed:", message);
    return res.status(200).json({status: "failed", code: revertCode(message)});
  }
});
