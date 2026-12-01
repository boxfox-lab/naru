/**
 * NARU 시즌 캠페인을 예치한다 — 미션 캠페인 (MISSIONS.md · PROJECT-PAGES.md M3).
 *
 * **에스크로 v2** 에 예치한다 (`fundCampaign` · ESCROW-V2.md) — 증명이 들어오면 적립, 받는 사람이 받기.
 *
 * 미션 다섯으로 시작한다. 판정기가 있는 것만 넣는다 (`MISSION_TEMPLATES`):
 *   0 참여 보상 · 1 소개 트윗 · 2 친구 초대(1 기준, 1인 상한 없음) · 3 게시 유지 7일(1 기준)
 *   4 친구 유지 보너스(3 기준 — 초대한 친구가 유지 보너스를 받으면) — 초대 정책 MISSIONS.md M5
 * 텔레그램 가입(M4)은 `TG_CHAT` 을 주면 붙는다. 주간 트윗은 `addTerm` 으로 붙인다.
 *
 * 정산 토큰은 NPT 다. 누구나 발행할 수 있는 토큰이라(`MockToken.mint`) 모자라면 여기서 발행한다 —
 * 그래서 순위는 잔고가 아니라 지급 기록으로 센다 (USECASES.md F8). 총량 무제한은 사용자 결정이다.
 *
 * 실행 (루트 `.env` 의 `PRIVATE_KEY` 가 광고주 = `/naru` 의 소유 지갑이다):
 *
 *   cd web && eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」)
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   SEASON_DAYS=28 DRY=1 npx tsx tools/newSeasonCampaign.mts
 *
 * `DRY=1` 이면 검사와 요약만 찍는다. ⚠️ 마감 · 참여 조건 · 항목은 예치 뒤 못 바꾼다 (`addTerm` 으로 더할 수만 있다).
 */
import {createPublicClient, createWalletClient, encodeFunctionData, http, parseAbi, parseUnits} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {GIWA_SEPOLIA} from "../lib/chain";
import {campaignRulesHash, fundCampaign, publishCampaignMeta} from "../lib/chain/fund";
import {missionAccessProblem, missionHash, missionTermsProblem} from "../lib/core/mission";
import type {Campaign, Mission, Term, TermKind} from "../lib/core/types";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const DRY = !!process.env.DRY;
const NPT = "0x00B127084a80E4762037ACdc17ccC61F6E075b7B" as const;
const SEASON_DAYS = Number(process.env.SEASON_DAYS ?? "28");
if (!Number.isSafeInteger(SEASON_DAYS) || SEASON_DAYS < 7 || SEASON_DAYS > 60) throw new Error("SEASON_DAYS 는 7~60");

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;
const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});

/** 브라우저 지갑 자리에 끼우는 껍데기 (`newCampaign.mts` 와 같다) */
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

/* ─────────────────────────── 미션 ─────────────────────────── */

const CODE = "NARU-S1";
const INTRO: Mission = {
  template: "tweet",
  params: {code: CODE},
  rules: [
    {id: "m1", kind: "must", text: "@narupay_com 태그", check: "mentions_any", params: {handles: ["@narupay_com"], min: 1}},
    {id: "m2", kind: "must", text: `본문 앞 세 줄 안에 코드 ${CODE}`, check: "code_in_head"},
    {id: "m3", kind: "must", text: "광고 표기(#ad 또는 #광고)", check: "ad_disclosure"},
    {id: "m4", kind: "forbid", text: "포인트가 나중에 무엇이 된다는 약속 금지", check: "no_return_promise"},
  ],
};

function term(id: string, kind: TermKind, mission: Mission, unitPrice: number, units: number, perPerson = 1): Term {
  return {
    id,
    kind,
    label: id,
    unitLabel: "건",
    schema: "naru.post.v1",
    source: "",
    trust: mission.template === "join" ? "top" : "high",
    live: true,
    unitPrice,
    maxUnits: units,
    requirePreApproval: false,
    retentionDays: 0,
    budget: unitPrice * units,
    spent: 0,
    perPerson,
    mission,
  };
}

