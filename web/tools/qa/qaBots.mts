/**
 * 봇 미션 QA — 가짜 텔레그램 · 디스코드(fakebots.mjs) + 포크 체인 + 실제 서버(개발 서버 4410).
 * 연결 · 들어가는 순간 적립 · 이미 들어가 있던 사람 · 시즌 참여 전 가입 · 나갔다 다시 · 다른 지갑 · 그룹 목록.
 *
 * 준비 (2026-10-22 첫 실행 20/20):
 *  1. GIWA 포크 — anvil --fork-url https://sepolia-rpc.giwa.io --fork-block-number <머리-10> --port 8547 --block-time 2
 *     --compute-units-per-second 60 --retries 20 --fork-retry-backoff 3000 --timeout 60000
 *     (`--block-time` 이 없으면 블록이 tx 때만 생겨 색인기의 확정 대기가 안 끝난다)
 *  2. tsx tools/qa/forkSetup.mts <wallets.json> — 어테스터 · 소유자 지갑 · X 신원
 *  3. 색인 서버(backend) — 로컬 DB · GIWA_RPC=포크 · *_FROM_BLOCK=포크 블록 · INDEX_INTERVAL_S=5
 *  4. node tools/qa/fakeBots.mjs (TG_TOKEN=fakeBots.env)
 *  5. web 개발 서버 4410 — 포크 · 색인 서버 · 새 어테스터 · fakeBots.env 를 환경으로. ⚠️ .env.local 이 없는 작업 사본에서 띄운다
 *  6. TG_TOKEN=… tsx tools/qa/qaBots.mts <wallets.json>
 */
import {createPublicClient, createWalletClient, http, parseAbi, type Address, type Hex} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {createHash, createHmac} from "node:crypto";
import {readFileSync} from "node:fs";

const SITE = "http://127.0.0.1:4410";
const FAKE = "http://127.0.0.1:7790";
const RPC = "http://127.0.0.1:8547";
const V2 = "0x431333FF1FacB1224b30d13155FAc87Adf468Aa0" as Address;
const NPT = "0x00B127084a80E4762037ACdc17ccC61F6E075b7B" as Address;
const TG_TOKEN = process.env.TG_TOKEN!;
const CHAT = "-1009000000001";
const GUILD = "300000000000000001";
const W = JSON.parse(readFileSync(process.argv[2], "utf8"));
const A = (k: string) => privateKeyToAccount(W.keys[k]);
const chain = {id: 91342, name: "fork", nativeCurrency: {name: "E", symbol: "E", decimals: 18}, rpcUrls: {default: {http: [RPC]}}} as const;
const pub = createPublicClient({chain, transport: http(RPC)});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = "") => { console.log(`${ok ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`); ok ? pass++ : fail++; };

