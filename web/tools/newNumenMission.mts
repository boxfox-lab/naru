/**
 * Numen Cash × NARU 파트너 공동 미션을 예치한다 (설정은 `tools/numen/campaign.mts` · MISSIONS.md §파트너 공동 미션).
 * Vorda(`newVordaMission.mts`)와 같은 길이고 퀴즈가 없다. 시작(12-14 18:00 KST) 전에 예치해 둔다 — 그 전엔 섹션이 안 뜨고 지급도 막힌다.
 *
 *   cd web && eval "$(../script/env-keychain.sh project)"
 *   export NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA
 *   DRY=1 npx tsx tools/newNumenMission.mts     # 미션 · 문구 · 예산만 찍는다 (키 없어도 된다)
 *   npx tsx tools/newNumenMission.mts           # 예치 → 메타 공개 → 마감을 12-27 23:59:59 KST 로
 *   RESUME=<캠페인 번호> npx tsx tools/newNumenMission.mts   # 예치는 됐는데 메타 · 마감에서 멈췄을 때 — 다시 예치하지 않는다
 *
 * ⚠️ 예치 뒤에는 미션 · 참여 조건 · 문구를 못 바꾼다(체인 고정). 마감은 늘리기만 된다.
 */
import {createPublicClient, createWalletClient, formatEther, http, parseAbi, parseUnits} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {CHAIN_ENABLED, GIWA_SEPOLIA, NPT_ADDRESS} from "../lib/chain";
import {campaignRulesHash, extendDeadline, fundCampaign, publishCampaignMeta} from "../lib/chain/fund";
import {seasonCampaign, seasonProblem} from "../lib/core/catalog";
import {missionAccessProblem, missionHash, missionTermsProblem, tweetDraft} from "../lib/core/mission";
import {ko} from "../lib/i18n/ko";
import {BRAND_INFO, CLOSES_AT, OPENS_AT, SLOTS, numenDrafts} from "./numen/campaign.mjs";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const SITE = process.env.SITE || "https://narupay.com";
const DRY = !!process.env.DRY;
const NPT = NPT_ADDRESS as `0x${string}`;
/** 프로젝트 지갑 — 다른 키로 예치하면 `/naru` 에 안 딸려 온다 (`projectBrands`) */
const PROJECT_WALLET = "0x27369b9F11645107A656681B0e2Af0031541Cd7d";

const NOW = Math.floor(Date.now() / 1000);
if (NOW >= CLOSES_AT) throw new Error("이미 마감이 지났다");
/* 예치 때는 일수로 잡고(`deadlineDays`) 예치 뒤 `extendDeadline` 으로 정확히 맞춘다 — 늘리기만 되므로 내림 */
const DAYS_LEFT = Math.floor((CLOSES_AT - NOW) / 86_400);

if (!CHAIN_ENABLED) throw new Error("NEXT_PUBLIC_ESCROW_ADDRESS 가 없다 (web/.env.example 값)");
if (!DRY && !process.env.PRIVATE_KEY) throw new Error('PRIVATE_KEY 가 없다 — eval "$(../script/env-keychain.sh project)"');
const account = privateKeyToAccount((process.env.PRIVATE_KEY || generatePrivateKey()) as `0x${string}`);
if (!DRY && account.address.toLowerCase() !== PROJECT_WALLET.toLowerCase()) throw new Error(`프로젝트 지갑 키가 아니다: ${account.address}`);

const chain = {id: GIWA_SEPOLIA.id, name: GIWA_SEPOLIA.name, nativeCurrency: GIWA_SEPOLIA.currency, rpcUrls: {default: {http: [RPC]}}} as const;
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});

/** 브라우저 지갑 자리에 끼우는 껍데기 (`newMissionCampaign.mts` 와 같다) */
const provider: EthereumProvider = {
  async request({method, params}) {
    if (method === "eth_call") {
      const [call] = params as [{to: `0x${string}`; data: `0x${string}`}];
      return (await pub.call({to: call.to, data: call.data})).data ?? "0x";
    }
    if (method === "eth_sendTransaction") {
      const [tx] = params as [{to: `0x${string}`; data: `0x${string}`}];
      return wallet.sendTransaction({to: tx.to, data: tx.data});
    }
    if (method === "eth_getTransactionReceipt") {
      try {
        const r = await pub.getTransactionReceipt({hash: (params as [`0x${string}`])[0]});
        return {status: r.status === "success" ? "0x1" : "0x0"};
      } catch {
        return null;
      }
    }
    throw new Error(`지원하지 않는 메서드: ${method}`);
  },
};

const drafts = numenDrafts();
const campaign = {
  ...seasonCampaign({
    brand: BRAND_INFO.brand,
    about: BRAND_INFO.about,
    site: BRAND_INFO.site,
    title: BRAND_INFO.title,
    token: {symbol: "NPT", address: NPT, decimals: 18},
    days: DAYS_LEFT,
    minFollowers: 10,
    drafts,
    copy: ko.project.admin.rule,
  }),
  why: BRAND_INFO.why,
  seats: SLOTS,
  status: "active" as const,
};
const problem = missionTermsProblem(campaign.terms) ?? missionAccessProblem(campaign.access, campaign.terms) ?? seasonProblem(campaign, drafts, NPT);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

