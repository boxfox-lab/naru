/**
 * 파트너 공동 미션 캠페인을 예치한다 — 첫 사례는 HodlerStation × NARU (MISSIONS.md §파트너 공동 미션 · 2026-11-09).
 *
 * 왜 #1000024 에 붙이지 않고 따로 여나:
 * - 기간이 다르다(2달). #1000024 는 12/31 마감이고, 늘리면 NARU 미션 전체가 같이 늘어난다
 * - #1000024 는 32칸 중 27칸을 썼다. 다른 파트너(Ammora · kachi)도 같은 칸을 나눠 써야 한다
 * - "이 캠페인에서 적립한 지갑 = 파트너가 데려온 사람" 으로 바로 센다 (성공 기준: 첫 2주 참여 30명)
 *
 * **시작일 당일에 예치한다.** 공개 기간(`opensAt`)으로 미리 숨겨 둘 수 없다 — 7일 유지 보너스(`keep_post`)의
 * 기준이 되는 트윗 미션에는 기간을 걸 수 없다(`crossTermProblem`: source cannot be a scheduled mission).
 * 그래서 `START` 이전에는 DRY 만 돈다.
 *
 * 퀴즈 답은 운영 서버 비밀로 잠근다 — `QUIZ_ANSWERS`(쉼표)로 넘기고 파일에 남기지 않는다 (`newMissionCampaign.mts` 와 같다).
 *
 *   cd web && set -a && . ../.env && set +a
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   START=2026-11-16 END=2027-01-15 QUIZ_ANSWERS=… DRY=1 npx tsx tools/newPartnerCampaign.mts
 *
 * 마감은 `deadlineDays` 로 먼저 잡고 예치 뒤 `extendDeadline` 으로 END 23:59:59 KST 에 맞춘다.
 * ⚠️ 예치 뒤에는 미션 · 참여 조건 · 문구를 못 바꾼다(체인 고정). 마감은 늘리기만 된다.
 */
import {createPublicClient, createWalletClient, http, parseAbi, parseUnits} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {CHAIN_ENABLED, GIWA_SEPOLIA, NPT_ADDRESS} from "../lib/chain";
import {campaignRulesHash, extendDeadline, fundCampaign, publishCampaignMeta} from "../lib/chain/fund";
import {seasonCampaign, seasonProblem, type MissionDraft} from "../lib/core/catalog";
import {missionAccessProblem, missionHash, missionTermsProblem, tweetDraft} from "../lib/core/mission";
import {loginMessage} from "../lib/identity/signedMessages";
import {ko} from "../lib/i18n/ko";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const SITE = process.env.SITE || "https://narupay.com";
const DRY = !!process.env.DRY;
const NPT = NPT_ADDRESS as `0x${string}`;

/* ─────────────────────────── 파트너 ─────────────────────────── */

const PARTNER = {
  name: "HodlerStation",
  handle: "@hodlerstation",
  code: "NARU-HS",
};
/** 미션당 건수 — 예상 참여 20~60명(팔로워 2,096 × 1~3%)에 여유를 둔 값. 모자라면 topUp 으로 늘린다 (2026-11-09 사용자 결정) */
const SLOTS = 300;

/** `YYYY-MM-DD` → 그날 0시 KST(unix 초) */
const kstMidnight = (day: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`날짜 형식: ${day}`);
  const [y, m, d] = day.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d, -9, 0, 0) / 1000);
};
const START = kstMidnight(process.env.START ?? "");
/** END 23:59:59 KST */
const DEADLINE = kstMidnight(process.env.END ?? "") + 86_400 - 1;
const NOW = Math.floor(Date.now() / 1000);
if (DEADLINE <= START) throw new Error("END 는 START 뒤여야 한다");
if (!DRY && NOW < START) throw new Error(`시작일(${process.env.START}) 전이다 — 예치하면 바로 열린다. 그날 다시 돌릴 것 (DRY 는 된다)`);
const DAYS_LEFT = Math.floor((DEADLINE - Math.max(NOW, START)) / 86_400);

/* ─────────────────────────── 체인 ─────────────────────────── */

