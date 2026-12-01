/**
 * 시즌 캠페인의 미션 예산을 늘린다 — 항목마다 지금 예산의 `MULT - 1` 배를 더한다 (단가 · 1인 상한은 그대로).
 *
 * 예산은 사람 수를 정한다. 초대 보상은 피초대자의 소개 트윗이 적립돼야 나가므로 소개 트윗 예산이
 * 바닥나면 초대도 같이 멈춘다 — 항목 하나만 늘리면 안 되고 같은 배수로 늘린다.
 *
 *   cd web && eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」)
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   CAMPAIGN=1000000 MULT=10 DRY=1 npx tsx tools/topUpSeason.mts
 *
 * ⚠️ 한 항목이 RPC 노드 차이로 되돌려질 수 있다 (승인을 본 노드와 견적 노드가 다르다). 그러면 `TERMS=` 로 남은 것만
 *
 * 광고주(= 캠페인을 만든 지갑, 루트 `.env` 의 `PRIVATE_KEY`)만 부를 수 있다. NPT 가 모자라면 발행한다.
 */
import {createPublicClient, createWalletClient, encodeFunctionData, formatUnits, http, parseAbi} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {ESCROW_V2_ADDRESS, GIWA_SEPOLIA, isV2, NPT_ADDRESS} from "../lib/chain";
import abiV2 from "../lib/chain/escrowV2Abi.json" with {type: "json"};

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const CAMPAIGN = Number(process.env.CAMPAIGN ?? "1000000");
const MULT = Number(process.env.MULT ?? "10");
const DRY = !!process.env.DRY;
/* 중간에 멈췄을 때 남은 항목만 다시 — `TERMS=3,4,5` (이미 충전한 항목을 또 늘리지 않게) */
const ONLY = process.env.TERMS ? new Set(process.env.TERMS.split(",").map(Number)) : null;
if (!isV2(CAMPAIGN)) throw new Error("v2 캠페인만");
if (!Number.isInteger(MULT) || MULT < 2 || MULT > 100) throw new Error("MULT 는 2~100");

const chain = {id: GIWA_SEPOLIA.id, name: GIWA_SEPOLIA.name, nativeCurrency: GIWA_SEPOLIA.currency, rpcUrls: {default: {http: [RPC]}}} as const;
const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});

const V2 = ESCROW_V2_ADDRESS as `0x${string}`;
const c = (await pub.readContract({address: V2, abi: abiV2, functionName: "campaigns", args: [BigInt(CAMPAIGN)]})) as {brand: string; token: `0x${string}`; termCount: number};
if (c.brand.toLowerCase() !== account.address.toLowerCase()) throw new Error(`광고주가 아니다 (${c.brand})`);
const erc20 = parseAbi(["function decimals() view returns (uint8)", "function balanceOf(address) view returns (uint256)", "function mint(address,uint256)"]);
const decimals = await pub.readContract({address: c.token, abi: erc20, functionName: "decimals"});

const adds: Array<{termId: number; add: bigint}> = [];
for (let i = 0; i < Number(c.termCount); i++) {
  const t = (await pub.readContract({address: V2, abi: abiV2, functionName: "terms", args: [BigInt(CAMPAIGN), BigInt(i)]})) as {budget: bigint; unitPrice: bigint};
  if (ONLY && !ONLY.has(i)) continue;
  const add = t.budget * BigInt(MULT - 1);
  adds.push({termId: i, add});
  console.log(`항목 ${i} · 단가 ${formatUnits(t.unitPrice, decimals)} · 예산 ${formatUnits(t.budget, decimals)} → ${formatUnits(t.budget + add, decimals)}`);
}
const need = adds.reduce((s, a) => s + a.add, 0n);
console.log(`더할 합계 ${formatUnits(need, decimals)}`);
if (DRY) process.exit(0);

const have = await pub.readContract({address: c.token, abi: erc20, functionName: "balanceOf", args: [account.address]});
/* 새 NPT(NaruPoint)는 발행 함수가 없다(10억 고정) — 모자라면 멈춘다. 발행되는 테스트 토큰(KRWx · 옛 NPT)만 발행한다 */
if (have < need) {
  if (c.token.toLowerCase() === NPT_ADDRESS.toLowerCase()) throw new Error(`NPT 잔고 ${formatUnits(have, decimals)} < 필요 ${formatUnits(need, decimals)} — NPT 는 10억 고정이라 발행할 수 없다`);
  const hash = await wallet.sendTransaction({to: c.token, data: encodeFunctionData({abi: erc20, functionName: "mint", args: [account.address, need - have]})});
  await pub.waitForTransactionReceipt({hash});
  console.log(`발행 ${formatUnits(need - have, decimals)} · ${hash}`);
}

/*
 * 합계를 한 번에 승인해 둔다. 항목마다 승인하면 앞 항목이 허용량을 다 쓴 뒤 **아직 옛 허용량을 보여 주는
 * 노드**가 "충분하다" 고 답해 승인을 건너뛰고, 충전이 되돌려졌다 (2026-10-08 · 둘째 항목마다 실패).
 * 합계를 먼저 승인하면 낡은 노드도 새 노드도 남은 양이 이번 항목보다 크다.
 */
const allowanceAbi = parseAbi(["function allowance(address,address) view returns (uint256)", "function approve(address,uint256) returns (bool)"]);
const allowance = () => pub.readContract({address: c.token, abi: allowanceAbi, functionName: "allowance", args: [account.address, V2]});
if ((await allowance()) < need) {
  const hash = await wallet.writeContract({address: c.token, abi: allowanceAbi, functionName: "approve", args: [V2, need]});
  await pub.waitForTransactionReceipt({hash});
  for (let i = 0; i < 20 && (await allowance()) < need; i++) await new Promise((r) => setTimeout(r, 1500));
  console.log(`승인 ${formatUnits(need, decimals)} · ${hash}`);
}

/*
 * `topUpTerm`(화면 경로)을 쓰지 않는다 — 그 안의 승인 확인이 또 낡은 노드를 만나 위 합계 승인을 이번 항목
 * 금액으로 **덮어썼고**, 다음 항목이 0 허용량으로 되돌려졌다 (Approval 로그로 확인). 승인은 위에서 한 번만 한다.
 */
const topUpAbi = parseAbi(["function topUp(uint256 campaignId, uint256 termId, uint128 amount)"]);
for (const {termId, add} of adds) {
  const hash = await wallet.writeContract({address: V2, abi: topUpAbi, functionName: "topUp", args: [BigInt(CAMPAIGN), BigInt(termId), add]});
  const r = await pub.waitForTransactionReceipt({hash});
  console.log(r.status === "success" ? `항목 ${termId} 충전 · ${hash}` : `항목 ${termId} 실패 · ${hash}`);
  if (r.status !== "success") process.exit(1);
}