const terms: Term[] = [
  term("join", "post", {template: "join", params: {}, rules: []}, 100, 300),
  term("intro", "post", INTRO, 500, 300),
  /* 1인 상한 없음(0) · 단가 고정 — 초대할 수 있는 친구 수를 막지 않는다 (MISSIONS.md M5) */
  term("referral", "referral", {template: "referral", params: {source: 1}, rules: []}, 500, 400, 0),
  term("keep", "post", {template: "keep_post", params: {source: 1, days: 7}, rules: []}, 300, 300),
  term("referral_keep", "referral", {template: "referral", params: {source: 3}, rules: []}, 100, 300, 0),
];

/*
 * 텔레그램 그룹 가입 (M4). `TG_CHAT` 을 주면 붙인다 — 봇이 그 그룹에 들어가 있어야 판정된다.
 * 비공개 그룹의 숫자 id 는 `tools/telegramChats.mts` 로 찾는다. `TG_URL` 은 참여자에게 보여 줄 초대 링크.
 */
const TG_CHAT = (process.env.TG_CHAT ?? "").trim();
if (TG_CHAT) {
  const params: Mission["params"] = {chat: TG_CHAT};
  if (process.env.TG_URL) params.url = process.env.TG_URL.trim();
  terms.push(term("telegram", "post", {template: "telegram_join", params, rules: []}, 200, 300));
}

const campaign: Campaign = {
  id: "cmp_naru_s1",
  goalId: "launch",
  brand: "NARU",
  title: "NARU 시즌 1",
  product: "NARU",
  about: "성과만큼 에스크로에서 나가는 광고",
  site: "https://narupay.com",
  why: "NARU 를 써 보고 알려 주는 사람을 모읍니다. 보상은 예치돼 있고 지급은 체인에 남아요.",
  token: "NPT",
  tokenAddress: NPT,
  tokenDecimals: 18,
  tokenRate: 1,
  seats: 300,
  deadlineDays: SEASON_DAYS,
  /* 게시 유지 7일을 마감 직전 글도 받을 수 있게 유예를 그보다 길게 */
  claimGraceDays: 14,
  disputeWindowDays: 3,
  access: "reputation",
  eligibility: {minTemp: 0, minFollowers: 10, category: "", platform: "X"},
  allowlist: [],
  terms,
  rules: [],
  briefHash: "0x",
  discountCode: CODE,
  status: "active",
  funded: terms.reduce((s, t) => s + t.budget, 0),
  released: 0,
  createdAt: Date.now(),
};

const problem = missionTermsProblem(terms) ?? missionAccessProblem(campaign.access, terms);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

console.log(`광고주   ${account.address}`);
console.log(`캠페인   ${campaign.title} · ${SEASON_DAYS}일 · 팔로워 ${campaign.eligibility.minFollowers}+ X`);
for (const [i, t] of terms.entries()) {
  console.log(`  ${i} ${t.mission!.template.padEnd(13)} ${t.unitPrice} NPT × ${t.maxUnits} (1인 ${t.perPerson || "무제한"}) · ${missionHash(t.mission!)}`);
}
console.log(`예치     ${campaign.funded.toLocaleString()} NPT · rulesHash ${campaignRulesHash(campaign)}`);
if (DRY) process.exit(0);

/* NPT 가 모자라면 발행한다 */
const erc20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function mint(address to, uint256 amount)",
]);
const need = parseUnits(String(campaign.funded), 18);
const have = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [account.address]});
if (have < need) {
  const hash = await wallet.sendTransaction({
    to: NPT,
    data: encodeFunctionData({abi: erc20, functionName: "mint", args: [account.address, need - have]}),
  });
  await pub.waitForTransactionReceipt({hash});
  console.log(`NPT 발행 ${(need - have) / 10n ** 18n} · tx ${hash}`);
}

const funded = await fundCampaign(provider, account.address, campaign);
if (!funded.onChain || funded.onchainId === undefined) {
  console.error("예치 실패:", funded.error ?? "온체인으로 나가지 않았습니다");
  process.exit(1);
}
console.log(`예치 완료 · 캠페인 #${funded.onchainId} · tx ${funded.txHash}`);

const meta = await publishCampaignMeta(provider, account.address, campaign, funded.onchainId, funded.decimals);
if (meta.error) {
  console.error(`정보 공개 실패: ${meta.error} — 미션이 메타에 없으면 판정되지 않는다. 다시 시도할 것`);
  process.exit(1);
}
console.log(`정보 공개 완료 · tx ${meta.txHash}`);
console.log(`\n#${funded.onchainId} 준비됐다 → /naru`);
