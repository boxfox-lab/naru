/**
 * 「NARU 데일리」 — X 연결 없이 지갑만으로 하는 출석 · 연속 보너스 · 퀴즈 캠페인 (2026-11-02 사용자 결정).
 *
 * 왜 따로 두나: #1000024 는 참여 조건이 X 팔로워 10+ 라서 X 를 안 묶은 사람은 출석 체크도 못 했다.
 * 조건(`eligibility`)은 예치 때 체인에 고정돼 바꿀 수 없다 — 그래서 조건 없는 캠페인을 하나 더 예치하고,
 * #1000024 의 같은 세 미션(6 · 7 · 8)은 `RETIRED_TERMS` 로 내린다 (두 번 받지 않게).
 *
 * ⚠️ 감수한 것: 지갑만 바꿔 매일 받아 가는 것을 막을 장치가 없다. 그래서 예산을 작게 잡고(아래 자리 수), 소진되면 끝이다.
 *
 * 쓰는 법은 `newMissionCampaign.mts` 와 같다 (환경변수 · 퀴즈 답 QUIZ_ANSWERS · DRY=1).
 */
import {createPublicClient, createWalletClient, http, parseAbi, parseUnits} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {CHAIN_ENABLED, GIWA_SEPOLIA, NPT_ADDRESS} from "../lib/chain";
import {campaignRulesHash, extendDeadline, fundCampaign, publishCampaignMeta} from "../lib/chain/fund";
import {seasonCampaign, seasonProblem, type MissionDraft} from "../lib/core/catalog";
import {missionAccessProblem, missionHash, missionTermsProblem} from "../lib/core/mission";
import {loginMessage} from "../lib/identity/signedMessages";
import {ko} from "../lib/i18n/ko";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const SITE = process.env.SITE || "https://narupay.com";
const DRY = !!process.env.DRY;
/* 새 NPT(NaruPoint, 10억 고정 · 발행 함수 없음) — 2026-10-29 */
const NPT = NPT_ADDRESS as `0x${string}`;
/** 2026-12-31 23:59:59 KST */
const DEADLINE = Math.floor(Date.UTC(2026, 11, 31, 14, 59, 59) / 1000);
const DAYS_LEFT = Math.floor((DEADLINE - Date.now() / 1000) / 86400);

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

/* ─────────────────────────── 퀴즈 ─────────────────────────── */

/* 문항은 체인 메타에 그대로 실려 번역되지 않는다 — 두 언어를 한 줄에 쓴다(200자 안). 답은 알파벳 하나라 표기 차이로 틀리지 않는다 */
const QUESTIONS = [
  "NARU 보상은 언제 나가나요? When does NARU pay? A) 글만 올리면 Just posting B) 성과가 확인된 만큼 As results are verified C) 광고주 마음대로 Advertiser's call",
  "내 적립 기록은 어디에 남나요? Where is my earning record? A) NARU 서버 Our server B) 스프레드시트 Spreadsheet C) 블록체인 On-chain",
  "NARU 는 어느 체인에서 돌아가나요? Which chain does NARU run on? A) GIWA B) Solana C) Bitcoin",
];

async function lockQuiz(): Promise<string> {
  const answers = (process.env.QUIZ_ANSWERS ?? "").split(",").map((a) => a.trim()).filter(Boolean);
  if (answers.length !== QUESTIONS.length) throw new Error(`QUIZ_ANSWERS 는 ${QUESTIONS.length}개 (쉼표)`);
  if (DRY) return "0x" + "0".repeat(64);
  /* 쿠키 하나로 nonce → 로그인 → 잠그기. nonce 는 서버가 기억하는 1회용이다 */
  let cookie = "";
  const keep = (r: Response) => {
    const set = r.headers.getSetCookie?.() ?? [];
    const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c] as const));
    for (const c of set) jar.set(c.split("=")[0], c.split(";")[0]);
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
  const body = (await lock.json()) as {status: string; answerHash?: string; code?: string};
  if (body.status !== "ok" || !body.answerHash) throw new Error(`퀴즈 잠그기 실패: ${JSON.stringify(body)}`);
  return body.answerHash;
}

/* ─────────────────────────── 미션 ─────────────────────────── */

if (!CHAIN_ENABLED) throw new Error("NEXT_PUBLIC_ESCROW_ADDRESS 가 없다 — 사용법 참고");
const answerHash = await lockQuiz();
const drafts: MissionDraft[] = [
  /* 0 */ {template: "daily_checkin", reward: 100, slots: 50_000, days: DAYS_LEFT, dailyCap: 0},
  /* 1 */ {template: "daily_streak", reward: 500, slots: 5_000, days: 7, source: 0, perPerson: Math.floor(DAYS_LEFT / 7)},
  /* 2 */ {template: "quiz", reward: 500, slots: 5_000, questions: QUESTIONS, answerHash},
];

const campaign = {
  ...seasonCampaign({
    brand: "NARU",
    about: "성과만큼 에스크로에서 나가는 광고",
    site: "https://narupay.com",
    title: "NARU 데일리",
    token: {symbol: "NPT", address: NPT, decimals: 18},
    days: DAYS_LEFT,
    minFollowers: 0,
    drafts,
    copy: ko.project.admin.rule,
  }),
  why: "지갑만 있으면 바로 할 수 있는 출석 체크와 퀴즈예요. 보상은 예치돼 있고 적립은 체인에 남아요.",
  /* 조건 없음 — X 를 묶지 않아도 참여된다 (seasonCampaign 은 X 를 건다) */
  eligibility: {minTemp: 0, minFollowers: 0, category: "", platform: ""},
  seats: 5_000,
  status: "active" as const,
};

const problem =
  missionTermsProblem(campaign.terms) ?? missionAccessProblem(campaign.access, campaign.terms) ?? seasonProblem(campaign, drafts, NPT);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

console.log(`광고주   ${account.address}`);
console.log(`캠페인   ${campaign.title} · ${DAYS_LEFT}일 → 마감 ${new Date(DEADLINE * 1000).toISOString()} · 조건 없음`);
for (const [i, t] of campaign.terms.entries()) {
  console.log(`  ${i} ${t.mission!.template.padEnd(14)} ${t.unitPrice.toLocaleString()} NPT × ${t.maxUnits.toLocaleString()} (1인 ${t.perPerson || "무제한"}) · ${missionHash(t.mission!)}`);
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
console.log(ext.ok ? `마감 → 12/31 23:59:59 KST · tx ${ext.txHash}` : `⚠️ 마감 맞추기 실패: ${ext.error} — tools/extendDeadline.mts 로 다시`);
console.log(`\n#${funded.onchainId} 준비됐다 → ${SITE}/naru`);
