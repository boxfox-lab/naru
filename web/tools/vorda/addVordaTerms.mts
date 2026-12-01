/**
 * Vorda 2회차(#1000028)에 고친 항목을 붙인다 — 항목은 체인에 고정돼 고칠 수 없어서, 고친 것을 뒤에 붙이고 옛것은 내린다
 * (`RETIRED_TERMS` — 서버가 지급을 막고 화면이 숨긴다).
 *
 *   8  크리에이터 수수료 받기 — 문구에 「수수료 0% 초과로 발행」을 넣었다(Vorda 12/1). 6 을 대신한다
 *   9  Vorda 소개 글 — Vorda 토큰 링크나 스크린샷이 있어야 한다(`link_or_media`). 2 를 대신한다
 *   10 내 토큰 자랑 글 — 같은 조건. 5 를 대신한다
 *
 * 순서는 `addSeasonTerms.mts` 와 같다 — **서버 배포(RETIRED_TERMS) 먼저, 그다음 메타, 마지막에 체인.**
 * 메타 발급이 실패하면 아무것도 안 바뀐 것이고, 체인 추가가 실패하면 메타에 항목이 더 있을 뿐이다.
 *
 *   cd web && eval "$(../script/env-keychain.sh project)"
 *   DRY=1 npx tsx tools/vorda/addVordaTerms.mts     # 붙일 항목 · 예산만 찍는다 (키 없어도 된다)
 *   npx tsx tools/vorda/addVordaTerms.mts
 *   SKIP_META=1 npx tsx tools/vorda/addVordaTerms.mts   # 메타는 올라갔는데 체인 추가에서 멈췄을 때
 */
import {createPublicClient, createWalletClient, http, parseAbi, parseUnits} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../../lib/chain";
import {CHAIN_ENABLED, GIWA_SEPOLIA, isRetiredTerm} from "../../lib/chain";
import {campaignFromChain, metaVerified} from "../../lib/chain/campaignMeta";
import {addMissionTerm, publishCampaignMeta} from "../../lib/chain/fund";
import {readCampaignMetasFor, readChainCampaign} from "../../lib/chain/onchain";
import {draftToTerm} from "../../lib/core/catalog";
import {missionAccessProblem, missionHash, missionTermsProblem} from "../../lib/core/mission";
import type {Campaign} from "../../lib/core/types";
import {ko} from "../../lib/i18n/ko";
import {vordaFixDrafts} from "./campaign.mjs";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const DRY = !!process.env.DRY;
const CAMPAIGN = 1_000_028;
/** 처음 예치한 항목 수 — 이 수일 때만 붙인다(두 번 돌려도 두 번 안 붙는다) */
const BASE_TERMS = 8;
/** 붙이는 항목이 대신하는 옛 항목 — 서버에 먼저 내려가 있어야 한다 */
const REPLACES = [6, 2, 5];
const PROJECT_WALLET = "0x27369b9F11645107A656681B0e2Af0031541Cd7d";

if (!CHAIN_ENABLED) throw new Error("NEXT_PUBLIC_ESCROW_ADDRESS 가 없다");
if (!DRY && !process.env.PRIVATE_KEY) throw new Error('PRIVATE_KEY 가 없다 — eval "$(../script/env-keychain.sh project)"');
const account = privateKeyToAccount((process.env.PRIVATE_KEY || generatePrivateKey()) as `0x${string}`);
if (!DRY && account.address.toLowerCase() !== PROJECT_WALLET.toLowerCase()) throw new Error(`프로젝트 지갑 키가 아니다: ${account.address}`);
for (const t of REPLACES) if (!isRetiredTerm(CAMPAIGN, t)) throw new Error(`항목 ${t} 이 RETIRED_TERMS 에 없다 — 서버부터 배포한다`);

const chain = {id: GIWA_SEPOLIA.id, name: GIWA_SEPOLIA.name, nativeCurrency: GIWA_SEPOLIA.currency, rpcUrls: {default: {http: [RPC]}}} as const;
const pub = createPublicClient({chain, transport: http(RPC, {timeout: 60_000})});
const wallet = createWalletClient({account, chain, transport: http(RPC, {timeout: 60_000})});

/** 브라우저 지갑 자리에 끼우는 껍데기 (`newVordaMission.mts` 와 같다) */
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

const onchain = await readChainCampaign(CAMPAIGN);
if (!onchain) throw new Error(`#${CAMPAIGN} 를 못 읽었다`);
if (onchain.brand.toLowerCase() !== PROJECT_WALLET.toLowerCase()) throw new Error(`광고주가 프로젝트 지갑이 아니다: ${onchain.brand}`);
/* 나중에 낸 것이 이긴다 — 체인 해시와 맞는 것 중 마지막 */
const meta = (await readCampaignMetasFor(onchain))?.filter((m) => metaVerified(m, onchain)).at(-1);
if (!meta) throw new Error(`#${CAMPAIGN} 의 맞는 메타가 없다`);

