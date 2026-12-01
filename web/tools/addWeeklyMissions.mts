/**
 * 「NARU 미션」 v2 캠페인(`CAMPAIGN`)에 주간 미션 9주 치를 한꺼번에 붙인다 (MISSIONS.md §개편 · 주간 새 미션).
 *
 * 봇이 매주 올리지 않는다. 미리 붙이고 `opensAt` · `closesAt`(체인에 고정)으로 그 주 월요일 0시에 열려
 * 일요일 23:59:59 에 닫힌다. 공개 전에는 화면에 안 나온다. 홀수 주는 문구를 미리 채운 트윗, 짝수 주는 퀴즈 —
 * 창작 부담을 없앤다(2026-10-29 사용자 결정).
 *
 * 순서는 관리 화면과 같다 — **메타 먼저, 체인 나중** (`addSeasonTerms.mts`).
 * 퀴즈 답은 운영 서버 비밀로 잠근다 — 주마다 `QUIZ_W2` · `QUIZ_W4` · `QUIZ_W6` · `QUIZ_W8` 에 쉼표로(파일에 안 남긴다).
 *
 *   cd web && eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」)
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   CAMPAIGN=<번호> QUIZ_W2=… QUIZ_W4=… QUIZ_W6=… QUIZ_W8=… DRY=1 npx tsx tools/addWeeklyMissions.mts
 */
import {createPublicClient, createWalletClient, http, parseAbi, parseUnits} from "viem";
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
/* 붙일 캠페인 — 2026-10-29 #1000023(옛 NPT)에 처음 붙였고, 새 NPT 캠페인으로 다시 예치하면 그 번호를 준다 */
const CAMPAIGN = Number(process.env.CAMPAIGN ?? "");
if (!Number.isSafeInteger(CAMPAIGN) || CAMPAIGN < 1_000_000) throw new Error("CAMPAIGN=<v2 캠페인 번호> 가 필요하다");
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
/* 퀴즈 문항도 Gemini(Pro)가 주마다 따로 다듬었다 — 정답 위치 · 사실관계는 고정하고 표현만 (2026-10-29) */

/*
 * 본문은 두 줄 · 220자 안. 코드 · @narupay_com · #ad 는 초안이 붙인다 (`tweetDraft`).
 * 유저가 자기 계정에 올리는 글이라 유저 목소리로 쓴다 — Gemini(Pro)가 주마다 따로 쓰고 사실과 다른 것을 걸렀다 (2026-10-29).
 * 트윗에 초대 링크는 안 붙는다 — "링크 타고 와" 류는 쓰지 않는다
 */
