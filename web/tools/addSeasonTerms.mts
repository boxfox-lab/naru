/**
 * 시즌 1(#15)에 초대 항목 둘을 붙인다 — 초대 정책 변경 (MISSIONS.md M5 · 2026-10-08).
 *
 *   5 친구 초대 (무제한)   500 NPT · 1인 상한 없음 · 기준 1(소개 트윗)
 *   6 친구 유지 보너스      100 NPT · 1인 상한 없음 · 기준 3(게시 유지)
 *
 * 2번 초대 항목은 1인 상한 10 이 체인에 고정돼 있어 못 고친다. 같은 단가의 무제한 항목을 뒤에 붙이면
 * 지급은 2번부터 채우고(`payReferral`) 화면은 둘을 한 카드로 묶는다 (`referralGroup`).
 *
 * 순서는 관리 화면과 같다 — **메타 먼저, 체인 나중** (`pages/app/p/[slug].tsx` · M5 리뷰 H1).
 * 메타 발급이 실패하면 아무것도 안 바뀐 것이고, 체인 추가가 실패하면 메타에 항목이 더 있을 뿐이다.
 *
 *   cd web && eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」)
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   NEXT_PUBLIC_SOCIAL_SCHEMA_UID=0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df \
 *   DRY=1 npx tsx tools/addSeasonTerms.mts
 *
 * ⚠️ `NEXT_PUBLIC_SOCIAL_SCHEMA_UID` 가 없으면 항목의 `schema` 가 비어 `addTerm` 직전에 멈춘다
 * (`must start with 0x`). 메타는 이미 올라간 뒤다 — `SKIP_META=1` 로 다시 돌리면 메타를 건너뛴다.
 */
import {createPublicClient, createWalletClient, encodeFunctionData, http, parseAbi, parseUnits} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {GIWA_SEPOLIA} from "../lib/chain";
import {campaignFromChain, metaVerified} from "../lib/chain/campaignMeta";
import {addMissionTerm, publishCampaignMeta} from "../lib/chain/fund";
import {readCampaignMetasFor, readChainCampaign} from "../lib/chain/onchain";
import {draftToTerm} from "../lib/core/catalog";
import {missionAccessProblem, missionHash, missionTermsProblem} from "../lib/core/mission";
import type {Campaign} from "../lib/core/types";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const DRY = !!process.env.DRY;
const CAMPAIGN = Number(process.env.CAMPAIGN ?? "15");

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;
const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});

/** 브라우저 지갑 자리에 끼우는 껍데기 (`newSeasonCampaign.mts` 와 같다) */
const provider: EthereumProvider = {
  async request({method, params}) {
    if (method === "eth_call") {
      const [call] = params as [{to: `0x${string}`; data: `0x${string}`}];
      const {data} = await pub.call({to: call.to, data: call.data});
      return data ?? "0x";
    }
    if (method === "eth_sendTransaction") {
      const [tx] = params as [{to: `0x${string}`; data: `0x${string}`}];
      return wallet.sendTransaction({to: tx.to, data: tx.data});
    }
    if (method === "eth_getTransactionReceipt") {
      const [hash] = params as [`0x${string}`];
      try {
        const r = await pub.getTransactionReceipt({hash});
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
const metas = await readCampaignMetasFor(onchain);
/* 나중에 낸 것이 이긴다 — 체인 해시와 맞는 것 중 마지막 */
const meta = metas?.filter((m) => metaVerified(m, onchain)).at(-1);
if (!meta) throw new Error(`#${CAMPAIGN} 의 맞는 메타가 없다`);
if (onchain.brand.toLowerCase() !== account.address.toLowerCase()) throw new Error(`광고주(${onchain.brand})의 키가 아니다`);

const base: Campaign = {...campaignFromChain(onchain, meta), tokenAddress: meta.tokenAddress};
if (base.terms.length !== 5) throw new Error(`항목이 ${base.terms.length}개다 — 5개(0~4)일 때만 붙인다. 이미 붙였나?`);
const intro = base.terms[1]?.mission?.template;
const keep = base.terms[3]?.mission?.template;
if (intro !== "tweet" || keep !== "keep_post") throw new Error(`기준 항목이 예상과 다르다: 1=${intro} 3=${keep}`);

const NO_COPY = {tags: () => "", code: () => "", disclosure: "", noPromise: "", reply: () => "", quote: () => "", engage: () => ""};
const additions = [
  draftToTerm({template: "referral", reward: 500, slots: 200, source: 1}, 5, NO_COPY),
  draftToTerm({template: "referral", reward: 100, slots: 300, source: 3}, 6, NO_COPY),
];
const all = [...base.terms, ...additions];
const problem = missionTermsProblem(all) ?? missionAccessProblem(base.access, all);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

console.log(`광고주  ${account.address}`);
console.log(`캠페인  #${CAMPAIGN} ${base.title} · 토큰 ${base.token} ${base.tokenAddress}`);
for (const [i, t] of all.entries()) {
  const tag = i >= base.terms.length ? "＋" : " ";
  console.log(`${tag} ${i} ${t.mission!.template.padEnd(13)} ${t.unitPrice} × ${t.maxUnits} · 1인 ${t.perPerson || "무제한"} · 기준 ${t.mission!.params.source ?? "-"} · ${missionHash(t.mission!).slice(0, 10)}`);
}
const need = additions.reduce((s, t) => s + t.budget, 0);
console.log(`예치    ${need.toLocaleString()} NPT`);
if (DRY) process.exit(0);

/* NPT 가 모자라면 발행한다 — 누구나 발행할 수 있는 테스트 토큰이다 (`newSeasonCampaign.mts`) */
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function mint(address to, uint256 amount)"]);
const token = base.tokenAddress as `0x${string}`;
const want = parseUnits(String(need), 18);
const have = await pub.readContract({address: token, abi: erc20, functionName: "balanceOf", args: [account.address]});
if (have < want) {
  const hash = await wallet.sendTransaction({to: token, data: encodeFunctionData({abi: erc20, functionName: "mint", args: [account.address, want - have]})});
  await pub.waitForTransactionReceipt({hash});
  console.log(`NPT 발행 · tx ${hash}`);
}

if (!/^0x[0-9a-fA-F]{64}$/.test(process.env.NEXT_PUBLIC_SOCIAL_SCHEMA_UID ?? "")) throw new Error("NEXT_PUBLIC_SOCIAL_SCHEMA_UID 가 필요하다");
if (process.env.SKIP_META) {
  console.log("메타    건너뜀 (SKIP_META)");
} else {
  const published = await publishCampaignMeta(provider, account.address, {...base, terms: all}, CAMPAIGN);
  if (published.error) throw new Error(`메타 발급 실패 (체인은 안 바뀌었다): ${published.error}`);
  console.log(`메타    tx ${published.txHash}`);
}

let current = base;
for (const term of additions) {
  const r = await addMissionTerm(provider, account.address, current, term);
  if (!r.ok) throw new Error(`항목 ${current.terms.length} 추가 실패: ${r.error} — 메타는 이미 올라가 있다. 남은 항목은 관리 화면이나 addMissionTerm 으로 직접 붙인다 (이 도구는 5개일 때만 돈다)`);
  console.log(`항목 ${current.terms.length} 추가 · tx ${r.txHash}`);
  current = {...current, terms: [...current.terms, term]};
}
console.log(`\n#${CAMPAIGN} 에 초대 항목 둘을 붙였다 → /naru`);
