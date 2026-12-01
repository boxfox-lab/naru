/**
 * 프로젝트 지갑 → 광고주(0xaCAc…dCF2)로 NPT·mKRW·ETH 를 필요한 만큼만 보낸다 (DEPLOY.md 「키」).
 *
 * 진행 중 캠페인(#1000000~4 · #1000020~25)은 2026-12-01 `migrateBrand` 로 노출된 옛 키 0x0E26 에서 0xaCAc 로 넘어왔다.
 * 미션을 붙이고 충전하는 건 이 광고주 키로만 된다. 예치 도구(addWeeklyMissions · topUpSeason 등)는 광고주 잔고가
 * 모자라면 멈추므로, 돌리기 직전에 이걸로 모자란 만큼만 채운다. 광고주에 넉넉히 쌓아 두지 말 것.
 *
 *   cd web && eval "$(../script/env-keychain.sh project)"
 *   TOKEN=NPT AMOUNT=500000 DRY=1 npx tsx tools/fundBrand.mts   # 무엇을 보낼지만
 *   TOKEN=NPT AMOUNT=500000 npx tsx tools/fundBrand.mts         # 서명 한 번
 *   TOKEN=ETH AMOUNT=0.001 npx tsx tools/fundBrand.mts          # 가스
 *
 * `AMOUNT` 은 사람이 읽는 단위(소수 가능). 받는 쪽은 광고주 0xaCAc(기본 · `TO=daily` 도 같은 곳) 또는 `TO=legacy`(옛 0x0E26, v1 회수용) 둘뿐이다 — 다른 데로 보내는 도구가 아니다.
 */
import {createPublicClient, createWalletClient, encodeFunctionData, formatUnits, http, parseAbi, parseUnits} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {GIWA_SEPOLIA} from "../lib/chain";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
/** 받는 쪽은 이 둘뿐이다 — 기본은 이관받은 광고주 0xaCAc(키체인 naru:project-wallet-next, `daily` 는 옛 이름), `legacy` 는 옛 0x0E26 */
const BRANDS = {brand: "0xaCAc15ce971D48012c26aCbDF2ae62DD8446dCF2", daily: "0xaCAc15ce971D48012c26aCbDF2ae62DD8446dCF2", legacy: "0x0E260345BAACF04437775dD407DD63e05772f4a1"} as const;
const TO = (process.env.TO ?? "brand") as keyof typeof BRANDS;
if (!BRANDS[TO]) throw new Error("TO 는 brand · legacy 중 하나");
const BRAND = BRANDS[TO];
const PROJECT = "0x27369b9F11645107A656681B0e2Af0031541Cd7d" as const;
const TOKENS: Record<string, `0x${string}`> = {
  NPT: "0x0Fb37512EB43FAC134b2c0a0F9ec36D278F9b19A",
  MKRW: "0xdB2d41665926CE5Ca1E6d6F6e912Bbc4461F9F3f",
};
const TOKEN = (process.env.TOKEN ?? "").toUpperCase();
const AMOUNT = process.env.AMOUNT ?? "";
const DRY = !!process.env.DRY;
if (!AMOUNT) throw new Error("AMOUNT 가 없다");
if (TOKEN !== "ETH" && !TOKENS[TOKEN]) throw new Error("TOKEN 은 NPT · MKRW · ETH 중 하나");

const chain = {id: GIWA_SEPOLIA.id, name: GIWA_SEPOLIA.name, nativeCurrency: GIWA_SEPOLIA.currency, rpcUrls: {default: {http: [RPC]}}} as const;
const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
if (account.address !== PROJECT) throw new Error(`프로젝트 지갑 키가 아니다 (${account.address}) — eval "$(../script/env-keychain.sh project)"`);
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function decimals() view returns (uint8)", "function transfer(address,uint256) returns (bool)"]);

let hash: `0x${string}` | undefined;
if (TOKEN === "ETH") {
  const value = parseUnits(AMOUNT, 18);
  const have = await pub.getBalance({address: PROJECT});
  console.log(`ETH ${AMOUNT} → ${TO} ${BRAND} (프로젝트 지갑 잔고 ${formatUnits(have, 18)})`);
  if (value > have) throw new Error("프로젝트 지갑 ETH 가 모자라다");
  if (!DRY) hash = await wallet.sendTransaction({to: BRAND, value});
} else {
  const token = TOKENS[TOKEN];
  const decimals = await pub.readContract({address: token, abi: erc20, functionName: "decimals"});
  const value = parseUnits(AMOUNT, decimals);
  const [have, brandHave] = await Promise.all([
    pub.readContract({address: token, abi: erc20, functionName: "balanceOf", args: [PROJECT]}),
    pub.readContract({address: token, abi: erc20, functionName: "balanceOf", args: [BRAND]}),
  ]);
  console.log(`${TOKEN} ${AMOUNT} → ${TO} ${BRAND} (프로젝트 지갑 ${formatUnits(have, decimals)} · 받는 쪽 지금 ${formatUnits(brandHave, decimals)})`);
  if (value > have) throw new Error(`프로젝트 지갑 ${TOKEN} 이 모자라다`);
  if (!DRY) hash = await wallet.sendTransaction({to: token, data: encodeFunctionData({abi: erc20, functionName: "transfer", args: [BRAND, value]})});
}
if (DRY) console.log("DRY — 보내지 않았다");
else {
  const r = await pub.waitForTransactionReceipt({hash: hash!});
  console.log(r.status, hash);
  if (r.status !== "success") process.exit(1);
}
