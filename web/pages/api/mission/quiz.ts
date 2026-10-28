import type {NextApiRequest, NextApiResponse} from "next";
import {QUIZ_LIMITS} from "@/lib/core/mission";
import {claimHandler, openClaim, payClaim} from "@/lib/server/missionClaim";
import {matchAnswers, quizReady} from "@/lib/server/quiz";
import {memberAdd, memberCount} from "@/lib/server/store";

/**
 * 퀴즈 청구 — `POST /api/mission/quiz` {campaignId, termId, answers: string[]}.
 *
 * 답 대조는 여기서만 한다. 그래서 시도 횟수를 막는다 — 사람 · 항목마다 한 시간에 `MAX_TRIES` 번.
 * 오답 시각은 색인기 DB 에 둔다(`quiz`) — 전에는 프로세스 메모리라 재배포하면 횟수가 풀렸다 (MISSION-GAPS.md D2).
 * 객관식을 다 대입해 보는 속도를 사람 손 수준으로 묶는 게 목적이다. 저장소를 못 읽으면 막는다 — 세지 못한 채 열어 두면 대입이 된다.
 */
const MAX_TRIES = 3;
const WINDOW_MS = 60 * 60 * 1000;

export default claimHandler("quiz", async (req: NextApiRequest, res: NextApiResponse) => {
  if (!quizReady()) return res.status(200).json({status: "disabled", code: "quiz_disabled"});
  const ctx = await openClaim(req, res, "quiz");
  if (!ctx) return;
  const answers = ctx.body.answers;
  const questions = ctx.mission.params.questions as string[];
  if (!Array.isArray(answers) || answers.length !== questions.length || !answers.every((a) => typeof a === "string" && a.length <= QUIZ_LIMITS.length)) {
    return res.status(200).json({status: "invalid", code: "quiz_bad_answers"});
  }
  const key = `${ctx.recipient.toLowerCase()}:${ctx.chain.id}:${ctx.termId}`;
  const now = Date.now();
  const recent = await memberCount("quiz", key, now - WINDOW_MS).catch(() => null);
  if (!recent) return res.status(200).json({status: "unavailable", code: "quiz_unreadable"});
  if (recent.count >= MAX_TRIES) return res.status(200).json({status: "rejected", code: "quiz_too_many", retryAt: Math.ceil(((recent.oldest ?? now) + WINDOW_MS) / 1000)});
  if (!matchAnswers(String(ctx.mission.params.answerHash), answers as string[])) {
    await memberAdd("quiz", key, `${now}-${Math.random().toString(36).slice(2, 8)}`).catch((err: Error) => console.error("[api/mission/quiz] could not record a miss:", err.message));
    return res.status(200).json({status: "rejected", code: "quiz_wrong", left: MAX_TRIES - recent.count - 1});
  }
  return payClaim(res, ctx, `quiz:${ctx.recipient.toLowerCase()}`, "quiz");
});