const base: Campaign = {...campaignFromChain(onchain, meta), tokenAddress: meta.tokenAddress};
const fixes = vordaFixDrafts();
const additions = fixes.map((d, i) => draftToTerm(d, BASE_TERMS + i, ko.project.admin.rule));
/* 처음 8개는 체인 그대로, 뒤에 붙일 것 — 이미 체인에 붙은 것은 해시가 같아야 하고 남은 것만 붙인다(중간에 멈췄을 때 이어 붙인다) */
const done = onchain.terms.length - BASE_TERMS;
if (done < 0 || done > additions.length) throw new Error(`체인 항목이 ${onchain.terms.length}개다 — ${BASE_TERMS}~${BASE_TERMS + additions.length}개일 때만 돈다`);
for (let i = 0; i < done; i++) {
  if (onchain.terms[BASE_TERMS + i].briefHash.toLowerCase() !== missionHash(additions[i].mission!).toLowerCase()) throw new Error(`체인의 항목 ${BASE_TERMS + i} 이 지금 초안과 다르다`);
}
if (done === additions.length) {
  console.log(`#${CAMPAIGN} 에 이미 다 붙어 있다`);
  process.exit(0);
}
const kept = {...base, terms: [...base.terms.slice(0, BASE_TERMS), ...additions.slice(0, done)]};
const all = [...base.terms.slice(0, BASE_TERMS), ...additions];
const problem = missionTermsProblem(all) ?? missionAccessProblem(kept.access, all);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);
/* 메타는 체인과 달리 원본(`meta.terms`)을 본다 — `campaignFromChain` 은 체인 항목 수만큼만 만든다 */
const metaHasFixes = meta.terms.length >= BASE_TERMS + additions.length;
if (metaHasFixes) {
  for (const [i, t] of additions.entries()) {
    const m = meta.terms[BASE_TERMS + i].mission;
    if (!m || missionHash(m) !== missionHash(t.mission!)) throw new Error(`올라간 메타의 항목 ${BASE_TERMS + i} 이 지금 초안과 다르다 — 메타를 다시 올린다(SKIP_META 없이)`);
  }
}
if (metaHasFixes && !process.env.SKIP_META) throw new Error("메타에 이미 붙인 항목이 있다 — SKIP_META=1 로 체인만 붙인다");
if (!metaHasFixes && process.env.SKIP_META) throw new Error("메타에 붙일 항목이 없다 — SKIP_META 없이 돌린다");

console.log(`광고주  ${account.address}`);
console.log(`캠페인  #${CAMPAIGN} ${kept.title}`);
for (const [i, t] of all.entries()) {
  const tag = i >= BASE_TERMS + done ? "＋" : isRetiredTerm(CAMPAIGN, i) ? "－" : " ";
  console.log(`${tag} ${i} ${t.mission!.params.title ?? t.mission!.template} · ${t.unitPrice} × ${t.maxUnits} · ${missionHash(t.mission!).slice(0, 10)}`);
}
const need = additions.slice(done).reduce((s, t) => s + t.budget, 0);
console.log(`예치    ${need.toLocaleString()} NPT`);
if (DRY) process.exit(0);

/* NPT 는 발행량 고정이다 — 모자라면 멈춘다 */
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const have = await pub.readContract({address: kept.tokenAddress as `0x${string}`, abi: erc20, functionName: "balanceOf", args: [account.address]});
if (have < parseUnits(String(need), 18)) throw new Error(`프로젝트 지갑 NPT 가 모자라다`);

if (process.env.SKIP_META) {
  console.log("메타    건너뜀 (SKIP_META)");
} else {
  const published = await publishCampaignMeta(provider, account.address, {...kept, terms: all}, CAMPAIGN);
  if (published.error) throw new Error(`메타 발급 실패 (체인은 안 바뀌었다): ${published.error}`);
  console.log(`메타    tx ${published.txHash}`);
}

let current = kept;
for (const term of additions.slice(done)) {
  const r = await addMissionTerm(provider, account.address, current, term);
  if (!r.ok) throw new Error(`항목 ${current.terms.length} 추가 실패: ${r.error} — 메타는 이미 올라가 있다. 잠시 뒤 SKIP_META=1 로 다시(붙은 것은 건너뛴다)`);
  console.log(`항목 ${current.terms.length} 추가 · tx ${r.txHash}`);
  current = {...current, terms: [...current.terms, term]};
  /* 뒤처진 노드가 방금 붙인 항목을 아직 못 보면 다음 추가가 STALE_TERMS 로 떨어진다 — 체인 항목 수가 따라올 때까지 기다린다 */
  for (let i = 0; i < 20 && (await readChainCampaign(CAMPAIGN))?.terms.length !== current.terms.length; i++) await new Promise((r) => setTimeout(r, 3_000));
}
console.log(`\n#${CAMPAIGN} 에 고친 항목을 붙였다 → /naru`);
