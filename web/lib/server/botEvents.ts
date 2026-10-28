import {kvDelete, kvList, kvPut} from "./store";
import {TELEGRAM_API, type AddedGroup} from "./telegram";

/**
 * 봇 이벤트 소비자 — 그룹 · 서버에 들어가는 순간 적립한다 (TODO.md §3.8 의 3 · 4).
 *
 * - 텔레그램: `getUpdates` 롱폴링. `chat_member`(누가 들어옴) · `my_chat_member`(봇이 그룹에 추가됨)만 받는다.
 *   `chat_member` 는 **봇이 그 그룹의 관리자일 때만** 온다. offset 을 진행하므로 텔레그램이 들고 있던 기록은 사라진다 —
 *   그래서 `my_chat_member` 는 여기 저장하고, 미션 만들기의 그룹 목록(`listAddedGroups`)이 저장본을 읽는다
 * - 디스코드: 게이트웨이 웹소켓. `GUILD_MEMBER_ADD` 는 특권 인텐트(`GUILD_MEMBERS`)라 개발자 콘솔에서 켜야 한다.
 *   안 켰으면 디스코드가 4014 로 끊는다 — 그때는 다시 붙지 않고 로그만 남긴다(버튼 경로는 그대로 돈다)
 *
 * `instrumentation.ts` 가 배포 서버에서 한 번 띄운다. ⚠️ PM2 인스턴스 1 이 전제다 — 둘이 `getUpdates` 를 부르면
 * 텔레그램이 409 로 하나를 막고, 게이트웨이는 두 번 적립을 시도한다(체인의 `workUsed` 가 막지만 가스를 버린다).
 */

/* ───────────────────────── 순수 함수 (test/telegram.mts) ───────────────────────── */

export type TelegramEvent =
  /** `names` — 숫자 id 와, 공개 그룹이면 `@username` */
  | {kind: "join"; userId: number; chat: string; names: string[]}
  | {kind: "bot"; chat: string; title: string; type: string; from: number; status: string};

const IN = new Set(["member", "administrator", "creator"]);

/** 업데이트 한 건 → 우리가 쓰는 사건. 들어온 게 아니면(나감 · 권한 변경) null */
export function parseTelegramUpdate(u: unknown): TelegramEvent | null {
  const x = (u ?? {}) as {
    chat_member?: {chat?: {id: number; username?: string}; new_chat_member?: {status?: string; is_member?: boolean; user?: {id: number; is_bot?: boolean}}; old_chat_member?: {status?: string; is_member?: boolean}};
    my_chat_member?: {chat?: {id: number; title?: string; type?: string}; from?: {id: number}; new_chat_member?: {status?: string}};
  };
  const m = x.chat_member;
  if (m?.chat && m.new_chat_member?.user && !m.new_chat_member.user.is_bot) {
    const now = m.new_chat_member.status ?? "";
    const was = m.old_chat_member?.status ?? "";
    const isIn = IN.has(now) || (now === "restricted" && m.new_chat_member.is_member === true);
    const wasIn = IN.has(was) || (was === "restricted" && m.old_chat_member?.is_member === true);
    if (!isIn || wasIn) return null;
    const chat = String(m.chat.id);
    return {kind: "join", userId: m.new_chat_member.user.id, chat, names: m.chat.username ? [chat, `@${m.chat.username}`] : [chat]};
  }
  const b = x.my_chat_member;
  if (b?.chat && b.from) {
    return {kind: "bot", chat: String(b.chat.id), title: b.chat.title ?? String(b.chat.id), type: b.chat.type ?? "", from: b.from.id, status: b.new_chat_member?.status ?? ""};
  }
  return null;
}

/** 디스코드 게이트웨이 디스패치 → 가입. `GUILD_MEMBER_ADD` 말고는 null */
export function parseDiscordDispatch(t: unknown, d: unknown): {userId: string; guild: string} | null {
  if (t !== "GUILD_MEMBER_ADD") return null;
  const x = (d ?? {}) as {guild_id?: string; user?: {id?: string; bot?: boolean}};
  if (!x.guild_id || !x.user?.id || x.user.bot) return null;
  return {userId: x.user.id, guild: x.guild_id};
}

/* ───────────────────────── 봇을 넣은 그룹 (저장본) ───────────────────────── */