const WEEKS: Week[] = [
  /* W1 11/2 */ {
    tweet: [
      "나루 출석체크 미션 완료. 처음 적립하니까 내 참여 번호도 바로 나오네. 이번 주는 일단 7일 연속 출석부터 채워봐야지.",
      "업비트 기와 체인 테스트넷 써보는 중. 나루에서 미션 깨고 포인트 받는 과정이 지갑 서명 한 번으로 끝나서 편하네 ⚡",
      "First week of NARU missions done. Weekly leaderboard resets on Monday KST, so just getting the daily check-ins out of the way ⏰",
    ],
  },
  /* W2 11/9 */ {
    env: "QUIZ_W2",
    quiz: [
      "하루 한 번 NARU 체크인, 기준 시간은 언제일까요? When does the daily check-in reset? A) UTC 정오 12 PM UTC B) 한국 시간 자정 Midnight KST C) 매주 월요일 Every Monday",
      "꾸준히 출석하면 받는 보너스! 며칠 연속으로 찍어야 할까요? How many days in a row do you need for a streak bonus? A) 7일 7 days B) 3일 3 days C) 30일 30 days",
      "내 NARU 랭킹을 올리려면 뭐가 필요할까요? What actually counts for your NARU ranking? A) 지갑 잔고 Wallet balance B) 팔로워 수 Followers C) 온체인 적립 기록 On-chain rewards",
    ],
  },
  /* W3 11/16 */ {
    tweet: [
      "나루 미션 깨고 NPT 모으는 중.\n주간 랭킹 매주 리셋이라 늦게 시작해도 순위 노려볼 만함 👀",
      "기와 테스트넷 나루 미션 딸깍 완료.\n7일 연속 출석 보너스 받으려고 매일 누르는 중",
      "Just finished my NARU missions for today.\nKeeping up the 7-day streak for those extra NPT points 🫡",
    ],
  },
  /* W4 11/23 */ {
    env: "QUIZ_W4",
    quiz: [
      "광고주가 쏜 예산, 제일 먼저 어디에 안전하게 보관될까요? Where is the advertiser's budget stored first? A) 에스크로 컨트랙트 Escrow smart contract B) 크리에이터 지갑 Creator's wallet C) 나루 재단 계좌 NARU's bank account",
      "친구 초대 보상은 언제쯤 적립될까요? When exactly do you get the invite reward? A) 친구가 가입하자마자 As soon as they sign up B) 매주 정해진 요일에 Every week automatically C) 친구의 소개 글이 확인될 때 When their post is verified",
      "보너스를 받으려면 작성한 글을 며칠 동안 유지해야 할까요? How long must your post stay up for the bonus? A) 하루면 충분 1 day B) 딱 일주일 7 days C) 한 달 내내 30 days",
    ],
  },
  /* W5 11/30 */ {
    tweet: [
      "기와 테스트넷에 있는 나루에서 포인트 모으는 중. 가입하고 첫 트윗 하나 남기면 같이 포인트 받는데, 할 사람?",
      "나루 미션 출석체크 같이 돌릴 분 구함🙋‍♂️ 그냥 가입만 하면 안 되고 글 하나 써야 미션 인정됨.",
      "Anyone doing NARU points? Sign up and drop a tweet to complete the invite mission. Let's stack points together🤝",
    ],
  },
  /* W6 12/7 */ {
    env: "QUIZ_W6",
    quiz: [
      "GIWA 체인의 정체는 무엇일까요? What exactly is the GIWA chain? A) 이더리움 레이어2 Ethereum L2 B) 비트코인 사이드체인 Bitcoin sidechain C) 독자 레이어1 Standalone L1",
      "NARU는 지금 어느 네트워크에서 쌩쌩 돌아가고 있을까요? Which network is NARU running on right now? A) 솔라나 데브넷 Solana Devnet B) BNB 테스트넷 BNB Testnet C) GIWA 테스트넷 GIWA Sepolia",
      "미션 완료! 내 NARU 포인트 적립은 무엇으로 증명될까요? How is your NARU reward proven? A) 이메일 안내 Email B) PDF 영수증 PDF receipt C) EAS 어테스테이션 EAS attestation",
    ],
  },
  /* W7 12/14 */ {
    tweet: [
      "NPT 포인트 적립이 그냥 서버 DB 쪼가리가 아니라 온체인에 남는 거였네. 나중에 말 바꿀 일은 없겠다.",
      "광고비 에스크로에 먼저 박아두고 시작하는 거 신선하네. 성과 나온 만큼만 가져가는 구조라 깔끔한 듯.",
      "Locking ad budgets in an escrow contract first makes so much sense. You only get paid for actual performance.",
    ],
  },
  /* W8 12/21 */ {
    env: "QUIZ_W8",
    quiz: [
      "열심히 모은 NPT는 어떻게 받을까요? How do you claim your earned NPT? A) 고객센터에 문의 Email support B) 테스트넷이라 수령 불가 Not claimable on testnet C) 지갑 서명 한 번으로 쓱! Just one wallet signature",
      "NPT를 받을 때 발생하는 가스비는 누가 낼까요? Who pays the gas fee for claiming? A) 내 지갑의 이더리움 My ETH B) NARU가 쿨하게 대납 NARU covers it C) 미션을 만든 광고주 The ad sponsor",
      "캠페인이 끝난 뒤, 안 찾아간 NPT는 어떻게 될까요? What happens to unclaimed NPT after a campaign ends? A) 언제든 그대로 수령 가능 Fully claimable anytime B) 즉시 영구 소각 Burned permanently C) 절반만 Only half",
    ],
  },
  /* W9 12/28 */ {
    tweet: [
      "올해 마지막 주도 나루 출석체크로 마무리. 내 번호 계속 들고 가본다 🫡",
      "다들 연말 잘 보내십쇼. 저는 오늘도 트잭 찍고 포인트 쌓고 자러 갑니다 🏃",
      "Wrapping up the year but the daily check-in routine doesn't stop. Still repping my original member number 🤝",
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
/*
 * 이어 붙이기 — 메타는 이미 올라갔는데 체인 추가가 중간에 멈춘 경우 (2026-10-29 실제로 13번째에서 멈췄다).
 * 다시 돌리면 퀴즈 답을 새로 잠가 해시가 바뀐다 → 이미 올린 메타 · 붙은 항목과 어긋나 판정이 안 된다.
 * 그래서 메타에 실린 답 해시를 그대로 쓰고, 다시 만든 미션 해시가 메타 · 체인과 같은지 확인한 뒤 남은 것만 붙인다
 */
const RESUME = base.terms.length > BASE_TERMS;
if (RESUME && meta.terms.length !== BASE_TERMS + WEEKS.length) throw new Error(`이어 붙이기인데 메타 항목이 ${meta.terms.length}개다`);
if (!RESUME && base.terms.length !== BASE_TERMS) throw new Error(`항목이 ${base.terms.length}개다 — ${BASE_TERMS}개일 때만 붙인다`);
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
      disclosure: false /* 미션은 #ad 를 요구하지 않는다 (2026-10-29). #1000024 는 true 로 예치됐고 서버가 무시한다 — enforcedRules */,
      noPromise: true,
      texts: w.tweet,
      opensAt,
      closesAt,
    });
  } else {
    drafts.push({template: "quiz", reward: REWARD, slots: SLOTS, questions: w.quiz, answerHash: RESUME ? String(meta.terms[BASE_TERMS + i].mission?.params.answerHash ?? "") : await lock(w.env, w.quiz.length), opensAt, closesAt});
  }
}

