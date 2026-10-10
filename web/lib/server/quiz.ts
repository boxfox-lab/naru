import {createHmac, randomBytes, timingSafeEqual} from "node:crypto";

/**
 * 퀴즈 답의 해시. 미션 메타(체인에 공개)에는 문항과 이 해시만 실린다.
 *
 * 그냥 keccak 이면 객관식 · 짧은 답은 체인에서 해시를 읽어 다 대입해 볼 수 있다. 그래서 **서버 비밀**로 HMAC 한다.
 * 그리고 소금(`salt`)은 서버가 고른다 — 클라이언트가 소금을 고를 수 있으면 해시를 만들어 주는 API 가 정답 대조기가 된다.
 * 답을 대조하는 길은 청구(`/api/mission/quiz`)뿐이고, 거기는 사람당 시도 횟수가 막혀 있다.
 *
 * ⚠️ 비밀(`QUIZ_SECRET`, 없으면 `SESSION_SECRET`)을 바꾸면 이미 예치한 퀴즈는 영영 맞힐 수 없다.
 */
const SECRET = (process.env.QUIZ_SECRET ?? "").trim() || (process.env.SESSION_SECRET ?? "").trim();

export const quizReady = () => SECRET.length >= 16;

/** 대소문자 · 앞뒤 공백 · 연속 공백 · 유니코드 조합 차이는 같은 답으로 본다 */
export function normalizeAnswer(a: string): string {
  return a.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

function mac(salt: string, answers: string[]): string {
  return "0x" + createHmac("sha256", SECRET).update(`naru.quiz.v1\n${salt}\n${answers.map(normalizeAnswer).join("\n")}`).digest("hex");
}

/** 예치 전에 — 소금은 여기서 고른다. 소금이 해시 안에 있으므로 메타에는 해시만 실린다 */
export function lockAnswers(answers: string[]): {answerHash: string} {
  const salt = randomBytes(16).toString("hex");
  /* 소금을 해시 앞 32자리 대신 따로 싣지 않으려고 `salt:mac` 를 한 칸에 넣는다 */
  return {answerHash: `0x${salt}${mac(salt, answers).slice(2, 34)}`};
}

/** 답 대조. 해시는 `0x` + 소금 32자 + MAC 앞 32자 */
export function matchAnswers(answerHash: string, answers: string[]): boolean {
  if (!/^0x[0-9a-f]{64}$/.test(answerHash)) return false;
  const salt = answerHash.slice(2, 34);
  const want = Buffer.from(answerHash.slice(34), "hex");
  const got = Buffer.from(mac(salt, answers).slice(2, 34), "hex");
  return want.length === got.length && timingSafeEqual(want, got);
}
