import type {Address} from "viem";
import {CONNECT_PARTNERS, type ConnectPartner} from "@/lib/core/mission";
import type {Mission} from "@/lib/core/types";
import {allow} from "./rateLimit";

/**
 * 파트너 연결 미션(`partner_connect`)의 판정 — 이 지갑으로 파트너 서비스를 연결한 적이 있는지 파트너 서버에 묻는다.
 *
 * - 묻는 지갑은 부르는 쪽이 넘긴 **세션 지갑**이다. 화면이 보낸 주소나 결과는 받지 않는다
 * - `connected: false` 를 분명히 들었을 때만 "연결 안 됨" 이다. 설정이 없거나 오류 · 시간 초과 · 횟수 초과(429) · 모르는 응답이면
 *   `connect_unreadable` — 지급하지 않고 잠시 뒤 다시 하라고 한다. 못 읽은 것을 안 한 것으로 바꾸지 않는다
 * - 주소와 키는 서버 환경변수에만 있다. 응답 본문과 키는 로그에 남기지 않는다
 *
 * 응답: `GET {base}/agent/partner/wallet-connection?address=0x…` (헤더 `x-partner-key`) → 200 `{connected: boolean, firstConnectedAt: ISO | null}`
 */
export type ConnectVerdict = {ok: true} | {ok: false; code: "connect_not_found" | "connect_unreadable"};

const UNREADABLE: ConnectVerdict = {ok: false, code: "connect_unreadable"};
const NOT_FOUND: ConnectVerdict = {ok: false, code: "connect_not_found"};

const TIMEOUT_MS = 5_000;
/** 파트너 서버의 호출 제한에 닿기 전에 먼저 멈춘다 */
const PER_MINUTE = 240;
/** 같은 지갑을 다시 묻지 않는 시간 — 버튼을 연달아 눌러도 한 번만 나간다. 확인된 것은 지급이 밀려 다시 누를 때 쓰려고 더 오래 들고 있는다 */
const KEEP_MS = {connected: 10 * 60_000, not_found: 10_000, unreadable: 5_000};
/** 지갑 하나가 10분에 물을 수 있는 횟수 — 지갑 몇십 개가 모두의 몫을 다 쓰지 못하게 */
const PER_WALLET = 10;
const MAX_KEYS = 5_000;

/** 부를 때 읽는다 — 모듈을 읽는 시점에 굳히지 않는다 */
function setting(partner: ConnectPartner): {base: string; key: string} | null {
  const env = {cashbackbake: {base: process.env.CASHBACKBAKE_API_BASE, key: process.env.CASHBACKBAKE_PARTNER_KEY}}[partner];
  const base = (env.base ?? "").trim().replace(/\/+$/, "");
  const key = (env.key ?? "").trim();
  /* 키가 평문으로 나가지 않게 https 만 */
  return base.startsWith("https://") && key ? {base, key} : null;
}

const seen = new Map<string, {until: number; verdict: ConnectVerdict}>();

function remember(id: string, verdict: ConnectVerdict, now: number): ConnectVerdict {
  if (seen.size >= MAX_KEYS) {
    for (const [k, v] of seen) if (v.until <= now) seen.delete(k);
    if (seen.size >= MAX_KEYS) seen.delete(seen.keys().next().value!);
  }
  const keep = verdict.ok ? KEEP_MS.connected : verdict.code === "connect_not_found" ? KEEP_MS.not_found : KEEP_MS.unreadable;
  seen.set(id, {until: now + keep, verdict});
  return verdict;
}

export async function checkPartnerConnect(mission: Mission, who: Address): Promise<ConnectVerdict> {
  const partner = mission.params.partner as ConnectPartner;
  if (!CONNECT_PARTNERS.includes(partner)) return UNREADABLE;
  const conf = setting(partner);
  if (!conf) {
    console.error(`[partnerConnect] ${partner} is not configured`);
    return UNREADABLE;
  }
  const id = `${partner}:${who.toLowerCase()}`;
  const now = Date.now();
  const hit = seen.get(id);
  if (hit && hit.until > now) return hit.verdict;
  if (!allow(`partner-connect:${id}`, PER_WALLET, 10 * 60_000).ok) return UNREADABLE;
  if (!allow(`partner-connect:${partner}`, PER_MINUTE, 60_000).ok) {
    console.warn(`[partnerConnect] ${partner} per-minute budget used up`);
    return UNREADABLE;
  }
  try {
    /* 다른 주소로 넘기는 응답은 따라가지 않는다 — 키가 그쪽으로 새 나간다 */
    const res = await fetch(`${conf.base}/agent/partner/wallet-connection?address=${who.toLowerCase()}`, {
      headers: {"x-partner-key": conf.key, accept: "application/json"},
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 200) {
      console.error(`[partnerConnect] ${partner} answered ${res.status}`);
      return remember(id, UNREADABLE, now);
    }
    const connected = ((await res.json()) as {connected?: unknown} | null)?.connected;
    if (typeof connected !== "boolean") {
      console.error(`[partnerConnect] ${partner} answered an unknown shape`);
      return remember(id, UNREADABLE, now);
    }
    return remember(id, connected ? {ok: true} : NOT_FOUND, now);
  } catch (err) {
    console.error(`[partnerConnect] ${partner} unreachable: ${(err as Error).name}`);
    return remember(id, UNREADABLE, now);
  }
}

/**
 * 근거 열쇠 — **X 계정마다 한 번.** 체인이 같은 열쇠를 캠페인 안에서 한 번만 받으므로 지갑을 바꿔도 같은 X 로는 다시 못 받는다
 * (지갑마다 한 번은 1인 상한이 막는다). ⚠️ 모양을 바꾸지 말 것 — 바꾸면 이미 받은 사람이 다시 받는다
 */
export const connectEvidence = (partner: string, account: string) => `connect:${partner}:x:id:${account}`;
