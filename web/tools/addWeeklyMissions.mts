/**
 * 「NARU 미션」(v2 #1000023)에 주간 미션 9주 치를 한꺼번에 붙인다 (MISSIONS.md §개편 · 주간 새 미션).
 *
 * 봇이 매주 올리지 않는다. 미리 붙이고 `opensAt` · `closesAt`(체인에 고정)으로 그 주 월요일 0시에 열려
 * 일요일 23:59:59 에 닫힌다. 공개 전에는 화면에 안 나온다. 홀수 주는 문구를 미리 채운 트윗, 짝수 주는 퀴즈 —
 * 창작 부담을 없앤다(2026-10-29 사용자 결정).
 *
 * 순서는 관리 화면과 같다 — **메타 먼저, 체인 나중** (`addSeasonTerms.mts`).
 * 퀴즈 답은 운영 서버 비밀로 잠근다 — 주마다 `QUIZ_W2` · `QUIZ_W4` · `QUIZ_W6` · `QUIZ_W8` 에 쉼표로(파일에 안 남긴다).
 *
 *   cd web && set -a && . ../.env && set +a
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   QUIZ_W2=… QUIZ_W4=… QUIZ_W6=… QUIZ_W8=… DRY=1 npx tsx tools/addWeeklyMissions.mts
 */
import {createPublicClient, createWalletClient, encodeFunctionData, http, parseAbi, parseUnits} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {CHAIN_ENABLED, GIWA_SEPOLIA} from "../lib/chain";
import {campaignFromChain, metaVerified} from "../lib/chain/campaignMeta";
import {addMissionTerm, publishCampaignMeta} from "../lib/chain/fund";
import {readCampaignMetasFor, readChainCampaign} from "../lib/chain/onchain";
import {draftToTerm, type MissionDraft} from "../lib/core/catalog";
import {kstWeekWindow, missionAccessProblem, missionHash, missionTermsProblem, tweetDraft} from "../lib/core/mission";
import type {Campaign} from "../lib/core/types";
import {loginMessage} from "../lib/identity/signedMessages";
import {ko} from "../lib/i18n/ko";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const SITE = process.env.SITE || "https://narupay.com";
const DRY = !!process.env.DRY;
const CAMPAIGN = 1_000_023;
/** 이 캠페인에 원래 있던 항목 수 — 다르면 이미 붙였거나 누가 손댄 것이다 */
const BASE_TERMS = 9;
const REWARD = 1_500;
const SLOTS = 2_000;
/** 첫 주 월요일 2026-11-02 0시 KST */
const FIRST_MONDAY = Date.UTC(2026, 10, 1, 15, 0, 0);

if (!CHAIN_ENABLED) throw new Error("NEXT_PUBLIC_ESCROW_ADDRESS 가 없다 — 사용법 참고");

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;
const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});