interface BotAdd {
  chat: string;
  title: string;
  type: string;
  from: number;
  at: number;
}
/*
 * 봇을 넣은 사람의 user id 를 들고 있는 유일한 자리다 — 그 사람이 미션을 만들 때 자기 그룹을 고르게 하려고. 90일이면 지운다.
 * 색인기 DB(`tg-group`)에 둔다 — 전에는 web 서버 디스크 파일(`.data/telegram-groups.json`)이라 Jenkins 워크스페이스를 새로 받으면
 * 사라질 수 있었다 (MISSION-GAPS.md D2). 열쇠는 chat id 라 같은 그룹은 한 줄이다 (나중 업데이트가 이긴다).
 */
const KEEP_SEC = 90 * 86_400;
/*
 * 소비자는 `instrumentation` 쪽 모듈에서, 읽는 쪽(`listAddedGroups`)은 `pages/api` 쪽 모듈에서 돈다. Next 가 둘을 따로 묶으면
 * 모듈 변수가 두 벌이라 읽는 쪽은 "소비자 없음" 으로 보고 `getUpdates` 를 직접 불러 롱폴링과 부딪힌다 — `globalThis` 에 둔다 (리뷰 H1)
 */
const G = globalThis as {__naruBot?: {polling: boolean}};
const state = (G.__naruBot ??= {polling: false});

export async function recordBotMembership(e: Extract<TelegramEvent, {kind: "bot"}>, now = Date.now()): Promise<void> {
  try {
    /* 봇을 뺐으면 목록에서 지운다 — 나중 업데이트가 이긴다 */
    if (e.status === "left" || e.status === "kicked") await kvDelete("tg-group", e.chat);
    else if (e.type === "group" || e.type === "supergroup" || e.type === "channel") {
      const row: BotAdd = {chat: e.chat, title: e.title, type: e.type, from: e.from, at: now};
      await kvPut("tg-group", e.chat, row, KEEP_SEC);
    }
  } catch (err) {
    console.error("[botEvents] could not save telegram group:", (err as Error).message);
  }
}

/** 소비자가 돌고 있으면 저장본, 아니면 null (부르는 쪽이 텔레그램에 직접 묻는다) */
export async function storedBotGroups(userId: number): Promise<AddedGroup[] | null> {
  if (!state.polling) return null;
  const rows = await kvList<BotAdd>("tg-group");
  return rows.map((r) => r.value).filter((g) => g.from === userId).map(({chat, title, type}) => ({chat, title, type}));
}

/* ───────────────────────── 텔레그램 롱폴링 ───────────────────────── */

type OnJoin = (platform: "tg" | "dc", userId: string | number, target: string | string[]) => Promise<void>;

/*
 * 적립을 한 줄로 세운다. 가입이 몰리면 사람마다 캠페인 · 체인을 읽는데, 나란히 돌리면 RPC 쿼터(24초 162건)에 걸린다 (리뷰 L6).
 * 소비 루프는 기다리지 않는다 — 다음 업데이트를 놓치지 않게
 */
let queue: Promise<void> = Promise.resolve();
const enqueue = (label: string, job: () => Promise<void>) => {
  queue = queue.then(job).catch((err: Error) => console.error(`[botEvents] ${label} join credit failed:`, err.message));
};

/**
 * 옛 저장본(`.data/telegram-groups.json`)을 한 번 옮긴다 — 이 판을 처음 배포할 때 이미 봇을 넣은 그룹이 사라지지 않게.
 * 옮긴 파일은 이름을 바꿔 둔다(다시 옮기지 않게 · 지우지 않는다).
 */
async function importLegacyGroups(): Promise<void> {
  const {existsSync, readFileSync, renameSync} = await import("node:fs");
  const {join} = await import("node:path");
  const file = join((process.env.NARU_DATA_DIR ?? "").trim() || join(process.cwd(), ".data"), "telegram-groups.json");
  if (!existsSync(file)) return;
  try {
    const rows = JSON.parse(readFileSync(file, "utf8")) as BotAdd[];
    for (const g of rows) {
      const left = KEEP_SEC - Math.floor((Date.now() - g.at) / 1000);
      if (left > 0) await kvPut("tg-group", g.chat, g, left);
    }
    renameSync(file, `${file}.imported`);
    console.log(`[botEvents] moved ${rows.length} telegram group(s) to the indexer store`);
  } catch (err) {
    console.error("[botEvents] could not move the old telegram group file:", (err as Error).message);
  }
}

