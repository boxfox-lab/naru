/**
 * v2 캠페인의 마감을 늦춘다 (`extendDeadline` · v2 2.1.0 · MISSION-GAPS.md C1). 관리 화면 `마감 늘리기` 와 같은 일을 키로 한다.
 *
 *   cd web && eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」)
 *   CAMPAIGN=1000000 UNTIL=2026-11-26 DRY=1 npx tsx tools/extendDeadline.mts   # 무엇이 바뀌는지만
 *   CAMPAIGN=1000000 UNTIL=2026-11-26 npx tsx tools/extendDeadline.mts         # 서명 한 번
 *
 * `UNTIL` 은 그날 한국 시간 23:59:59 로 잡는다. `DAYS=14` 처럼 지금 마감에서 며칠 늘릴지로도 줄 수 있다.
 * 광고주(캠페인을 예치한 지갑, 루트 `.env` 의 `PRIVATE_KEY`)만 부를 수 있다. 늦추기만 되고 끝난 캠페인은 못 살린다.
 * ⚠️ 되돌릴 수 없다 — 다시 당길 수 없다. 회수 가능 시점(마감 + 유예)도 같이 늦어진다.
 */
import {createPublicClient, createWalletClient, http, parseAbi} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {ESCROW_V2_ADDRESS, GIWA_SEPOLIA, isV2} from "../lib/chain";
import abiV2 from "../lib/chain/escrowV2Abi.json" with {type: "json"};

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const CAMPAIGN = Number(process.env.CAMPAIGN ?? "1000000");
const DRY = !!process.env.DRY;
if (!isV2(CAMPAIGN)) throw new Error("v2 캠페인만 늘릴 수 있다 (v1 에는 함수가 없다)");

const chain = {id: GIWA_SEPOLIA.id, name: GIWA_SEPOLIA.name, nativeCurrency: GIWA_SEPOLIA.currency, rpcUrls: {default: {http: [RPC]}}} as const;
const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});
const V2 = ESCROW_V2_ADDRESS as `0x${string}`;

const version = await pub.readContract({address: V2, abi: abiV2, functionName: "VERSION"});
if (version === "2.0.0") throw new Error("구현이 아직 2.0.0 이다 — extendDeadline 이 없다 (DEPLOY.md §2.1.0)");

const c = (await pub.readContract({address: V2, abi: abiV2, functionName: "campaigns", args: [BigInt(CAMPAIGN)]})) as {brand: string; deadline: bigint; claimGrace: number};
if (c.brand.toLowerCase() !== account.address.toLowerCase()) throw new Error(`광고주가 아니다 (${c.brand})`);
const now = Math.floor(Date.now() / 1000);
const current = Number(c.deadline);
if (current <= now) throw new Error("이미 마감됐다 — 끝난 캠페인은 못 늘린다");

const kst = (sec: number) => new Date(sec * 1000).toLocaleString("ko-KR", {timeZone: "Asia/Seoul"});
let next: number;
if (process.env.UNTIL) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(process.env.UNTIL)) throw new Error("UNTIL 은 YYYY-MM-DD");
  next = Math.floor(Date.parse(`${process.env.UNTIL}T23:59:59+09:00`) / 1000);
} else if (process.env.DAYS) {
  const days = Number(process.env.DAYS);
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error("DAYS 는 1~365");
  next = current + days * 86_400;
} else throw new Error("UNTIL=YYYY-MM-DD 또는 DAYS=n 이 필요하다");
if (!(next > current)) throw new Error(`새 마감(${kst(next)})이 지금 마감(${kst(current)})보다 늦어야 한다`);

console.log(`#${CAMPAIGN} 마감 ${kst(current)} → ${kst(next)} (+${((next - current) / 86_400).toFixed(1)}일)`);
console.log(`회수 가능 ${kst(current + Number(c.claimGrace))} → ${kst(next + Number(c.claimGrace))}`);
if (DRY) process.exit(0);

const hash = await wallet.writeContract({address: V2, abi: parseAbi(["function extendDeadline(uint256,uint64)"]), functionName: "extendDeadline", args: [BigInt(CAMPAIGN), BigInt(next)]});
const r = await pub.waitForTransactionReceipt({hash});
console.log(`${r.status} · ${hash}`);
const after = (await pub.readContract({address: V2, abi: abiV2, functionName: "campaigns", args: [BigInt(CAMPAIGN)]})) as {deadline: bigint};
console.log(`체인의 마감: ${kst(Number(after.deadline))}`);
