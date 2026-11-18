import type {NextApiRequest} from "next";
import {dailyKey} from "@/lib/core/mission";
import {clientKey} from "./rateLimit";
import {memberAdd} from "./store";

/**
 * 한 IP 에서 하루에 받을 수 있는 지갑 수를 묶는다 — 참여 · 셀프 청구 미션(`/api/join` · `openClaim`)의 입구.
 *
 * 2026-11-16 00:44 KST 부터 3시간 동안 새 지갑 1,174개가 조건 없는 #1000025(NARU 데일리)에서 참여 · 체크인 · 퀴즈를
 * 한 번씩 받아 갔다. 요청 4,662건 중 4,639건이 같은 UA 였다(스크립트). 가스는 우리가 내므로 어테스터 ETH 0.0014 가
 * 3시간 만에 바닥났고, 그 뒤 이틀 동안 모든 지급 · 받기가 `attest reverted` 로 막혔다. 지갑은 공짜로 찍어 내므로
 * 지갑 단위 상한(하루 한 번 · 1인 상한)은 이걸 못 막는다.
 *
 * 지갑이 **처음 들어오는 날만 자리를 먹는다** — 같은 지갑이 같은 날 다시 오면 `exists` 라 세지 않는다. 그래서 한 사람이
 * 체크인 · 퀴즈 · 참여를 다 해도 1이다.
 *
 * ⚠️ 상한을 세지 못하면 막는다. 세지 못한 채 열면 파밍이 정확히 그 틈으로 들어온다 (`daily.ts` 의 `daily_cap_unreadable` 과 같다).
 */
const PER_IP = Number((process.env.WALLETS_PER_IP_PER_DAY ?? "").trim() || "3");

export type GateResult = {ok: true} | {ok: false; code: "ip_wallet_limit" | "ip_wallet_unreadable"};

export async function admitWallet(req: NextApiRequest, wallet: string, now = Date.now()): Promise<GateResult> {
  if (!(PER_IP > 0)) return {ok: true};
  const ip = ipBucket(clientKey(req));
  const taken = await memberAdd("ip-wallets", `${dailyKey(now)}:${ip}`, wallet.toLowerCase(), PER_IP).catch(() => null);
  if (!taken) return {ok: false, code: "ip_wallet_unreadable"};
  if (taken.status === "full") {
    console.warn(`[walletGate] ip limit ${ip} ${wallet.toLowerCase()} (${taken.count}/${PER_IP})`);
    return {ok: false, code: "ip_wallet_limit"};
  }
  return {ok: true};
}

/**
 * IPv6 는 /64 로 묶는다 — 가정 하나가 /64 를 통째로 받으므로 주소 하나하나를 세면 상한이 없는 것과 같다.
 */
export function ipBucket(ip: string): string {
  const v = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (!v.includes(":")) return v;
  const [head, tail = ""] = v.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = v.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