if (!CHAIN_ENABLED) throw new Error("NEXT_PUBLIC_ESCROW_ADDRESS 가 없다 — 사용법 참고");
if (!DRY && !process.env.PRIVATE_KEY) throw new Error("PRIVATE_KEY 가 없다 (../.env)");
/* DRY 는 키 없이도 돈다 — 화면에 찍을 주소만 필요하다 */
const account = privateKeyToAccount((process.env.PRIVATE_KEY || generatePrivateKey()) as `0x${string}`);
const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});

/** 브라우저 지갑 자리에 끼우는 껍데기 (`newMissionCampaign.mts` 와 같다) */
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

/* ─────────────────────────── 문구 ─────────────────────────── */

/*
 * 트윗 후보 — 유저가 자기 계정에 올리는 글이라 유저 목소리로, 영어로 쓴다(`DEFAULT_TWEET_TEXTS` 와 같은 사용자 결정). 두 줄 · 220자 안.
 * 읽는 사람이 무엇을 하면 되는지가 보여야 한다. 상호는 영문(NARU · HodlerStation · GIWA) — 한글로 쓰면 검색에 안 걸린다 (2026-11-09 교체)
 * 코드(NARU-HS) · 태그(@narupay_com @hodlerstation)는 초안이 붙인다(`tweetDraft`). 링크 · 수익 약속은 넣지 않는다.
 */
const TWEETS = [
  "Joined the HodlerStation × NARU mission on GIWA testnet.\nTweet, keep it up for 7 days, pass a 3-question quiz — each step earns NPT points ⛵",
  "HodlerStation and NARU opened a joint mission on GIWA testnet.\nPoints are credited on-chain the moment a mission clears. Come do it with me 👀",
  "Got my NARU member number through the HodlerStation × NARU mission.\nEvery NPT point is recorded on GIWA testnet, so anyone can check the leaderboard ⚡",
];

/* 문항은 체인 메타에 그대로 실려 번역되지 않는다 — 두 언어를 한 줄에(200자 안). 답은 알파벳 하나 */
const QUESTIONS = [
  "HodlerStation 은 어떤 서비스일까요? What is HodlerStation? A) 미션 · 리워드 플랫폼 Mission & rewards platform B) 코인 거래소 Crypto exchange C) NFT 마켓 NFT market",
  "공동 미션 보상(NPT)은 어디서 지급될까요? Where are the NPT rewards paid? A) 이메일 쿠폰 Email coupon B) GIWA 테스트넷 GIWA testnet C) 이더리움 메인넷 Ethereum mainnet",
  "공동 소개 트윗에 꼭 태그할 계정은? Which accounts must the joint tweet tag? A) @narupay_com 만 Only NARU B) @hodlerstation 만 Only HodlerStation C) 둘 다 Both",
];

async function lockQuiz(): Promise<string> {
  const answers = (process.env.QUIZ_ANSWERS ?? "").split(",").map((a) => a.trim()).filter(Boolean);
  if (answers.length !== QUESTIONS.length) throw new Error(`QUIZ_ANSWERS 는 ${QUESTIONS.length}개 (쉼표)`);
  if (DRY) return "0x" + "0".repeat(64);
  let cookie = "";
  const keep = (r: Response) => {
    const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c] as const));
    for (const c of r.headers.getSetCookie?.() ?? []) jar.set(c.split("=")[0], c.split(";")[0]);
    cookie = [...jar.values()].join("; ");
  };
  const nonceRes = await fetch(`${SITE}/api/session/nonce`);
  keep(nonceRes);
  const {nonce} = (await nonceRes.json()) as {nonce: string};
  const signature = await account.signMessage({message: loginMessage(nonce)});
  const login = await fetch(`${SITE}/api/session`, {
    method: "POST",
    headers: {"content-type": "application/json", cookie},
    body: JSON.stringify({address: account.address, signature, nonce}),
  });
  keep(login);
  if (!login.ok) throw new Error(`로그인 실패 ${login.status} ${await login.text()}`);
  const lock = await fetch(`${SITE}/api/mission/quiz-lock`, {
    method: "POST",
    headers: {"content-type": "application/json", cookie},
    body: JSON.stringify({answers}),
  });
  const body = (await lock.json()) as {status: string; answerHash?: string};
  if (body.status !== "ok" || !body.answerHash) throw new Error(`퀴즈 잠그기 실패: ${JSON.stringify(body)}`);
  return body.answerHash;
}

