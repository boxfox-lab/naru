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
 * 로그인도 그 주소로 한다 — 1회용 nonce 서명이라 남으로 로그인할 수 없다
 * (`/api/session`). 둘러보기 세션만 주소가 없고, 그건 온체인을 못 만진다.
 */

const COOKIE = "naru_session";
const NONCE_COOKIE = "naru_nonce";
/** 로그인 서명에 쓸 시간. 짧게 둔다 — 오래 살면 재사용 창이 넓어진다 */
const NONCE_TTL_SECONDS = 5 * 60;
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

export function newSession(id: string, email: string, address?: string): Session {
  const now = Math.floor(Date.now() / 1000);
  /* 지갑 로그인이면 주소가 곧 신원이라 처음부터 들어간다 — 따로 묶을 필요가 없다 */
  return {id, email, address, iat: now, exp: now + TTL_SECONDS};
}

/* ─────────────────────────── 로그인 nonce ───────────────────────────
 * nonce 를 HMAC 으로 서명해 쿠키에 넣고 돌아온 걸 검증한다 — 저장소 없이 위조를 막는다.
 *
 * ⚠️ 그런데 **위조를 막는 것만으로는 1회용이 되지 않는다.** 쿠키를 지우는 것은
 * 브라우저가 지켜 주는 약속이라, 서명과 쿠키를 같이 손에 넣은 쪽에는 아무 제약이
 * 아니다 — 실제로 그렇게 재사용이 통과하는 걸 확인했다.
 *
 * 그래서 **쓴 nonce 를 서버가 기억한다.** TTL 이 5분이라 집합이 커지지 않는다.
 * 재시작하면 비지만, 그때도 5분 안에 잡아 둔 서명이어야 통한다 — 창을 그만큼으로
 * 좁히는 것이 이 구조에서 가능한 최선이다. 인스턴스를 늘리면 공유 저장소가 필요하다.
 * ──────────────────────────────────────────────────────────────────── */

const usedNonces = new Map<string, number>();

function pruneUsed(now: number) {
  for (const [nonce, exp] of usedNonces) if (exp < now) usedNonces.delete(nonce);
}

export function issueNonce(res: NextApiResponse): string {
  const nonce = randomBytes(16).toString("hex");
  const exp = Math.floor(Date.now() / 1000) + NONCE_TTL_SECONDS;
  const payload = `${nonce}.${exp}`;
  const parts = [
    `${NONCE_COOKIE}=${payload}.${mac(payload)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${NONCE_TTL_SECONDS}`,
  ];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
  return nonce;
}

/** 쿠키의 nonce 가 유효하고 넘어온 값과 같은가 */
export function checkNonce(req: NextApiRequest, given: string): boolean {
  const raw = req.cookies?.[NONCE_COOKIE];
  if (!raw) return false;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return false;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const want = mac(payload);
  if (sig.length !== want.length) return false;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return false;
  const [nonce, exp] = payload.split(".");
  const now = Math.floor(Date.now() / 1000);
  if (!nonce || Number(exp) < now) return false;
  if (nonce !== given) return false;
  /* 이미 쓴 nonce 는 두 번 통하지 않는다 */
  pruneUsed(now);
  if (usedNonces.has(nonce)) return false;
  usedNonces.set(nonce, Number(exp));
  return true;
}

/** 쿠키도 같이 지운다. 서버 기억이 1차 방어선이고 이건 청소다 */
export function clearNonce(res: NextApiResponse): void {
  const prev = res.getHeader("Set-Cookie");
  const kill = `${NONCE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  res.setHeader("Set-Cookie", prev ? [...(Array.isArray(prev) ? prev : [String(prev)]), kill] : kill);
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

/**
 * 세션이 없으면 401을 내고 null. 있으면 그대로 돌려준다.
 *
 * ⚠️ **코드를 같이 낸다.** 세션은 만료된다 — 브라우저에 남은 화면은 로그인한 것처럼
 * 보이는데 쿠키만 없는 상태가 흔하다. 코드가 없으면 화면이 영어 한 줄(`sign-in
 * required`)을 그대로 띄워서, 크리에이터는 무엇을 해야 하는지 알 수 없다.
 */
export function requireSession(req: NextApiRequest, res: NextApiResponse): Session | null {
  const session = readSession(req);
  if (!session) {
    res.status(401).json({error: "sign-in required", code: "sign_in_required"});
    return null;
  }
  return session;
}
