/**
 * 배포된 사이트에 대고 시즌 미션 경로를 관통시킨다 — 실체인 E2E (PROJECT-PAGES.md M1~M5).
 *
 * 브라우저 대신 이 도구가 지갑이 된다: 로그인 nonce 서명 → 진행 조회 → 참여 → 트윗 제출 → 텔레그램.
 * 화면이 부르는 API 를 그대로 부른다. 지급은 진짜로 나간다 (테스트넷 NPT).
 *
 *   cd web
 *   E2E_KEY=0x…  (없으면 새로 만들어 `.e2e-key` 에 남긴다 — git 밖이다)
 *   STEP=status|link|join|tweet|keep|telegram  URL=<글 주소>  CAMPAIGN=15  TERM=1  BASE=https://narupay.com
 *   npx tsx tools/e2eSeason.mts
 *
 * X 연결(STEP=link)과 트윗(STEP=tweet)은 사람이 X 에 올린 글 주소가 필요하다. 링크 코드는 STEP=status 가 찍는다.
 * 텔레그램은 위젯 로그인이 브라우저에서만 되므로 화면으로 확인한다.
 */
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import {toHex} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import {linkCode} from "../lib/identity/link";
import {loginMessage} from "../lib/identity/signedMessages";

const BASE = (process.env.BASE ?? "https://narupay.com").replace(/\/$/, "");
const CAMPAIGN = Number(process.env.CAMPAIGN ?? "15");
const TERM = Number(process.env.TERM ?? "1");
const STEP = process.env.STEP ?? "status";
const KEY_FILE = ".e2e-key";

const key = (process.env.E2E_KEY ||
  (existsSync(KEY_FILE) ? readFileSync(KEY_FILE, "utf8").trim() : (() => {
    const k = generatePrivateKey();
    writeFileSync(KEY_FILE, k, {mode: 0o600});
    return k;
  })())) as `0x${string}`;
const account = privateKeyToAccount(key);

let cookie = "";
async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {"content-type": "application/json", ...(cookie ? {cookie} : {}), ...(init.headers ?? {})},
    signal: AbortSignal.timeout(180_000),
  });
  /* 세션 · nonce 쿠키를 들고 다닌다 */
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) {
    const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c] as const));
    for (const c of set) jar.set(c.split("=")[0], c.split(";")[0]);
    cookie = [...jar.values()].join("; ");
  }
  const text = await res.text();
  try {
    return {status: res.status, body: JSON.parse(text)};
  } catch {
    return {status: res.status, body: text.slice(0, 200)};
  }
}

async function login() {
  const {body} = await call("/api/session/nonce");
  const signature = await account.signMessage({message: {raw: toHex(loginMessage(body.nonce))}});
  const r = await call("/api/session", {method: "POST", body: JSON.stringify({address: account.address, signature, nonce: body.nonce})});
  if (!r.body?.session) throw new Error(`login failed: ${JSON.stringify(r.body)}`);
}

console.log(`지갑    ${account.address}`);
console.log(`사이트  ${BASE} · 캠페인 #${CAMPAIGN}`);
await login();
console.log("로그인  ok");

if (STEP === "status") {
  console.log("X 링크 코드 (이 글자를 X 에 올린다):", linkCode("x", account.address));
  console.log("세션", JSON.stringify((await call("/api/session")).body.session));
  console.log("진행", JSON.stringify((await call(`/api/mission/status?c=${CAMPAIGN}&p=${process.env.SLUG ?? "naru"}&fresh=1`)).body));
} else if (STEP === "link") {
  if (!process.env.URL) throw new Error("URL=<링크 코드를 올린 X 글 주소>");
  console.log("연결", JSON.stringify((await call("/api/session/link", {method: "POST", body: JSON.stringify({url: process.env.URL})})).body));
} else if (STEP === "join") {
  console.log("참여", JSON.stringify((await call("/api/join", {method: "POST", body: JSON.stringify({campaignId: CAMPAIGN})})).body));
  console.log("진행", JSON.stringify((await call(`/api/mission/status?c=${CAMPAIGN}&p=${process.env.SLUG ?? "naru"}&fresh=1`)).body));
} else if (STEP === "tweet" || STEP === "keep") {
  if (!process.env.URL) throw new Error("URL=<트윗 주소>");
  const r = await call("/api/payout", {method: "POST", body: JSON.stringify({url: process.env.URL, campaignId: CAMPAIGN, termId: TERM, units: 1})});
  console.log("청구", JSON.stringify(r.body));
  console.log("진행", JSON.stringify((await call(`/api/mission/status?c=${CAMPAIGN}&p=${process.env.SLUG ?? "naru"}&fresh=1`)).body));
} else if (STEP === "telegram") {
  /* 위젯 값 없이 부르면 서명 확인에서 떨어져야 한다 — 엔드포인트와 설정이 살아 있는지만 본다 */
  console.log("텔레그램(위조 값)", JSON.stringify((await call("/api/telegram/claim", {method: "POST", body: JSON.stringify({campaignId: CAMPAIGN, termId: 4, auth: {id: 1, auth_date: 1, hash: "0".repeat(64)}})})).body));
} else {
  throw new Error(`모르는 STEP: ${STEP}`);
}
