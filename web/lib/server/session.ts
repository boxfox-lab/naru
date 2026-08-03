import {createHmac, randomBytes, timingSafeEqual} from "node:crypto";
import type {NextApiRequest, NextApiResponse} from "next";

/**
 * 크리에이터 세션 — 서버 전용.
 *
 * `/api/payout`이 돈을 내보내는데, 받는 주소와 X 계정을 요청 본문에서 받고 있었다.
 * 주소와 캠페인 번호만 알면 누구나 부를 수 있었고, 남의 게시물로 자기 지갑에
 * 지급을 유발할 수도 있었다 (TODO §1.2).
 *
 * 그래서 그 두 값을 본문에서 받지 않고 세션에서 꺼낸다. 세션에 들어가는 값은
 * **서버가 직접 확인한 것만**이다:
 *
 * - `xHandle` — 우리가 준 코드가 그 계정에 실제로 올라온 걸 서버가 읽어서 확인한 값
 * - `address` — 그 주소의 키로 서명한 걸 서버가 복구해서 확인한 값
 *
 * ⚠️ 로그인 자체는 아직 이메일 한 줄이다 (비밀번호도 OTP도 없다). 그래서 이 세션이
 * 막는 것은 "남의 성과를 내 지갑으로 빼돌리는 것"이고, "남으로 로그인하는 것"은
 * 막지 못한다. 진짜 로그인이 생기면 발급 지점(`/api/session`)만 바뀐다.
 */

const COOKIE = "naru_session";
const TTL_SECONDS = 60 * 60 * 24 * 14;

/**
 * 서명 키.
 *
 * 없으면 프로세스마다 임의로 만든다 — 아는 키로 서명하는 것보다 안전하고,
 * 개발 환경에서 설정 없이도 흐름이 돌아간다. 대신 재시작하면 로그인이 풀리고
 * 인스턴스를 늘리면 서로 세션을 못 읽는다. 배포에는 반드시 넣어야 한다.
 */
const SECRET = (() => {
  const fromEnv = (process.env.SESSION_SECRET ?? "").trim();
  if (fromEnv.length >= 16) return fromEnv;
  return randomBytes(32).toString("hex");
})();

export const SESSION_SECRET_SET = (process.env.SESSION_SECRET ?? "").trim().length >= 16;

export interface Session {
  /** 크리에이터 id (`inf_ana`) */
  id: string;
  email: string;
  /** 서버가 코드 게시를 확인한 X 계정. 없으면 게시물 제출을 인정하지 않는다 */
  xHandle?: string;
  /** 서버가 서명으로 확인한 수취 주소. 없으면 지급할 곳이 없다 */
  address?: string;
  iat: number;
  exp: number;
}

function b64url(buf: Buffer): string {
  return buf.toString("base64url");
}

function mac(payload: string): string {
  return b64url(createHmac("sha256", SECRET).update(payload).digest());
}

export function signSession(session: Session): string {
  const payload = b64url(Buffer.from(JSON.stringify(session)));
  return `${payload}.${mac(payload)}`;
}

export function verifySession(token: string): Session | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const given = token.slice(dot + 1);
  const want = mac(payload);
  /* 길이가 다르면 timingSafeEqual이 던진다 */
  if (given.length !== want.length) return null;
  if (!timingSafeEqual(Buffer.from(given), Buffer.from(want))) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
    if (!session?.id || typeof session.exp !== "number") return null;
    if (session.exp * 1000 < Date.now()) return null;
    return session;
  } catch {
    return null;
  }
}

export function newSession(id: string, email: string): Session {
  const now = Math.floor(Date.now() / 1000);
  return {id, email, iat: now, exp: now + TTL_SECONDS};
}

export function readSession(req: NextApiRequest): Session | null {
  const raw = req.cookies?.[COOKIE];
  return raw ? verifySession(raw) : null;
}

export function writeSession(res: NextApiResponse, session: Session): void {
  const parts = [
    `${COOKIE}=${signSession(session)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, session.exp - Math.floor(Date.now() / 1000))}`,
  ];
  /* 배포는 https다. 로컬 http에서 Secure를 붙이면 쿠키가 아예 저장되지 않는다 */
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSession(res: NextApiResponse): void {
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

/** 세션이 없으면 401을 내고 null. 있으면 그대로 돌려준다 */
export function requireSession(req: NextApiRequest, res: NextApiResponse): Session | null {
  const session = readSession(req);
  if (!session) {
    res.status(401).json({error: "로그인이 필요합니다"});
    return null;
  }
  return session;
}