Object.assign(process.env, {SESSION_SECRET: "qa-session-secret-0123456789abcdef"});
const {signSession, newSession} = await import("../../lib/server/session");
const cookieOf = (addr: string) => `naru_session=${signSession(newSession(`qa-${addr}`, "", addr))}`;
async function api(who: string | null, path: string, body?: unknown, extraCookie = "") {
  const r = await fetch(`${SITE}${path}`, {method: body === undefined ? "GET" : "POST", redirect: "manual", headers: {cookie: [who ? cookieOf(who) : "", extraCookie].filter(Boolean).join("; "), ...(body === undefined ? {} : {"content-type": "application/json"})}, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await r.text();
  let j: any = {};
  try { j = JSON.parse(text); } catch {}
  return {http: r.status, location: r.headers.get("location"), setCookie: r.headers.getSetCookie?.() ?? [], ...j};
}
const ctl = (path: string, body: object) => fetch(`${FAKE}/ctl/${path}`, {method: "POST", body: JSON.stringify(body)}).then((r) => r.json());
let authN = 0;
function tgAuth(id: number) {
  const data: Record<string, string | number> = {id, first_name: `QA${id}`, username: `qa${id}`, auth_date: Math.floor(Date.now() / 1000) - authN++};
  const check = Object.keys(data).sort().map((k) => `${k}=${data[k]}`).join("\n");
  const key = createHash("sha256").update(TG_TOKEN).digest();
  return {...data, hash: createHmac("sha256", key).update(check).digest("hex")};
}
const claimable = (who: Address) => pub.readContract({address: V2, abi: parseAbi(["function claimable(address who, address token) view returns (uint256)"]), functionName: "claimable", args: [who, NPT]});
async function waitClaimable(who: Address, above: bigint, ms = 30000) {
  const t0 = Date.now();
  for (;;) { const v = await claimable(who); if (v > above || Date.now() - t0 > ms) return v; await sleep(2000); }
}

/* ── 준비: 프로젝트 · 봇을 그룹에 · 시즌(참여 + 텔레그램 + 디스코드) ── */
const owner = A("owner");
let r = await api(owner.address, "/api/project", {name: "QA 봇 프로젝트", about: "봇 미션 QA", links: {}});
check("프로젝트 만들기", ["created", "updated", "unchanged"].includes(r.status), r.status + " " + (r.code ?? ""));
await ctl("tg/group", {chat: CHAT, from: 900, title: "QA 그룹"});
await sleep(4000);
r = await api(owner.address, "/api/telegram/groups", {auth: tgAuth(900)});
const g = (r.groups ?? []).find((x: any) => x.chat === CHAT);
check("텔레그램 그룹 목록 — 봇을 넣은 그룹 · 봇 관리자", !!g && g.botAdmin === true, JSON.stringify(r).slice(0, 200));

Object.assign(process.env, {NEXT_PUBLIC_GIWA_RPC: RPC, NEXT_PUBLIC_ESCROW_ADDRESS: "0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251", NEXT_PUBLIC_ATTESTOR_ADDRESS: W.addr.att, NEXT_PUBLIC_SOCIAL_SCHEMA_UID: "0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df"});
const {seasonCampaign, seasonProblem} = await import("../../lib/core/catalog");
const {ko} = await import("../../lib/i18n/ko");
const drafts: any[] = [
  {template: "join", reward: 1, slots: 10},
  {template: "telegram_join", reward: 2, slots: 10, chat: CHAT},
  {template: "discord_join", reward: 3, slots: 10, guild: GUILD, url: "https://discord.gg/qaguild"},
];
const season: any = seasonCampaign({brand: "QA 봇 프로젝트", title: "봇 QA 시즌", token: {symbol: "NPT", address: NPT, decimals: 18}, days: 7, minFollowers: 0, drafts, copy: ko.project.admin.rule});
check("카탈로그 검사", seasonProblem(season, drafts) === null, String(seasonProblem(season, drafts)));
season.eligibility = {minTemp: 0, minFollowers: 0, category: "", platform: ""};
season.status = "active";
const ow = createWalletClient({account: owner, chain, transport: http(RPC)});
const provider = {async request({method, params}: {method: string; params?: unknown[]}) {
  if (method === "eth_call") { const [c] = params as [{to: Hex; data: Hex}]; return (await pub.call({to: c.to, data: c.data})).data ?? "0x"; }
  if (method === "eth_sendTransaction") { const [t] = params as [{to: Hex; data: Hex}]; return ow.sendTransaction({to: t.to, data: t.data}); }
  if (method === "eth_getTransactionReceipt") { try { const x = await pub.getTransactionReceipt({hash: (params as [Hex])[0]}); return {status: x.status === "success" ? "0x1" : "0x0"}; } catch { return null; } }
  if (method === "eth_chainId") return "0x164ce";
  if (method === "eth_accounts" || method === "eth_requestAccounts") return [owner.address];
  throw new Error(method);
}};
const {fundCampaign, publishCampaignMeta} = await import("../../lib/chain/fund");
const funded = await fundCampaign(provider as any, owner.address, season);
const cid = funded.onchainId!;
const meta = await publishCampaignMeta(provider as any, owner.address, season, cid, 18);
check("시즌 예치 · 메타", !!funded.onChain && !meta.error, `#${cid} ${funded.error ?? ""} ${meta.error ?? ""}`);
console.log("   색인 반영 대기…");
for (let i = 0; i < 40; i++) { const x = await fetch(`http://127.0.0.1:3171/v1/campaigns`).then((y) => y.json()).catch(() => null); if (x?.rows?.some((c: any) => c.campaignId === cid)) break; await sleep(3000); }
await sleep(35000);

/* ── P1: 참여 → 연결(아직 안 들어감) → 들어가는 순간 적립 → 나갔다 다시 → 다시 적립 안 됨 ── */
const {generatePrivateKey} = await import("viem/accounts");
const p1 = privateKeyToAccount(generatePrivateKey()), p2 = privateKeyToAccount(generatePrivateKey()), p3 = privateKeyToAccount(generatePrivateKey());
const T = 10_000 + Math.floor(Math.random() * 900_000) * 10;
const D = String(600000000000000000n + BigInt(T));
r = await api(p1.address, "/api/join", {campaignId: cid});
check("P1 시즌 참여", ["joined", "already"].includes(r.status), JSON.stringify(r).slice(0, 160));
let c0 = await waitClaimable(p1.address, 0n, 20000);
r = await api(p1.address, "/api/telegram/link", {auth: tgAuth(T + 1)});
check("P1 텔레그램 연결 (아직 그룹 밖 → 적립 0)", r.status === "linked" && (r.paid ?? []).length === 0, JSON.stringify(r).slice(0, 160));
r = await api(p1.address, `/api/mission/status?campaign=${cid}`);
check("P1 연결 상태가 진행 조회에 보임", !!r.linked?.telegram, JSON.stringify(r.linked ?? null));
await ctl("tg/join", {chat: CHAT, user: T + 1});
let c1 = await waitClaimable(p1.address, c0);
check("P1 그룹에 들어가는 순간 적립 (+2)", c1 - c0 === 2n * 10n ** 18n, `${c0} → ${c1}`);
await ctl("tg/leave", {chat: CHAT, user: T + 1});
await ctl("tg/join", {chat: CHAT, user: T + 1});
const c2 = await waitClaimable(p1.address, c1, 15000);
check("P1 나갔다 다시 들어와도 또 적립 안 됨", c2 === c1, `${c1} → ${c2}`);
r = await api(p2.address, "/api/telegram/link", {auth: tgAuth(T + 1)});
check("같은 텔레그램 계정을 다른 지갑에 연결 → 거절", r.status === "taken", JSON.stringify(r).slice(0, 120));
r = await api(p1.address, "/api/telegram/link", {auth: tgAuth(T + 1)});
check("같은 지갑에 다시 연결 → 그대로 (중복 적립 없음)", r.status === "linked" && (r.paid ?? []).length === 0, JSON.stringify(r).slice(0, 120));

/* ── P2: 이미 그룹에 있던 사람 → 연결하는 순간 적립 ── */
r = await api(p2.address, "/api/join", {campaignId: cid});
const d0 = await waitClaimable(p2.address, 0n, 20000);
await ctl("tg/silentjoin", {chat: CHAT, user: T + 2});
r = await api(p2.address, "/api/telegram/link", {auth: tgAuth(T + 2)});
check("P2 이미 그룹에 있음 → 연결하는 순간 적립", r.status === "linked" && (r.paid ?? []).length === 1, JSON.stringify(r).slice(0, 160));
const d1 = await waitClaimable(p2.address, d0, 15000);
check("P2 적립 +2 체인 확인", d1 - d0 === 2n * 10n ** 18n, `${d0} → ${d1}`);

/* ── P3: 시즌 참여 전에 연결 · 가입 → 참여하는 순간 밀린 적립 ── */
r = await api(p3.address, "/api/telegram/link", {auth: tgAuth(T + 3)});
check("P3 (시즌 참여 전) 연결", r.status === "linked", JSON.stringify(r).slice(0, 160));
await ctl("tg/join", {chat: CHAT, user: T + 3});
await sleep(6000);
const e0 = await claimable(p3.address);
check("P3 참여 전 가입은 아직 적립 안 됨", e0 === 0n, String(e0));
r = await api(p3.address, "/api/join", {campaignId: cid});
const e1 = await waitClaimable(p3.address, 0n, 30000);
check("P3 시즌 참여하는 순간 참여 + 밀린 텔레그램 적립 (+1 +2)", e1 === 3n * 10n ** 18n, `${e1}`);

/* ── 디스코드: P1 연결(서버 밖) → 게이트웨이 가입 이벤트로 적립 / P2 이미 서버에 있음 → 연결 즉시 ── */
async function discordLink(who: Address, dcUser: string) {
  await ctl("dc/as", {user: dcUser});
  const s = await api(who, `/api/discord/start?link=1&back=/qa-proj`);
  const state = s.setCookie.map((c: string) => c.split(";")[0]).join("; ");
  const auth = await fetch(s.location!, {redirect: "manual"});
  const cb = new URL(auth.headers.get("location")!);
  const back = await api(who, `/api/discord/callback${cb.search}`, undefined, state);
  return {start: s.location, back: back.location};
}
let dl = await discordLink(p1.address, String(BigInt(D) + 1n));
check("P1 디스코드 연결 (서버 밖)", /dc=linked/.test(dl.back ?? ""), `${dl.back}`);
const f0 = await claimable(p1.address);
const st = await fetch(`${FAKE}/ctl/dc/join`, {method: "POST", body: JSON.stringify({guild: GUILD, user: String(BigInt(D) + 1n)})}).then((x) => x.json());
const f1 = await waitClaimable(p1.address, f0);
check("P1 디스코드 서버에 들어가는 순간 적립 (+3)", f1 - f0 === 3n * 10n ** 18n, `${f0} → ${f1} (gateway sockets ${st.sockets})`);
await ctl("dc/silentjoin", {guild: GUILD, user: String(BigInt(D) + 2n)});
const h0 = await claimable(p2.address);
dl = await discordLink(p2.address, String(BigInt(D) + 2n));
const h1 = await waitClaimable(p2.address, h0, 15000);
check("P2 이미 서버에 있음 → 연결하는 순간 적립 (dc=paid)", /dc=paid/.test(dl.back ?? "") && h1 - h0 === 3n * 10n ** 18n, `${dl.back} ${h0} → ${h1}`);
dl = await discordLink(p3.address, String(BigInt(D) + 1n));
check("같은 디스코드 계정을 다른 지갑에 → 거절", !/dc=(linked|paid)/.test(dl.back ?? ""), `${dl.back}`);

console.log(`\n${pass} passed · ${fail} failed`);
