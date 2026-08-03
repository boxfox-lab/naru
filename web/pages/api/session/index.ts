import type {NextApiRequest, NextApiResponse} from "next";
import {SEED_INFLUENCERS, influencerByEmail} from "@/lib/core/seed";
import {
  SESSION_SECRET_SET,
  clearSession,
  newSession,
  readSession,
  writeSession,
} from "@/lib/server/session";

/**
 * 크리에이터 세션 발급·조회·해제.
 *
 * ⚠️ 아직 이메일 한 줄로 발급한다 (비밀번호·OTP 없음). 화면의 로그인이 그렇게
 * 생겼고, 여기만 고쳐서는 진짜 인증이 되지 않는다. 이 라우트의 목적은 그 다음
 * 단계 — 지급받을 주소와 X 계정을 서버가 확인한 값으로만 채우는 것 — 이다.
 * 상세는 `lib/server/session.ts`.
 */
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const session = readSession(req);
    return res.status(200).json({
      session: session
        ? {id: session.id, email: session.email, xHandle: session.xHandle, address: session.address}
        : null,
      /* 배포에 SESSION_SECRET이 없으면 재시작마다 로그인이 풀린다. 숨기지 않는다 */
      persistent: SESSION_SECRET_SET,
    });
  }

  if (req.method === "DELETE") {
    clearSession(res);
    return res.status(200).json({ok: true});
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({error: "GET·POST·DELETE만 허용됩니다"});
  }

  const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
  if (!email) return res.status(400).json({error: "이메일이 필요합니다"});

  const id = influencerByEmail(email);
  const who = SEED_INFLUENCERS.find((i) => i.id === id);
  const session = newSession(id, who?.email ?? email);
  writeSession(res, session);
  return res.status(200).json({session: {id: session.id, email: session.email}});
}
