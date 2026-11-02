import {createHash, createHmac, timingSafeEqual} from "node:crypto";

/**
 * 텔레그램 사용자 계정 — 로그인 위젯 검증 · 체인 신원 · 그룹 가입 확인 (PROJECT-PAGES.md §5).
 *
 * 기존 `lib/observe/telegram.ts` 는 **채널 글**을 읽는다(채널 소유 증명). 이건 다른 것이다 —
 * 사람 한 명의 텔레그램 계정과, 그 사람이 프로젝트 그룹에 들어가 있는가.
 *
 * - 위젯이 준 값은 봇 토큰으로 서명돼 있다. 서버가 그 서명을 확인해야 위조를 막는다
 *   (https://core.telegram.org/widgets/login#checking-authorization)
 * - 텔레그램 user id 는 **체인에 평문으로 올리지 않는다.** 서버 비밀로 HMAC 을 씌운 값을 신원
 *   어테스테이션의 핸들 자리에 적는다. 계정 하나 = 지갑 하나는 그 값의 중복 거절로 지킨다
 *   (X 와 같은 `handleOwner`). user id 는 세션에도 남기지 않는다 — 필요할 때 위젯을 다시 거친다
 * - ⚠️ `TELEGRAM_ID_SECRET` 은 **바꾸지 않는다.** 바꾸면 기존 연결이 전부 다른 값이 되어,
 *   이미 묶인 계정이 다른 지갑에 또 묶일 수 있다 (`DEPLOY.md`)
 */

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
/** 봇 API 주소. QA 에서 가짜 서버나 텔레그램 테스트 서버(`…/bot<토큰>/test/`)를 붙이려고 바꿀 수 있다 */
export const TELEGRAM_API = (process.env.TELEGRAM_API_BASE ?? "").trim().replace(/\/+$/, "") || "https://api.telegram.org";
const ID_SECRET = (process.env.TELEGRAM_ID_SECRET ?? "").trim();

/**
 * 체인 신원의 플랫폼 표기. 기존 `Telegram`(채널 소유)과 섞이면 채널 하나와 사람 하나가 같은
 * 중복 검사에 걸린다 — 따로 둔다.
 */
export const TELEGRAM_USER_PLATFORM = "TelegramUser";

/**
 * 위젯 로그인이 이 시간 안에 이뤄졌어야 한다. 위젯 값은 지갑과 묶여 있지 않다 — 남이 주우면
 * 자기 지갑으로 청구해 그 텔레그램 계정을 영영 가져간다. 청구는 위젯 콜백 직후에 나가므로
 * 하루씩 열어 둘 이유가 없다 (M4 리뷰 M2).
 */
const AUTH_MAX_AGE_S = 15 * 60;
/** 한 번 쓴 위젯 값. 같은 값으로 두 번 청구하지 못한다 (만료 뒤에는 시각 검사가 막는다) */
const usedHashes = new Map<string, number>();

export function telegramReady(): boolean {
  return /^\d+:[A-Za-z0-9_-]{30,}$/.test(BOT_TOKEN) && ID_SECRET.length >= 32;
}

/** 위젯이 콜백으로 주는 값. `hash` 말고는 전부 서명 대상이다 */
export interface TelegramAuth {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

export type AuthCheck = {ok: true; userId: number} | {ok: false; code: "tg_auth_invalid" | "tg_auth_expired"};

/**
 * 위젯 값이 우리 봇이 서명한 것인가.
 *
 * 비밀 키 = SHA256(봇 토큰), 서명 = HMAC-SHA256(키, "k=v" 를 키 이름순으로 줄바꿈으로 이은 것).
 * 봇 토큰을 인자로 받는 건 테스트 때문이다 — 화면 경로는 환경 변수를 쓴다.
 */
export function verifyTelegramAuth(raw: unknown, botToken = BOT_TOKEN, now = Date.now() / 1000): AuthCheck {
  if (!raw || typeof raw !== "object") return {ok: false, code: "tg_auth_invalid"};
  const data = raw as Record<string, unknown>;
  const hash = data.hash;
  if (typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash)) return {ok: false, code: "tg_auth_invalid"};
  const id = Number(data.id);
  const authDate = Number(data.auth_date);
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(authDate)) return {ok: false, code: "tg_auth_invalid"};

  const check = Object.keys(data)
    .filter((k) => k !== "hash" && data[k] !== undefined && data[k] !== null)
    .sort()
    .map((k) => `${k}=${String(data[k])}`)
    .join("\n");
  const key = createHash("sha256").update(botToken).digest();
  const expected = createHmac("sha256", key).update(check).digest();
  const given = Buffer.from(hash, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return {ok: false, code: "tg_auth_invalid"};
  if (now - authDate > AUTH_MAX_AGE_S || authDate - now > 300) return {ok: false, code: "tg_auth_expired"};
  return {ok: true, userId: id};
}