const provider: EthereumProvider = {
  async request({method, params}) {
    if (method === "eth_call") {
      const [call] = params as [{to: `0x${string}`; data: `0x${string}`}];
      const {data} = await pub.call({to: call.to, data: call.data});
      return data ?? "0x";
    }
    if (method === "eth_sendTransaction") {
      const [tx] = params as [{to: `0x${string}`; data: `0x${string}`}];
      const hash = await wallet.sendTransaction({to: tx.to, data: tx.data});
      return hash;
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

/* ─────────────────────────── 9주 ─────────────────────────── */

type Week = {tweet: string[]} | {quiz: string[]; env: string};

/* 본문은 두 줄 · 220자 안. 코드 · @narupay_com · #ad 는 초안이 붙인다 (`tweetDraft`) */
const WEEKS: Week[] = [
  /* W1 11/2 */ {
    tweet: [
      "GIWA에서 미션 하면 NPT가 바로 체인에 적립되는 NARU 해 보는 중. 매일 체크인만 해도 쌓인다 👀",
      "성과가 확인된 만큼만 에스크로에서 나가는 광고 프로토콜 NARU. 미션 몇 개 해 봤는데 적립이 바로 온체인에 찍힌다",
      "Trying NARU on GIWA — missions pay out on-chain as soon as they're verified.",
    ],
  },
  /* W2 11/9 */ {
    env: "QUIZ_W2",
    quiz: [
      "NARU 체크인 날짜는 언제 바뀌나요? When does the check-in day change? A) UTC 정오 Noon UTC B) 한국 시간 0시 Midnight KST C) 매주 월요일 Every Monday",
      "연속 출석 보너스는 며칠 연속마다? Streak bonus every how many days? A) 7일 7 days B) 3일 3 days C) 30일 30 days",
      "NARU 순위는 무엇으로 세나요? What does the NARU ranking count? A) 지갑 잔고 Wallet balance B) 팔로워 수 Followers C) 체인 적립 기록 On-chain rewards",
    ],
  },
  /* W3 11/16 */ {
    tweet: [
      "NARU 7일 연속 체크인하면 보너스. 이번 주 순위는 월요일마다 새로 센다",
      "NARU 미션 하는 중. 몇 번째 멤버인지도 체인 기록으로 남는다",
      "NARU's weekly leaderboard resets every Monday. Late joiners can still top the week.",
    ],
  },
  /* W4 11/23 */ {
    env: "QUIZ_W4",
    quiz: [
      "광고주 예산은 먼저 어디로 가나요? Where does an advertiser's budget go first? A) 에스크로 컨트랙트 Escrow contract B) 크리에이터 지갑 Creator wallet C) NARU 계좌 NARU's bank",
      "친구 초대 보상은 언제 적립되나요? When is the invite reward earned? A) 친구가 가입하면 Friend signs up B) 매주 자동 Weekly C) 친구 소개 글이 확인되면 Friend's post verified",
      "게시 유지 보너스는 글이 며칠 남아 있어야 하나요? How long must the post stay up? A) 1일 1 day B) 7일 7 days C) 30일 30 days",
    ],
  },
  /* W5 11/30 */ {
    tweet: [
      "NARU 미션 같이 하자. 친구가 소개 글을 올리면 초대한 사람도 적립된다",
      "가입만 하면 주는 초대 보상이 아니라, 친구가 실제로 글을 올렸을 때 적립되는 구조. NARU",
      "Invite rewards on NARU count only when your friend actually posts.",
    ],
  },
  /* W6 12/7 */ {
    env: "QUIZ_W6",
    quiz: [
      "GIWA 는 어떤 체인인가요? What kind of chain is GIWA? A) 이더리움 레이어2 Ethereum L2 B) 비트코인 사이드체인 Bitcoin sidechain C) 독자 레이어1 Standalone L1",
      "NARU 가 지금 돌아가는 네트워크는? Which network is NARU on now? A) Solana Devnet B) BNB Testnet C) GIWA Sepolia",
      "NARU 적립 증명은 무엇으로 남나요? How is a NARU reward proven? A) 이메일 Email B) PDF 영수증 PDF receipt C) EAS 어테스테이션 EAS attestation",
    ],
  },
  /* W7 12/14 */ {
    tweet: [
      "광고비가 먼저 에스크로에 예치되고, 성과가 확인된 만큼만 나간다. NARU의 구조",
      "NARU 적립은 서버 숫자가 아니라 GIWA 체인 기록. 누구나 다시 계산할 수 있다",
      "On NARU, ad budgets sit in escrow and pay out only for verified results.",
    ],
  },
  /* W8 12/21 */ {
    env: "QUIZ_W8",
    quiz: [
      "적립된 NPT 는 어떻게 받나요? How do you claim earned NPT? A) 고객센터 신청 Support ticket B) 받을 수 없음 You can't C) 서명 한 번 One signature",
      "받을 때 가스는 누가 내나요? Who pays gas when claiming? A) 내가 You B) NARU 가 대신 NARU does C) 광고주 The advertiser",
      "캠페인이 끝나면 이미 적립된 NPT 는? After a campaign ends, earned NPT is? A) 그대로 받을 수 있다 Still claimable B) 사라진다 Gone C) 절반만 Half",
    ],
  },
  /* W9 12/28 */ {
    tweet: [
      "올해 GIWA에서 해 본 것 중 하나: NARU 미션. 내년에도 이어 간다",
      "연말에도 NARU 체크인 이어 가는 중. 적립 내역은 전부 체인에 남아 있다",
      "Wrapping up the year with NARU missions on GIWA. Every reward is on-chain.",
    ],
  },
];

/* ─────────────────────────── 퀴즈 잠금 ─────────────────────────── */

let cookie = "";
async function login(): Promise<void> {
  const keep = (r: Response) => {
    const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c] as const));
    for (const c of r.headers.getSetCookie?.() ?? []) jar.set(c.split("=")[0], c.split(";")[0]);
    cookie = [...jar.values()].join("; ");
  };
  const n = await fetch(`${SITE}/api/session/nonce`);
  keep(n);
  const {nonce} = (await n.json()) as {nonce: string};
  const signature = await account.signMessage({message: loginMessage(nonce)});
  const r = await fetch(`${SITE}/api/session`, {method: "POST", headers: {"content-type": "application/json", cookie}, body: JSON.stringify({address: account.address, signature, nonce})});
  keep(r);
  if (!r.ok) throw new Error(`로그인 실패 ${r.status}`);
}
async function lock(env: string, count: number): Promise<string> {
  const answers = (process.env[env] ?? "").split(",").map((a) => a.trim()).filter(Boolean);
  if (answers.length !== count) throw new Error(`${env} 는 ${count}개 (쉼표)`);
  if (DRY) return "0x" + "0".repeat(64);
  if (!cookie) await login();
  const r = await fetch(`${SITE}/api/mission/quiz-lock`, {method: "POST", headers: {"content-type": "application/json", cookie}, body: JSON.stringify({answers})});
  const body = (await r.json()) as {status: string; answerHash?: string};
  if (body.status !== "ok" || !body.answerHash) throw new Error(`${env} 잠그기 실패: ${JSON.stringify(body)}`);
  return body.answerHash;
}