const additions = drafts.map((d, i) => draftToTerm(d, BASE_TERMS + i, ko.project.admin.rule));
if (RESUME) {
  for (const [i, t] of additions.entries()) {
    const want = meta.terms[BASE_TERMS + i].mission;
    if (!want || missionHash(t.mission!) !== missionHash(want)) throw new Error(`W${i + 1}: 다시 만든 미션이 메타와 다르다 — 이어 붙이면 판정이 안 된다`);
    const onchainTerm = onchain.terms[BASE_TERMS + i];
    if (onchainTerm && onchainTerm.briefHash.toLowerCase() !== missionHash(want).toLowerCase()) throw new Error(`W${i + 1}: 체인에 붙은 항목 해시가 메타와 다르다`);
  }
  console.log(`이어 붙이기 — 체인 ${base.terms.length}개 · 메타 ${meta.terms.length}개, 해시 일치 확인`);
}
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
const need = additions.slice(base.terms.length - BASE_TERMS).reduce((s, t) => s + t.budget, 0);
console.log(`추가 예치 ${need.toLocaleString()} NPT`);
if (DRY) process.exit(0);

/* 새 NPT 는 10억 고정이라 발행할 수 없다 — 모자라면 멈춘다 */
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const token = base.tokenAddress as `0x${string}`;
const want = parseUnits(String(need), 18);
const have = await pub.readContract({address: token, abi: erc20, functionName: "balanceOf", args: [account.address]});
if (have < want) throw new Error(`잔고 ${have / 10n ** 18n} < 필요 ${want / 10n ** 18n} — NPT 는 발행 함수가 없다(10억 고정)`);

if (process.env.SKIP_META || RESUME) {
  console.log("메타    건너뜀 (SKIP_META)");
} else {
  const published = await publishCampaignMeta(provider, account.address, {...base, terms: all}, CAMPAIGN);
  if (published.error) throw new Error(`메타 발급 실패 (체인은 안 바뀌었다): ${published.error}`);
  console.log(`메타    tx ${published.txHash}`);
}

/* 이어 붙이기면 이미 붙은 것은 건너뛴다. 항목 수는 체인을 다시 읽어 맞춘다 — 직전 tx 가 RPC 에 늦게 보이면 STALE 로 멈춘다 */
let current: Campaign = RESUME ? {...base, terms: [...base.terms.slice(0, BASE_TERMS), ...additions.slice(0, base.terms.length - BASE_TERMS)]} : base;
for (const term of additions.slice(current.terms.length - BASE_TERMS)) {
  await new Promise((r) => setTimeout(r, 3_000));
  const r = await addMissionTerm(provider, account.address, current, term);
  if (!r.ok) throw new Error(`항목 ${current.terms.length} 추가 실패: ${r.error} — 메타는 이미 올라가 있다. 남은 항목은 SKIP_META=1 로 다시 (BASE_TERMS 를 맞춰서)`);
  console.log(`항목 ${current.terms.length} 추가 · tx ${r.txHash}`);
  current = {...current, terms: [...current.terms, term]};
}
console.log(`\n#${CAMPAIGN} 에 주간 미션 ${additions.length}개를 붙였다 → ${SITE}/naru`);