/**
 * 위젯 값을 한 번만 쓰게 한다. 검증을 통과한 뒤 부른다. 이미 썼으면 false.
 * 프로세스 메모리다 — 재시작하면 잊지만 그때도 15분 만료가 남는다.
 */
export function consumeTelegramAuth(hash: string, now = Date.now() / 1000): boolean {
  for (const [h, at] of usedHashes) if (now - at > AUTH_MAX_AGE_S) usedHashes.delete(h);
  if (usedHashes.has(hash)) return false;
  usedHashes.set(hash, now);
  return true;
}

/** 체인에 적는 텔레그램 계정 값. 같은 사람은 항상 같은 값이다 */
export function telegramIdentityHandle(userId: number, secret = ID_SECRET): string {
  return createHmac("sha256", secret).update(`naru.telegram.user.v1:${userId}`).digest("hex");
}

export type Membership =
  | {status: "member"}
  | {status: "not_member"}
  | {status: "unreadable"}
  /** 일반 그룹이 슈퍼그룹으로 바뀌었다. 텔레그램이 새 chat id 를 알려 준다 */
  | {status: "migrated"; to: string};

/** 그룹에 들어가 있다고 보는 상태. `restricted` 는 `is_member` 가 참일 때만이다 */
const MEMBER = new Set(["creator", "administrator", "member"]);

/**
 * 이 사람이 그 그룹에 있는가 — 봇 API `getChatMember`.
 *
 * 봇이 그 그룹에 들어가 있어야 답한다 (채널이면 관리자여야 한다). 못 물으면 `unreadable` —
 * "안 들어갔다" 와 구분한다. 안 들어갔다고 말하면 이미 들어간 사람에게 다시 들어가라고 한다.
 */
export async function checkMembership(chat: string, userId: number, depth = 0): Promise<Membership> {
  if (!telegramReady()) return {status: "unreadable"};
  const url = `${TELEGRAM_API}/bot${BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(chat)}&user_id=${userId}`;
  try {
    const res = await fetch(url, {signal: AbortSignal.timeout(10_000)});
    const first = classifyMembership(await res.json());
    /*
     * 일반 그룹은 공개로 바꾸거나 커지면 텔레그램이 슈퍼그룹으로 바꾸고 chat id 도 새로 준다.
     * 미션의 chat 은 예치 때 해시로 고정돼 바꿀 수 없다 — 그래서 고정된 옛 id 를 그대로 두고,
     * **텔레그램이 알려 준 새 id** 로 한 번 더 묻는다. 새 id 는 우리가 고른 게 아니라 텔레그램이
     * 옛 그룹의 다음 판이라고 말한 값이라, 다른 그룹으로 바꿔치기할 수 없다.
     */
    if (first.status !== "migrated" || depth > 0) return first.status === "migrated" ? {status: "unreadable"} : first;
    return checkMembership(first.to, userId, depth + 1);
  } catch {
    return {status: "unreadable"};
  }
}