/* ─────────────────────────── 미션 ─────────────────────────── */

const answerHash = await lockQuiz();
const drafts: MissionDraft[] = [
  /* 0 참여 — 참여 번호 · "이 캠페인 참여자 수" 가 여기서 나온다 */ {template: "join", reward: 500, slots: SLOTS},
  /* 1 공동 소개 트윗 — 두 계정 모두 태그해야 통과(minTags 2) */ {
    template: "tweet",
    reward: 3_000,
    slots: SLOTS,
    tags: ["@narupay_com", PARTNER.handle],
    minTags: 2,
    code: PARTNER.code,
    disclosure: false /* 미션은 #ad 를 요구하지 않는다 (2026-10-29) */,
    noPromise: true,
    texts: TWEETS,
  },
  /* 2 소개 트윗 7일 유지 */ {template: "keep_post", reward: 1_000, slots: SLOTS, days: 7, source: 1},
  /* 3 퀴즈 */ {template: "quiz", reward: 500, slots: SLOTS, questions: QUESTIONS, answerHash},
];

const campaign = {
  ...seasonCampaign({
    brand: "NARU",
    about: "성과만큼 에스크로에서 나가는 광고",
    site: "https://narupay.com",
    title: `${PARTNER.name} × NARU`,
    token: {symbol: "NPT", address: NPT, decimals: 18},
    days: DAYS_LEFT,
    minFollowers: 10,
    drafts,
    copy: ko.project.admin.rule,
  }),
  why: `${PARTNER.name} 와 NARU 가 같이 여는 공동 미션이에요. 보상은 예치돼 있고 적립은 체인에 남아요.`,
  seats: SLOTS,
  status: "active" as const,
};

const problem =
  missionTermsProblem(campaign.terms) ?? missionAccessProblem(campaign.access, campaign.terms) ?? seasonProblem(campaign, drafts, NPT);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

const kst = (s: number) => new Date(s * 1000 + 9 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
console.log(`광고주   ${account.address}${process.env.PRIVATE_KEY ? "" : " (DRY 임시 키)"}`);
console.log(`캠페인   ${campaign.title} · ${kst(START)} ~ ${kst(DEADLINE)} KST (${DAYS_LEFT}일) · 팔로워 ${campaign.eligibility.minFollowers}+ X`);
for (const [i, t] of campaign.terms.entries()) {
  const m = t.mission!;
  console.log(`  ${i} ${m.template.padEnd(10)} ${t.unitPrice.toLocaleString()} NPT × ${t.maxUnits.toLocaleString()} (1인 ${t.perPerson || "무제한"}) · ${missionHash(m).slice(0, 10)}`);
  if (m.template === "tweet") {
    for (const [k] of TWEETS.entries()) {
      const draft = tweetDraft(m, null, null, k);
      console.log(`     ${draft.length}자 │ ${draft.replace(/\n/g, " ⏎ ")}`);
    }
  }
  if (m.template === "quiz") for (const q of QUESTIONS) console.log(`     ${q.length}자 │ ${q}`);
}
console.log(`예치     ${campaign.funded.toLocaleString()} NPT · rulesHash ${campaignRulesHash(campaign)}`);
if (DRY) process.exit(0);

/* NPT 는 10억 고정이라 발행할 수 없다 — 모자라면 멈춘다 */
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const need = parseUnits(String(campaign.funded), 18);
const have = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [account.address]});
if (have < need) throw new Error(`NPT 잔고 ${have / 10n ** 18n} < 예치 ${need / 10n ** 18n} — 새 NPT 는 발행 함수가 없다(10억 고정)`);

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

const ext = await extendDeadline(provider, account.address, {...campaign, onchainId: funded.onchainId}, DEADLINE);
console.log(ext.ok ? `마감 → ${kst(DEADLINE)} KST · tx ${ext.txHash}` : `⚠️ 마감 맞추기 실패: ${ext.error} — tools/extendDeadline.mts 로 다시`);
console.log(`\n#${funded.onchainId} 준비됐다 → ${SITE}/naru`);