export function startTelegramPolling(token: string, onJoin: OnJoin) {
  if (state.polling) return;
  state.polling = true;
  void importLegacyGroups();
  let offset = 0;
  const loop = async () => {
    for (;;) {
      try {
        const url = `${TELEGRAM_API}/bot${token}/getUpdates?timeout=50&offset=${offset}&allowed_updates=${encodeURIComponent('["chat_member","my_chat_member"]')}`;
        const body = (await (await fetch(url, {signal: AbortSignal.timeout(65_000)})).json()) as {ok?: boolean; result?: {update_id: number}[]; error_code?: number; description?: string};
        if (!body.ok) {
          /* 409 = 다른 곳이 같은 봇을 소비 중(웹훅 · 두 번째 프로세스). 계속 두드리지 않고 길게 쉰다 */
          console.error(`[botEvents] telegram getUpdates failed: ${body.error_code} ${body.description ?? ""}`);
          await sleep(body.error_code === 409 ? 60_000 : 10_000);
          continue;
        }
        for (const u of body.result ?? []) {
          offset = Math.max(offset, u.update_id + 1);
          const e = parseTelegramUpdate(u);
          if (!e) continue;
          if (e.kind === "bot") void recordBotMembership(e);
          /* 적립은 기다리지 않는다 — 한 건이 느려도 다음 업데이트를 놓치지 않게. 실패는 로그로 */
          else enqueue("telegram", () => onJoin("tg", e.userId, e.names));
        }
      } catch (err) {
        console.error("[botEvents] telegram poll error:", (err as Error).message);
        await sleep(5_000);
      }
    }
  };
  void loop();
  console.log("[botEvents] telegram polling started");
}

/* ───────────────────────── 디스코드 게이트웨이 ───────────────────────── */

const GUILD_MEMBERS = 1 << 1;
const DISCORD_GATEWAY = (process.env.DISCORD_GATEWAY_URL ?? "").trim().replace(/\/+$/, "") || "wss://gateway.discord.gg";
/** 다시 붙으면 안 되는 닫힘 — 토큰 틀림 · 인텐트 안 켬 · 허용 안 된 인텐트 */
const FATAL = new Set([4004, 4010, 4011, 4012, 4013, 4014]);

export function startDiscordGateway(token: string, onJoin: OnJoin) {
  const WS = (globalThis as {WebSocket?: typeof WebSocket}).WebSocket;
  if (!WS) return console.error("[botEvents] no WebSocket in this Node — discord gateway not started");
  let backoff = 5_000;
  const connect = () => {
    const ws = new WS(`${DISCORD_GATEWAY}/?v=10&encoding=json`);
    let beat: ReturnType<typeof setInterval> | null = null;
    let seq: number | null = null;
    /* 하트비트에 답(op 11)이 안 오면 반쯤 끊긴 연결이다 — 닫힘 이벤트가 안 와서 영영 멈춘다. 직접 닫는다 (리뷰 M5) */
    let acked = true;
    let stable: ReturnType<typeof setTimeout> | null = null;
    ws.onmessage = (msg) => {
      const p = JSON.parse(String(msg.data)) as {op: number; d: unknown; s: number | null; t: string | null};
      if (p.s !== null) seq = p.s;
      if (p.op === 10) {
        const every = (p.d as {heartbeat_interval: number}).heartbeat_interval;
        beat = setInterval(() => {
          if (!acked) return ws.close(4009);
          acked = false;
          ws.send(JSON.stringify({op: 1, d: seq}));
        }, every);
        ws.send(JSON.stringify({op: 2, d: {token, intents: GUILD_MEMBERS, properties: {os: "linux", browser: "naru", device: "naru"}}}));
      } else if (p.op === 1) ws.send(JSON.stringify({op: 1, d: seq}));
      else if (p.op === 11) acked = true;
      else if (p.op === 7 || p.op === 9) ws.close(4000);
      else if (p.op === 0) {
        /* 붙자마자 끊기는 걸 되풀이하면 로그인 한도(하루 1000번)를 다 쓴다 — 1분 버텨야 기다림을 줄인다 (리뷰 M5) */
        if (p.t === "READY") stable = setTimeout(() => (backoff = 5_000), 60_000);
        const e = parseDiscordDispatch(p.t, p.d);
        if (e) enqueue("discord", () => onJoin("dc", e.userId, e.guild));
      }
    };
    ws.onclose = (ev) => {
      if (beat) clearInterval(beat);
      if (stable) clearTimeout(stable);
      if (FATAL.has(ev.code)) {
        console.error(`[botEvents] discord gateway closed ${ev.code} — GUILD_MEMBERS 인텐트를 개발자 콘솔에서 켰는지 확인. 다시 붙지 않는다`);
        return;
      }
      setTimeout(connect, backoff).unref?.();
      backoff = Math.min(backoff * 2, 120_000);
    };
    ws.onerror = () => {
      /* onclose 가 뒤따른다 */
    };
  };
  connect();
  console.log("[botEvents] discord gateway started");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