const kst = (s: number) => new Date(s * 1000 + 9 * 3_600_000).toISOString().slice(0, 19).replace("T", " ");
console.log(`광고주   ${account.address}${process.env.PRIVATE_KEY ? "" : " (DRY 임시 키)"}`);
console.log(`캠페인   ${campaign.title} · 미션 공개 ${kst(OPENS_AT)} ~ ${kst(CLOSES_AT)} KST · 예치 마감 ${DAYS_LEFT}일 뒤 → 예치 후 ${kst(CLOSES_AT)} 로 · 팔로워 ${campaign.eligibility.minFollowers}+ X`);
for (const [i, t] of campaign.terms.entries()) {
  const m = t.mission!;
  console.log(`  ${i} ${m.template.padEnd(10)} ${t.unitPrice.toLocaleString()} NPT × ${t.maxUnits} (1인 ${t.perPerson}) · ${missionHash(m).slice(0, 10)} · ${JSON.stringify(m.params).slice(0, 160)}`);
  if (m.template === "tweet") {
    for (const [k] of ((m.params.texts as string[] | undefined) ?? []).entries()) {
      const draft = tweetDraft(m, null, null, k, "https://narupay.com/naru?ref=yourhandle");
      console.log(`     ${draft.length}자 │ ${draft.replace(/\n/g, " ⏎ ")}`);
    }
  }
}
console.log(`예치     ${campaign.funded.toLocaleString()} NPT · rulesHash ${campaignRulesHash(campaign)}`);

const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const need = parseUnits(String(campaign.funded), 18);
const have = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [account.address]});
const eth = await pub.getBalance({address: account.address});
console.log(`잔고     NPT ${(have / 10n ** 18n).toLocaleString()} · ETH ${formatEther(eth)}`);
if (DRY) process.exit(0);
/* NPT 는 10억 고정이라 발행할 수 없다 — 모자라면 멈춘다 */
if (have < need) throw new Error(`NPT 잔고 ${have / 10n ** 18n} < 예치 ${need / 10n ** 18n}`);

/*
 * 이어 하기 — 그냥 다시 돌리면 같은 예산을 한 번 더 예치한다. 예치가 된 뒤 멈췄으면 RESUME=<번호> 로 메타 · 마감만 한다.
 * 그 캠페인의 광고주 · 항목 수가 지금 설정과 같은지 보고 나서다
 */
const RESUME = Number(process.env.RESUME ?? "");
let funded: {onchainId: number; txHash?: string; decimals?: number};
if (process.env.RESUME) {
  if (!Number.isSafeInteger(RESUME) || RESUME < 1_000_000) throw new Error("RESUME=<v2 캠페인 번호>");
  const {readChainCampaign} = await import("../lib/chain/onchain");
  const prev = await readChainCampaign(RESUME);
  if (!prev || prev.brand.toLowerCase() !== account.address.toLowerCase() || prev.terms.length !== campaign.terms.length)
    throw new Error(`#${RESUME} 는 이 지갑 · 이 설정(항목 ${campaign.terms.length}개)의 캠페인이 아니다`);
  funded = {onchainId: RESUME};
  console.log(`이어 하기 · #${RESUME} (예치 건너뜀)`);
} else {
  const f = await fundCampaign(provider, account.address, campaign);
  if (!f.onChain || f.onchainId === undefined) {
    console.error("예치 실패:", f.error ?? "온체인으로 나가지 않았습니다");
    process.exit(1);
  }
  funded = {onchainId: f.onchainId, txHash: f.txHash, decimals: f.decimals};
  console.log(`예치 완료 · 캠페인 #${f.onchainId} · tx ${f.txHash}`);
}

const meta = await publishCampaignMeta(provider, account.address, campaign, funded.onchainId, funded.decimals ?? 18);
if (meta.error) {
  console.error(`정보 공개 실패: ${meta.error} — 미션이 메타에 없으면 판정되지 않는다. RESUME=${funded.onchainId} 로 다시 (그냥 다시 돌리면 또 예치한다)`);
  process.exit(1);
}
console.log(`정보 공개 완료 · tx ${meta.txHash}`);

const ext = await extendDeadline(provider, account.address, {...campaign, onchainId: funded.onchainId}, CLOSES_AT);
console.log(ext.ok ? `마감 → ${kst(CLOSES_AT)} KST · tx ${ext.txHash}` : `⚠️ 마감 맞추기 실패: ${ext.error} — tools/extendDeadline.mts 로 다시`);
console.log(`\n#${funded.onchainId} 준비됐다 → ${SITE}/naru (12-14 18:00 KST 에 섹션이 뜬다 — partnerPages.ts 에 이 번호를 넣을 것)`);
