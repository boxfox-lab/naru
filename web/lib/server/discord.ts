import {createHmac, randomBytes, timingSafeEqual} from "node:crypto";

/**
 * 디스코드 서버 가입 미션 (Carrot 의 Join Discord).
 *
 * 1. 참여자가 디스코드로 로그인한다 (OAuth `identify` — 이름 · id 만, 서버 목록은 안 받는다)
 * 2. 우리 봇이 그 서버에서 이 사람을 찾는다 (`GET /guilds/{guild}/members/{user}`)
 * 3. 그 디스코드 계정을 지갑에 묶는다 (체인 신원, HMAC 값 — 텔레그램과 같다). 계정 하나로 지갑 여럿이 못 받는다
 *
 * ⚠️ 판정 근거가 **우리 말**이다 — 서버 명단은 공개가 아니다 (텔레그램 미션과 같은 등급, 화면이 밝힌다).
 * 설정(`DISCORD_CLIENT_ID` · `DISCORD_CLIENT_SECRET` · `DISCORD_BOT_TOKEN` · `DISCORD_ID_SECRET`)이 없으면 꺼진다.
 * ⚠️ `DISCORD_ID_SECRET` 은 바꾸지 않는다 — 바꾸면 기존 연결이 전부 다른 값이 된다.
 */
const CLIENT_ID = (process.env.DISCORD_CLIENT_ID ?? "").trim();
const CLIENT_SECRET = (process.env.DISCORD_CLIENT_SECRET ?? "").trim();
const BOT_TOKEN = (process.env.DISCORD_BOT_TOKEN ?? "").trim();
const ID_SECRET = (process.env.DISCORD_ID_SECRET ?? "").trim();
const STATE_SECRET = (process.env.SESSION_SECRET ?? "").trim();
/* QA 에서 가짜 API 를 붙일 수 있게 주소만 바꿀 수 있다 (기본값이 실제 디스코드) */
const API = (process.env.DISCORD_API_BASE ?? "").trim().replace(/\/+$/, "") || "https://discord.com/api/v10";
const WEB = (process.env.DISCORD_WEB_BASE ?? "").trim().replace(/\/+$/, "") || "https://discord.com";

export const DISCORD_USER_PLATFORM = "DiscordUser";

export function discordReady(): boolean {
  return /^\d{15,25}$/.test(CLIENT_ID) && CLIENT_SECRET.length > 10 && BOT_TOKEN.length > 20 && ID_SECRET.length >= 32 && STATE_SECRET.length >= 16;
}

/** 봇을 서버에 넣는 링크 — 권한 0. 멤버 조회만 한다 */
export const discordBotInviteUrl = () => (CLIENT_ID ? `${WEB}/oauth2/authorize?client_id=${CLIENT_ID}&scope=bot&permissions=0` : null);

export function discordIdentityHandle(userId: string, secret = ID_SECRET): string {
  return createHmac("sha256", secret).update(`naru.discord.user.v1:${userId}`).digest("hex");
}

/* ── OAuth state — 지갑 · 캠페인 · 항목 · 돌아갈 곳을 서명해 쿠키에 싣는다 (서버 저장소가 없다) ── */

export interface DiscordState {
  address: string;
  campaignId: number;
  termId: number;
  back: string;
  /** 참여자의 가입 확인(`claim`)인가, 프로젝트의 봇 설치(`install`)인가 — 같은 콜백 주소를 쓴다 (Redirect 는 등록한 것만 된다) */
  kind?: "claim" | "install" | "link";
  nonce: string;
  at: number;
}

const STATE_MAX_AGE_S = 10 * 60;
const mac = (payload: string) => createHmac("sha256", STATE_SECRET).update(`naru.discord.state:${payload}`).digest("base64url");

export function signState(s: Omit<DiscordState, "nonce" | "at">): {cookie: string; nonce: string} {
  const full: DiscordState = {...s, nonce: randomBytes(12).toString("base64url"), at: Math.floor(Date.now() / 1000)};
  const payload = Buffer.from(JSON.stringify(full)).toString("base64url");
  return {cookie: `${payload}.${mac(payload)}`, nonce: full.nonce};
}