/**
 * 일반 그룹이 슈퍼그룹으로 바뀌었으면 새 chat id. 바뀌지 않았거나 못 물으면 null.
 *
 * 가입 이벤트는 새 id 로 오는데 미션에는 옛 id 가 해시로 고정돼 있다 — 이걸로 이어 주지 않으면
 * 들어가는 순간 적립이 영영 안 맞는다 (2026-11-02 NaruPay 그룹이 봇 관리자 승격 때 바뀌었다).
 * `getChat` 은 옛 id 에도 ok 를 주므로 전환을 알려 주는 `getChatMemberCount` 로 묻는다.
 */
const MIGRATION_TTL_MS = 60 * 60 * 1000;
const migrationCache = new Map<string, {to: string | null; at: number}>();

export function migrationTarget(body: unknown): string | null {
  const to = (body as {parameters?: {migrate_to_chat_id?: number}} | null)?.parameters?.migrate_to_chat_id;
  return Number.isSafeInteger(to) ? String(to) : null;
}

export async function migratedChatId(chat: string): Promise<string | null> {
  /* 일반 그룹 id 만 바뀔 수 있다. 슈퍼그룹(-100…) · @이름은 묻지 않는다 */
  if (!/^-\d+$/.test(chat) || chat.startsWith("-100") || !telegramReady()) return null;
  const hit = migrationCache.get(chat);
  if (hit && (hit.to !== null || Date.now() - hit.at < MIGRATION_TTL_MS)) return hit.to;
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${BOT_TOKEN}/getChatMemberCount?chat_id=${encodeURIComponent(chat)}`, {signal: AbortSignal.timeout(10_000)});
    const body = (await res.json()) as {ok?: boolean};
    const to = migrationTarget(body);
    /* 확실한 답만 기억한다 — 일시 오류를 "안 바뀌었다" 로 굳히지 않는다 */
    if (to !== null || body.ok) migrationCache.set(chat, {to, at: Date.now()});
    return to;
  } catch {
    return null;
  }
}

/**
 * 봇 API 응답 → 가입 여부. 순수 함수로 떼어 둔다 (`test/telegram.mts`).
 *
 * "그 그룹에 없다" 는 **알려진 몇 가지만** 그렇게 본다. 나머지 400 — 봇이 그룹에 없음, 명단을 못 봄,
 * 그룹이 슈퍼그룹으로 바뀜, 권한 부족 — 은 우리 설정 문제다. 그걸 "안 들어갔다" 로 말하면 이미 들어간
 * 사람에게 다시 들어가라고 한다 (M4 리뷰 M3).
 */
export function classifyMembership(body: unknown): Membership {
  const b = (body ?? {}) as {
    ok?: boolean;
    result?: {status?: string; is_member?: boolean};
    error_code?: number;
    description?: string;
    parameters?: {migrate_to_chat_id?: number};
  };
  if (!b.ok) {
    const to = b.parameters?.migrate_to_chat_id;
    if (Number.isSafeInteger(to)) return {status: "migrated", to: String(to)};
    const d = (b.description ?? "").toLowerCase();
    if (b.error_code === 400 && /user not found|participant_id_invalid/.test(d)) return {status: "not_member"};
    return {status: "unreadable"};
  }
  const s = b.result?.status ?? "";
  if (MEMBER.has(s) || (s === "restricted" && b.result?.is_member)) return {status: "member"};
  return {status: "not_member"};
}

export interface AddedGroup {
  chat: string;
  title: string;
  type: string;
  /** 봇이 그 그룹의 관리자인가 — 아니면 가입 이벤트(`chat_member`)가 안 와서 자동 적립이 안 된다 (SCREENS-PROJECT.md §2.4) */
  botAdmin?: boolean;
}

/**
 * 이 사람이 NARU 봇을 넣은 그룹 — 프로젝트가 텔레그램 미션을 만들 때 고르는 목록 (PROJECT-PAGES.md §6.4.1).
 *
 * 봇이 그룹에 추가되면 텔레그램이 `my_chat_member` 업데이트를 보낸다. 거기 **추가한 사람**이 적혀
 * 있다. 위젯으로 확인한 이 사람이 추가한 그룹만, 그리고 그 그룹의 관리자 · 만든 사람일 때만 돌려준다 —
 * 남의 그룹을 자기 미션으로 거는 걸 막는다. 비공개 그룹의 숫자 id 를 프로젝트가 몰라도 된다.
 *
 * ⚠️ DB 를 두지 않아서 텔레그램이 들고 있는 업데이트(최근 24시간)에서만 찾는다. 봇을 넣은 지 하루가
 * 지났으면 봇을 뺐다 다시 넣으면 된다 — 화면이 그렇게 안내한다.
 */
export async function listAddedGroups(userId: number): Promise<AddedGroup[] | null> {
  if (!telegramReady()) return null;
  try {
    /*
     * 봇 소비자가 돌고 있으면 그게 offset 을 진행해 텔레그램의 기록이 비어 있다 — 소비자가 저장해 둔 것을 읽는다
     * (`botEvents.ts`). 소비자가 없으면(로컬) 전처럼 텔레그램에 직접 묻는다
     */
    const {storedBotGroups} = await import("./botEvents");
    const stored = await storedBotGroups(userId);
    if (stored) return adminsOnly(stored, userId);
    /* 오래된 것부터 100건이 온다. `my_chat_member` 만 받게 해 두면 그룹 글이 대기열을 채우지 않는다 */
    const url = `${TELEGRAM_API}/bot${BOT_TOKEN}/getUpdates?limit=100&allowed_updates=${encodeURIComponent('["my_chat_member"]')}`;
    const body = (await (await fetch(url, {signal: AbortSignal.timeout(10_000)})).json()) as {
      ok?: boolean;
      result?: Array<{my_chat_member?: {chat?: {id: number; title?: string; type?: string}; from?: {id: number}; new_chat_member?: {status?: string}}}>;
    };
    if (!body.ok) return null;
    const found = new Map<string, AddedGroup>();
    for (const u of body.result ?? []) {
      const m = u.my_chat_member;
      if (!m?.chat || m.from?.id !== userId) continue;
      /* 채널도 받는다 — 봇이 채널 관리자면 `getChatMember` 로 구독자를 확인할 수 있다. 관리자가 아니면 추가 업데이트 자체가 없다 */
      if (m.chat.type !== "group" && m.chat.type !== "supergroup" && m.chat.type !== "channel") continue;
      const status = m.new_chat_member?.status ?? "";
      const chat = String(m.chat.id);
      /* 봇을 뺐으면 목록에서 지운다 — 나중 업데이트가 이긴다 */
      if (status === "left" || status === "kicked") found.delete(chat);
      else found.set(chat, {chat, title: m.chat.title ?? chat, type: m.chat.type});
    }
    return adminsOnly([...found.values()], userId);
  } catch {
    return null;
  }
}

/** 그 그룹의 관리자 · 만든 사람일 때만 — 남의 그룹을 자기 미션으로 거는 걸 막는다 */
async function adminsOnly(list: AddedGroup[], userId: number): Promise<AddedGroup[] | null> {
  try {
    const out: AddedGroup[] = [];
    for (const g of list) {
      const r = await fetch(
        `${TELEGRAM_API}/bot${BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(g.chat)}&user_id=${userId}`,
        {signal: AbortSignal.timeout(10_000)},
      ).then((x) => x.json() as Promise<{ok?: boolean; result?: {status?: string}}>);
      if (!(r.ok && (r.result?.status === "creator" || r.result?.status === "administrator"))) continue;
      const botId = BOT_TOKEN.split(":")[0];
      const b = await fetch(`${TELEGRAM_API}/bot${BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(g.chat)}&user_id=${botId}`, {signal: AbortSignal.timeout(10_000)})
        .then((x) => x.json() as Promise<{ok?: boolean; result?: {status?: string}}>)
        .catch(() => null);
      out.push({...g, botAdmin: b?.ok === true && b.result?.status === "administrator"});
    }
    return out;
  } catch {
    return null;
  }
}
