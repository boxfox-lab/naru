import type {NextApiRequest, NextApiResponse} from "next";
import {QUIZ_LIMITS} from "@/lib/core/mission";
import {lockAnswers, quizReady} from "@/lib/server/quiz";
import {requireSession} from "@/lib/server/session";

/**
 * 퀴즈 답 잠그기 — `POST /api/mission/quiz-lock` {answers} → {answerHash}. 미션을 만드는 사람이 부른다.
 *
 * 소금을 서버가 고르므로 이 API 로는 남의 퀴즈 답을 대조할 수 없다 (`lib/server/quiz.ts`). 답은 저장하지 않는다.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  if (!requireSession(req, res)) return;
  if (!quizReady()) return res.status(200).json({status: "disabled", code: "quiz_disabled"});
  const answers = (req.body ?? {}).answers;
  if (
    !Array.isArray(answers) ||
    answers.length < 1 ||
    answers.length > QUIZ_LIMITS.questions ||
    !answers.every((a) => typeof a === "string" && a.trim() && a.length <= QUIZ_LIMITS.length)
  ) {
    return res.status(200).json({status: "invalid", code: "quiz_bad_answers"});
  }
  return res.status(200).json({status: "ok", ...lockAnswers(answers)});
}