/** 쿠키의 state 와 디스코드가 돌려준 `state`(nonce)가 맞는가. 맞으면 내용 */
export function readState(cookie: string | undefined, nonce: unknown): DiscordState | null {
  if (!cookie || typeof nonce !== "string") return null;
  const [payload, sig] = cookie.split(".");
  if (!payload || !sig) return null;
  const want = Buffer.from(mac(payload));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString()) as DiscordState;
    if (s.nonce !== nonce || Date.now() / 1000 - s.at > STATE_MAX_AGE_S) return null;
    return s;
  } catch {
    return null;
  }
}

/** 참여자 로그인 — `prompt=none` 을 붙이지 않는다. 처음 승인하는 사람에게 동의 화면이 안 뜨면 그대로 실패한다 */
export const authorizeUrl = (redirectUri: string, nonce: string) =>
  `${WEB}/oauth2/authorize?${new URLSearchParams({client_id: CLIENT_ID, response_type: "code", scope: "identify", redirect_uri: redirectUri, state: nonce})}`;

/**
 * 봇 설치 — 프로젝트가 자기 서버에 NARU 봇을 넣는다. 디스코드는 **서버 관리 권한이 있는 사람만** 봇을 넣게 하고,
 * 넣은 뒤 콜백에 `guild_id` 를 실어 준다. 그래서 개발자 모드로 id 를 복사할 필요가 없고, 그 서버를 관리하는 사람이
 * 미션을 만든다는 것도 확인된다.
 */
export const installUrl = (redirectUri: string, nonce: string) =>
  `${WEB}/oauth2/authorize?${new URLSearchParams({client_id: CLIENT_ID, scope: "bot", permissions: "0", response_type: "code", redirect_uri: redirectUri, state: nonce})}`;

/** 코드 → 디스코드 사용자 id. 실패하면 null */
export async function exchangeCode(code: string, redirectUri: string): Promise<string | null> {
  try {
    const tok = await fetch(`${API}/oauth2/token`, {
      method: "POST",
      headers: {"content-type": "application/x-www-form-urlencoded"},
      body: new URLSearchParams({client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: redirectUri}),
      signal: AbortSignal.timeout(10_000),
    }).then((r) => r.json() as Promise<{access_token?: string}>);
    if (!tok.access_token) return null;
    const me = await fetch(`${API}/users/@me`, {headers: {authorization: `Bearer ${tok.access_token}`}, signal: AbortSignal.timeout(10_000)}).then(
      (r) => r.json() as Promise<{id?: string}>,
    );
    return typeof me.id === "string" && /^\d{15,25}$/.test(me.id) ? me.id : null;
  } catch {
    return null;
  }
}

/** 봇으로 서버 가입 여부. 404 + 코드 10007(Unknown Member)만 "안 들어감" 이다. 봇이 서버에 없으면(10004) 못 읽음 */
export async function checkGuildMember(guild: string, userId: string): Promise<"member" | "not_member" | "unreadable"> {
  try {
    const res = await fetch(`${API}/guilds/${guild}/members/${userId}`, {headers: {authorization: `Bot ${BOT_TOKEN}`}, signal: AbortSignal.timeout(10_000)});
    if (res.ok) return "member";
    const body = (await res.json().catch(() => ({}))) as {code?: number};
    return res.status === 404 && body.code === 10007 ? "not_member" : "unreadable";
  } catch {
    return "unreadable";
  }
}

/** 봇이 들어가 있는 서버의 이름 — 미션을 만들 때 서버 id 가 맞는지 보여 준다 */
export async function guildName(guild: string): Promise<string | null> {
  try {
    const res = await fetch(`${API}/guilds/${guild}`, {headers: {authorization: `Bot ${BOT_TOKEN}`}, signal: AbortSignal.timeout(10_000)});
    if (!res.ok) return null;
    const b = (await res.json()) as {name?: string};
    return b.name ?? null;
  } catch {
    return null;
  }
}
