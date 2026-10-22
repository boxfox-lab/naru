/*
 * 가짜 텔레그램 봇 API + 디스코드 API/OAuth/게이트웨이 — 봇 미션 자동 QA 용 (qaBots.mts 머리말 참고).
 *   TG_TOKEN=<fakeBots.env 의 값> node tools/qa/fakeBots.mjs     # 127.0.0.1:7790
 */
// 가짜 텔레그램 봇 API + 디스코드 API/OAuth/게이트웨이 — 우리 서버가 부르는 것만. /ctl/* 로 사람이 들어오고 나가는 것을 흉내 낸다
import http from "node:http";
import {createRequire} from "node:module";
import {readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import path from "node:path";
/* ws 는 web 의 직접 의존성이 아니다(next 가 들고 온다) — pnpm 저장소에서 8.x 를 찾아 쓴다 */
const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const wsDir = readdirSync(path.join(WEB, "node_modules/.pnpm")).find((d) => /^ws@8\./.test(d));
const {WebSocketServer} = createRequire(path.join(WEB, "node_modules/.pnpm", wsDir, "node_modules/ws/package.json"))("./index.js");

const PORT = 7790;
const TG_TOKEN = process.env.TG_TOKEN;
const BOT_ID = Number(TG_TOKEN.split(":")[0]);
const tg = {members: new Map(), updates: [], next: 1, waiters: []};
const dc = {members: new Map(), sockets: new Set(), asUser: "", seq: 1};
const set = (m, k) => (m.has(k) ? m.get(k) : (m.set(k, new Set()), m.get(k)));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const json = (res, code, body) => { res.writeHead(code, {"content-type": "application/json"}); res.end(JSON.stringify(body)); };
const pushTg = (u) => { tg.updates.push({update_id: tg.next++, ...u}); tg.waiters.splice(0).forEach((f) => f()); };
const dcDispatch = (t, d) => { for (const ws of dc.sockets) ws.send(JSON.stringify({op: 0, t, s: dc.seq++, d})); };

const server = http.createServer(async (rq, res) => {
  const url = new URL(rq.url, `http://127.0.0.1:${PORT}`);
  let body = "";
  for await (const c of rq) body += c;
  const p = url.pathname;
  /* ── 텔레그램 ── */
  const m = p.match(/^\/bot([^/]+)\/(\w+)$/);
  if (m) {
    if (m[1] !== TG_TOKEN) return json(res, 401, {ok: false, error_code: 401, description: "Unauthorized"});
    const q = Object.fromEntries(url.searchParams);
    log("tg", m[2], JSON.stringify(q).slice(0, 120));
    if (m[2] === "getMe") return json(res, 200, {ok: true, result: {id: BOT_ID, is_bot: true, username: "qa_fake_bot"}});
    if (m[2] === "getChat") return json(res, 200, {ok: true, result: {id: Number(q.chat_id), title: "QA", type: "supergroup"}});
    if (m[2] === "getChatMember") {
      const chat = String(q.chat_id), user = Number(q.user_id);
      if (!tg.members.has(chat)) return json(res, 400, {ok: false, error_code: 400, description: "Bad Request: chat not found"});
      if (user === BOT_ID) return json(res, 200, {ok: true, result: {status: "administrator", user: {id: BOT_ID, is_bot: true}}});
      if (tg.creators?.[chat] === user) return json(res, 200, {ok: true, result: {status: "creator", user: {id: user}}});
      return json(res, 200, {ok: true, result: {status: tg.members.get(chat).has(user) ? "member" : "left", user: {id: user}}});
    }
    if (m[2] === "getUpdates") {
      const offset = Number(q.offset ?? 0);
      const pending = () => tg.updates.filter((u) => u.update_id >= offset);
      if (!pending().length) await new Promise((f) => { tg.waiters.push(f); setTimeout(f, Math.min(Number(q.timeout ?? 0), 10) * 1000); });
      return json(res, 200, {ok: true, result: pending()});
    }
    return json(res, 404, {ok: false, error_code: 404, description: "Not Found"});
  }
  /* ── 디스코드 OAuth (브라우저가 오는 곳) ── */
  if (p === "/oauth2/authorize") {
    const back = new URL(url.searchParams.get("redirect_uri"));
    back.searchParams.set("code", `code_${dc.asUser}`);
    back.searchParams.set("state", url.searchParams.get("state") ?? "");
    log("dc authorize as", dc.asUser);
    res.writeHead(302, {location: back.toString()});
    return res.end();
  }
  /* ── 디스코드 API ── */
  if (p === "/api/v10/oauth2/token") {
    const code = new URLSearchParams(body).get("code") ?? "";
    return json(res, 200, {access_token: `tok_${code.replace(/^code_/, "")}`, token_type: "Bearer"});
  }
  if (p === "/api/v10/users/@me") {
    const id = (rq.headers.authorization ?? "").replace(/^Bearer tok_/, "");
    return json(res, 200, {id, username: `qa_${id.slice(-4)}`});
  }
  let g = p.match(/^\/api\/v10\/guilds\/(\d+)\/members\/(\d+)$/);
  if (g) {
    log("dc member?", g[1], g[2]);
    return set(dc.members, g[1]).has(g[2]) ? json(res, 200, {user: {id: g[2]}, roles: []}) : json(res, 404, {message: "Unknown Member", code: 10007});
  }
  g = p.match(/^\/api\/v10\/guilds\/(\d+)$/);
  if (g) return json(res, 200, {id: g[1], name: "QA Guild"});
  /* ── 조종 ── */
  const b = body ? JSON.parse(body) : {};
  if (p === "/ctl/tg/group") { set(tg.members, String(b.chat)); tg.creators = {...(tg.creators ?? {}), [String(b.chat)]: b.from}; pushTg({my_chat_member: {chat: {id: Number(b.chat), title: b.title ?? "QA", type: "supergroup"}, from: {id: b.from}, new_chat_member: {status: "administrator", user: {id: BOT_ID, is_bot: true}}}}); return json(res, 200, {ok: true}); }
  if (p === "/ctl/tg/join") { set(tg.members, String(b.chat)).add(b.user); pushTg({chat_member: {chat: {id: Number(b.chat), username: b.username}, old_chat_member: {status: "left", user: {id: b.user}}, new_chat_member: {status: "member", user: {id: b.user, is_bot: false}}}}); return json(res, 200, {ok: true}); }
  if (p === "/ctl/tg/leave") { set(tg.members, String(b.chat)).delete(b.user); pushTg({chat_member: {chat: {id: Number(b.chat)}, old_chat_member: {status: "member", user: {id: b.user}}, new_chat_member: {status: "left", user: {id: b.user, is_bot: false}}}}); return json(res, 200, {ok: true}); }
  if (p === "/ctl/tg/silentjoin") { set(tg.members, String(b.chat)).add(b.user); return json(res, 200, {ok: true}); }
  if (p === "/ctl/dc/as") { dc.asUser = b.user; return json(res, 200, {ok: true}); }
  if (p === "/ctl/dc/join") { set(dc.members, b.guild).add(b.user); dcDispatch("GUILD_MEMBER_ADD", {guild_id: b.guild, user: {id: b.user}}); return json(res, 200, {ok: true, sockets: dc.sockets.size}); }
  if (p === "/ctl/dc/silentjoin") { set(dc.members, b.guild).add(b.user); return json(res, 200, {ok: true}); }
  if (p === "/ctl/state") return json(res, 200, {tgUpdates: tg.updates.length, dcSockets: dc.sockets.size});
  json(res, 404, {message: "not found", path: p});
});

/* ── 디스코드 게이트웨이 ── */
const wss = new WebSocketServer({noServer: true});
server.on("upgrade", (rq, sock, head) => wss.handleUpgrade(rq, sock, head, (ws) => {
  dc.sockets.add(ws);
  log("dc gateway connected");
  ws.send(JSON.stringify({op: 10, d: {heartbeat_interval: 30000}}));
  ws.on("message", (raw) => {
    const x = JSON.parse(String(raw));
    if (x.op === 1) ws.send(JSON.stringify({op: 11}));
    if (x.op === 2) { log("dc identify intents", x.d?.intents); ws.send(JSON.stringify({op: 0, t: "READY", s: dc.seq++, d: {session_id: "qa", user: {id: "1", bot: true}}})); }
  });
  ws.on("close", () => dc.sockets.delete(ws));
}));
server.listen(PORT, "127.0.0.1", () => log("fakebots on", PORT, "bot", BOT_ID));
