import type {NextApiRequest, NextApiResponse} from "next";
import {QUIZ_LIMITS} from "@/lib/core/mission";
import {claimHandler, openClaim, payClaim} from "@/lib/server/missionClaim";
import {matchAnswers, quizReady} from "@/lib/server/quiz";

/**
 * 퀴즈 청구 — `POST /api/mission/quiz` {campaignId, termId, answers: string[]}.
 *
 * 답 대조는 여기서만 한다. 그래서 시도 횟수를 막는다 — 사람 · 항목마다 한 시간에 `MAX_TRIES` 번.
 * 프로세스 메모리라 재시작하면 풀리지만, 객관식을 다 대입해 보는 속도를 사람 손 수준으로 묶는 게 목적이다.
 */
const MAX_TRIES = 3;
const WINDOW_MS = 60 * 60 * 1000;
const tries = new Map<string, number[]>();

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
  const recent = (tries.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_TRIES) return res.status(200).json({status: "rejected", code: "quiz_too_many", retryAt: Math.ceil((recent[0] + WINDOW_MS) / 1000)});
  if (!matchAnswers(String(ctx.mission.params.answerHash), answers as string[])) {
    tries.set(key, [...recent, now]);
    if (tries.size > 10_000) tries.clear();
    return res.status(200).json({status: "rejected", code: "quiz_wrong", left: MAX_TRIES - recent.length - 1});
  }
  return payClaim(res, ctx, `quiz:${ctx.recipient.toLowerCase()}`, "quiz");
});