/* ─────────────────────────── 캠페인 ─────────────────────────── */

const onchain = await readChainCampaign(CAMPAIGN);
if (!onchain) throw new Error(`#${CAMPAIGN} 를 못 읽었다`);
const metas = await readCampaignMetasFor(onchain);
const meta = metas?.filter((m) => metaVerified(m, onchain)).at(-1);
if (!meta) throw new Error(`#${CAMPAIGN} 의 맞는 메타가 없다`);
if (onchain.brand.toLowerCase() !== account.address.toLowerCase()) throw new Error(`광고주(${onchain.brand})의 키가 아니다`);
const base: Campaign = {...campaignFromChain(onchain, meta), tokenAddress: meta.tokenAddress};
if (base.terms.length !== BASE_TERMS) throw new Error(`항목이 ${base.terms.length}개다 — ${BASE_TERMS}개일 때만 붙인다. 이미 붙였나?`);
const deadline = Math.floor(onchain.deadline);

const drafts: MissionDraft[] = [];
for (const [i, w] of WEEKS.entries()) {
  const win = kstWeekWindow(FIRST_MONDAY, i);
  const opensAt = win.opensAt;
  /* 마지막 주는 캠페인 마감(12/31)에서 끝난다 */
  const closesAt = Math.min(win.closesAt, deadline);
  if ("tweet" in w) {
    drafts.push({
      template: "tweet",
      reward: REWARD,
      slots: SLOTS,
      tags: ["@narupay_com"],
      minTags: 1,
      code: `NARU-W${i + 1}`,
      disclosure: true,
      noPromise: true,
      texts: w.tweet,
      opensAt,
      closesAt,
    });
  } else {
    drafts.push({template: "quiz", reward: REWARD, slots: SLOTS, questions: w.quiz, answerHash: await lock(w.env, w.quiz.length), opensAt, closesAt});
  }
}

const additions = drafts.map((d, i) => draftToTerm(d, BASE_TERMS + i, ko.project.admin.rule));
const all = [...base.terms, ...additions];
const problem = missionTermsProblem(all) ?? missionAccessProblem(base.access, all);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

const kst = (s: number) => new Date(s * 1000 + 9 * 3_600_000).toISOString().slice(5, 16).replace("T", " ");
console.log(`캠페인  #${CAMPAIGN} ${base.title} · 마감 ${kst(deadline)} KST`);
for (const [i, t] of additions.entries()) {
  const m = t.mission!;
  console.log(`＋ ${BASE_TERMS + i} W${i + 1} ${m.template.padEnd(5)} ${kst(m.params.opensAt as number)} ~ ${kst(m.params.closesAt as number)} · ${t.unitPrice} × ${t.maxUnits} · ${missionHash(m).slice(0, 10)}`);
  if (m.template === "tweet") {
    for (const text of m.params.texts as string[]) {
      const draft = tweetDraft({...m, params: {...m.params, texts: [text]}}, "abcdefghijklmno", null);
      console.log(`     ${draft.length}자 │ ${draft.replace(/\n/g, " ⏎ ")}`);
    }
  }
}
const need = additions.reduce((s, t) => s + t.budget, 0);
console.log(`추가 예치 ${need.toLocaleString()} NPT`);
if (DRY) process.exit(0);

const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function mint(address to, uint256 amount)"]);
const token = base.tokenAddress as `0x${string}`;
const want = parseUnits(String(need), 18);
const have = await pub.readContract({address: token, abi: erc20, functionName: "balanceOf", args: [account.address]});
if (have < want) {
  const hash = await wallet.sendTransaction({to: token, data: encodeFunctionData({abi: erc20, functionName: "mint", args: [account.address, want - have]})});
  await pub.waitForTransactionReceipt({hash});
  console.log(`NPT 발행 · tx ${hash}`);
}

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
  if (!r.ok) throw new Error(`항목 ${current.terms.length} 추가 실패: ${r.error} — 메타는 이미 올라가 있다. 남은 항목은 SKIP_META=1 로 다시 (BASE_TERMS 를 맞춰서)`);
  console.log(`항목 ${current.terms.length} 추가 · tx ${r.txHash}`);
  current = {...current, terms: [...current.terms, term]};
}
console.log(`\n#${CAMPAIGN} 에 주간 미션 ${additions.length}개를 붙였다 → ${SITE}/naru`);
