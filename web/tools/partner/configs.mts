/**
 * 파트너 공동 미션 설정 — Flizy(#1000030) · GiwaBets(#1000031) · Mulle(#1000032) · Cashback Bake(#1000033). 새 파트너는 아래 `PARTNER_CONFIGS` 에 설정을 더한 뒤 쓴다.
 * 선례: `tools/vorda/campaign.mts` · `tools/numen/campaign.mts`. 예치는 `tools/newPartnerMission.mts`.
 *
 * 규모는 참여자 1,000명 · 100,000 NPT · 1인 100 NPT — 미션마다 1,000건, 1인이 다 하면 100 NPT.
 * 정확한 합계는 `newPartnerMission.mts` 의 DRY 출력이 낸다.
 *
 * ⚠️ 퀴즈 답은 파일에 두지 않는다 — 예치 때 환경 변수로 넣어 서버 비밀로 잠근다.
 */
import type {MissionDraft} from "../../lib/core/catalog";
import {CASHBACKBAKE_CAMPAIGN} from "../../lib/core/partnerPages";
import {kstMidnight} from "../vorda/campaign.mjs";

export const GIWA = 91342;
/** 항목마다 건수 = 참여자 수 */
export const SLOTS = 1_000;

/** `2026-12-28T18:00` (KST) → unix 초 */
export function kstAt(s: string): number {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(s);
  if (!m) throw new Error(`시각 형식: ${s}`);
  return kstMidnight(m[1]) + Number(m[2] ?? 0) * 3_600 + Number(m[3] ?? 0) * 60;
}
/** 그날 23:59:59 KST */
export const kstEnd = (day: string) => kstMidnight(day) + 86_400 - 1;

export interface Window {
  opensAt: number;
  closesAt: number;
}

export interface PartnerConfig {
  slug: string;
  name: string;
  xHandle: string;
  site: string;
  /** 이미 예치한 캠페인 번호 — 있으면 예치 도구는 이 번호의 `RESUME`(메타 · 마감 이어 하기)만 받는다 */
  campaignId?: number;
  brand: {title: string; about: string; why: string};
  /** 퀴즈 문항 묶음 — 예치 때 묶음마다 답을 잠근다(`QUIZ_<SLUG>_<번호>`, 쉼표) */
  quizzes: string[][];
  /** 정해진 기간 — 있으면 예치 도구는 다른 OPENS_KST · CLOSES_KST 를 받지 않는다 */
  window?: {opensKst: string; closesKst: string};
  drafts: (w: Window, quizHashes: string[], env: Record<string, string | undefined>) => MissionDraft[];
  /** `MissionDraft` 에 없는 판정 칸을 항목 params 에 싣는다 — Mergit 도구와 같은 방식(Flizy 는 쓰지 않는다) */
  patch?: (index: number, params: Record<string, unknown>) => Record<string, unknown>;
}

const tweet = (w: Window, o: {tags: string[]; proof?: string[]; reward: number; texts: string[]; title: string; topic?: string}): MissionDraft => ({
  template: "tweet",
  reward: o.reward,
  slots: SLOTS,
  tags: o.tags,
  minTags: o.tags.length,
  code: "",
  disclosure: false,
  noPromise: false,
  proof: o.proof,
  texts: o.texts,
  title: o.title,
  topic: o.topic,
  ...w,
});
const quiz = (w: Window, o: {reward: number; questions: string[]; hash: string; title: string}): MissionDraft => ({
  template: "quiz",
  reward: o.reward,
  slots: SLOTS,
  questions: o.questions,
  answerHash: o.hash,
  title: o.title,
  ...w,
});

/* ───────────────────────────── Flizy ───────────────────────────── */

export const FLIZY = {
  referral: "https://flizy.app/i/naru",
  /** 예치한 기간 — 체인과 같다(`tools/readCampaigns.mts`). 승인 도구가 「공개 전에 낸 제출」을 거를 때 쓴다 */
  opensKst: "2026-12-28T18:00",
  closesKst: "2027-01-11",
};

/** Flizy 가 보낸 8문항. 미션당 5문항 한도라 4+4 두 묶음으로 나눴다. 정답 글자는 저장소에 두지 않는다(예치 때 환경 변수로) */
export const FLIZY_QUIZZES: string[][] = [
  [
    "What is Flizy? A) A social payment platform: sending money is as simple as sending a message B) A cryptocurrency exchange C) A traditional banking app",
    "Which blockchain does Flizy currently operate on? A) Ethereum Mainnet B) GIWA Chain (GIWA Sepolia testnet) C) Solana",
    "Which messaging platforms can users connect to Flizy? A) WhatsApp, Telegram and Discord B) Instagram and Facebook C) Snapchat and TikTok",
    "How can users send payments on Flizy? A) Only with a wallet address B) With a Flizy username, phone number, email or supported social identity C) Only through a bank account",
  ],
  [
    "Can someone receive a Flizy payment without an account beforehand? A) Yes, they create an account and claim the payment B) No, both people need accounts C) Only with an exchange account",
    "What is the Flizy Pay API designed for? A) Creating social media campaigns B) Helping platforms add payment collection, payouts and claim-based payments C) Mining cryptocurrency",
    "What can users do on Flizy besides sending and receiving payments? A) Swap supported tokens B) Trade stocks C) Apply for bank loans",
    "Are the assets on Flizy testnet real money? A) Yes, withdrawable as local currency B) No, they are test assets with no real-world value C) Yes, but only for registered merchants",
  ],
];

export const flizy: PartnerConfig = {
  slug: "flizy",
  name: "Flizy",
  xHandle: "Flizyapp",
  site: "https://flizy.app",
  /** 2026-12-23 확인: 프로젝트 지갑 예치 · 항목 5개(퀴즈 2 · 글 2 · 리포트 승인 1) · 12-28 18:00 ~ 2027-01-11 23:59:59 KST */
  campaignId: 1_000_030,
  brand: {
    title: "Flizy × NARU",
    about: "Ads that pay out of escrow only for verified results",
    why: "Flizy and NARU run this joint mission together. Rewards are deposited up front; the Flizy activity mission is paid after Flizy's verification report.",
  },
  quizzes: FLIZY_QUIZZES,
  drafts(w, hashes) {
    const proof = ["flizy.app/"];
    return [
      quiz(w, {reward: 10, questions: FLIZY_QUIZZES[0], hash: hashes[0], title: "Flizy quiz 1"}),
      quiz(w, {reward: 10, questions: FLIZY_QUIZZES[1], hash: hashes[1], title: "Flizy quiz 2"}),
      tweet(w, {tags: ["@narupay_com", "@Flizyapp"], proof, reward: 20, title: "Post about Flizy x NARU", texts: [
        "Trying Flizy on GIWA testnet with the NARU missions. Sending money as easily as sending a message 👇",
        "Set up my Flizy account today. Payments by username, no wallet address needed 👇",
        "Doing the Flizy x NARU missions on GIWA testnet. Register, pay, claim NPT 👇",
      ], topic: "Post about Flizy x NARU in your own words. Add a flizy.app link or a screenshot. Tag-only posts don't count."}),
      tweet(w, {tags: ["@narupay_com", "@Flizyapp"], proof, reward: 15, title: "Show your Flizy activity", texts: [
        "Sent my first payment on Flizy (GIWA testnet). Here's how it looked 👇",
        "Swapped on Flizy today, all inside a chat-style app 👇",
        "My Flizy account is live. Payment sent, NPT on the way 👇",
      ], topic: "Show what you did on Flizy: a screenshot of your payment or swap, or your flizy.app link. Use a different post from your first one."}),
      /* 리포트 기반 — 사람이 Flizy 3일 리포트로 승인한다(`manual`). 마감(closesAt)을 걸지 않는다: 지급(`/api/mission/grant`)이 미션 기간이 끝나면 막힌다 */
      {
        template: "manual",
        reward: 45,
        slots: SLOTS,
        perPerson: 1,
        task:
          "Sign up on Flizy via https://flizy.app/i/naru and make a first payment or swap. Then submit: link = https://flizy.app/i/naru, note = your Flizy username. NARU pays after Flizy's verification report (every 3 days). One reward per Flizy username.",
        opensAt: w.opensAt,
      },
    ];
  },
};

/* ───────────────────────────── GiwaBets ───────────────────────────── */

/**
 * GiwaBets(giwabets.fun, X `@Giwabets`) — GIWA Sepolia 블록 예측 게임. GBETS 를 걸고 라운드마다 다음 블록을 맞힌다.
 * - GBETS 는 지갑 사이에 옮길 수 없다(토큰의 `transfer` · `transferFrom` · `approve` 가 되돌린다. 민팅은 지갑당 한 번) — 들고 있으면 직접 민팅한 사람이다. 캠페인 전에 민팅한 사람도 받는다
 * - 베팅은 `GiwaBetsGames.bet(round, game, pick)` 이고 `BetPlaced(round indexed, player indexed, game, pick)` 를 남긴다. player 는 `msg.sender` 다
 */
export const GIWABETS = {
  site: "https://giwabets.fun",
  token: "0xe86fbdfd85a06e504a876a76b3772b140742b50d",
  games: "0xc15608b664724e4443037765f511dc3e0f60be35",
  betEvent: "BetPlaced(uint256,address,uint256,uint256)",
};

/**
 * 1인 100 NPT = 보유 25 + 첫 베팅 30 + 새 라운드 베팅 5 × 9.
 *
 * 첫 베팅과 라운드 베팅은 **둘 다 값 단위(`distinctTopic` = 라운드 · `distinctActor` = player)** 로 센다. 같은 컨트랙트 · 이벤트 · 값 칸을 보는
 * 값 단위 미션끼리는 근거 열쇠(`ev:…:<라운드>:<지갑>` — `eventEvidence`)를 캠페인 안에서 나눠 쓰므로, 한 라운드는 둘 중 한 미션에서 한 번만 받는다.
 * 그래서 첫 베팅을 tx 해시 미션으로 두지 않는다 — 그러면 같은 tx 가 두 미션에서 모두 지급돼 `crossTermProblem` 이 막는다.
 * 서로 다른 10라운드에 걸면 100 NPT 다(첫 베팅에 쓴 라운드는 라운드 미션에서 다시 못 쓴다).
 */
export const giwabets: PartnerConfig = {
  slug: "giwabets",
  name: "GiwaBets",
  xHandle: "Giwabets",
  site: GIWABETS.site,
  /** 2026-12-28 예치 · 메타 공개 · 마감 2027-01-17 23:59:59 KST 확인 — 프로젝트 지갑 · 항목 3개 · 100,000 NPT */
  campaignId: 1_000_031,
  brand: {
    title: "GiwaBets × NARU",
    about: "Ads that pay out of escrow only for verified results",
    why: "GiwaBets and NARU run this joint mission together. Rewards are deposited up front and every mission is checked on GIWA.",
  },
  quizzes: [],
  drafts(w) {
    const bet = {
      template: "onchain_tx" as const,
      slots: SLOTS,
      to: GIWABETS.games,
      since: w.opensAt,
      chain: GIWA,
      event: GIWABETS.betEvent,
      distinctTopic: 1,
      distinctActor: 2,
      ...w,
    };
    return [
      {template: "hold", reward: 25, slots: SLOTS, chain: GIWA, token: GIWABETS.token, minRaw: (10n ** 18n).toString(), label: "1 GBETS", ...w},
      {
        ...bet,
        reward: 30,
        perPerson: 1,
        title: "First bet on GiwaBets",
        topic: "Place a bet in any round on giwabets.fun, then paste that bet's tx hash. Bets placed before the campaign started don't count. A round you already used for a round bet doesn't count again.",
      },
      {
        ...bet,
        reward: 5,
        slots: SLOTS * 9,
        perPerson: 9,
        title: "Bet in another round",
        topic: "Each bet in a different round pays once, up to 9 rounds. Paste one bet tx per round. The round you used for your first bet doesn't count again.",
      },
    ];
  },
};

/* ───────────────────────────── Mulle ───────────────────────────── */

/**
 * Mulle(mulle.io, X `@MulleProtocol`) — 실물자산 수익을 시니어 · 주니어로 나누는 볼트(ERC-7540). 「Central Asia Government Bonds」 테스트넷 상품의 시니어 볼트만 인정한다.
 * - 예치 · 출금은 둘 다 「요청 → 정산(매시간) → 수령」이다. 미션은 요청 tx 를 본다: 볼트가 `DepositRequest` · `RedeemRequest`(controller · owner · requestId indexed)를 남긴다
 * - 참여자는 보낸 주소가 아니라 이벤트의 owner(topic 2 — USDC · 지분의 주인)로 찾는다(`patch`). 보낸 주소로 보면 `setOperator` 로 위임받은 지갑 여럿이
 *   한 사람의 돈으로 예치 tx 만 보내 받을 수 있다. 다른 서비스의 래퍼 컨트랙트를 거친 요청은 owner 가 래퍼라 인정하지 않는다
 * - Instant Swap 은 다른 컨트랙트라 여기 안 잡힌다. 문구에도 적었다
 * - 예치하려면 상품 화면에서 GIWA Dojang 인증(수수료 0.001 ETH)과 테스트 USDC 받기를 먼저 해야 한다 — 준비물 안내는 `lib/core/partnerPages.ts`
 */
export const MULLE = {
  site: "https://mulle.io",
  app: "https://mulle.io/en/sandbox/products/mulle-giwa-sandbox",
  seniorVault: "0x169cb19d15eadc107c0885fe189ff77415946d07",
  depositEvent: "DepositRequest(address,address,uint256,address,uint256)",
  redeemEvent: "RedeemRequest(address,address,uint256,address,uint256)",
};

/** 퀴즈 두 묶음(5 · 4문항 — 미션당 5문항 한도). 정답 글자는 저장소에 두지 않는다(예치 때 환경 변수로) */
export const MULLE_QUIZZES: string[][] = [
  [
    "What are the two tranches in a Mulle vault? A) Fixed and Floating B) Senior and Junior C) Core and Boost D) Class A and Class B",
    "Which tranche absorbs losses first? A) Senior B) Both equally, pro rata C) Junior D) Neither, a Mulle insurance fund covers losses",
    "What does the Senior tranche earn? A) The same yield as Junior B) A target APR; returns above that go to Junior C) A fixed return guaranteed by Mulle D) All yield above a target APR",
    "Which asset do you deposit into a Mulle vault? A) KRW B) ETH C) USDT D) USDC",
    "How are regular deposits and redemptions processed? A) Instantly at the live price B) By the Mulle team, manually C) You submit a request, then claim after settlement D) Locked until maturity",
  ],
  [
    "What does Instant Swap do? A) Moves shares between tranches B) Swaps USDC and vault shares at the last settled price, for a small fee C) Bridges USDC to another chain D) Swaps at live price, no fee",
    "Who holds user funds? A) A Mulle team multisig wallet B) A partner exchange C) Non-custodial smart contracts D) A Mulle-operated custodian",
    "What do you receive when you deposit into the Senior vault? A) Mulle governance tokens B) Senior vault shares, valued at each settlement C) A fixed-rate bond NFT D) USDC receipts, always 1:1",
    "Where does a Mulle vault's yield come from? A) Mulle token emissions B) A single government bond C) Trading fees from a Mulle exchange D) Multiple vetted yield sources, each plugged in as an adapter",
  ],
];

/** 1인 100 NPT = 예치 35 + 출금 요청 25 + 퀴즈 10 × 2 + 소개 글 20 */
export const mulle: PartnerConfig = {
  slug: "mulle",
  campaignId: 1_000_032,
  name: "Mulle",
  xHandle: "MulleProtocol",
  site: MULLE.site,
  brand: {
    title: "Mulle × NARU",
    about: "Ads that pay out of escrow only for verified results",
    why: "Mulle and NARU run this joint mission together. Rewards are deposited up front and every payout is recorded on GIWA.",
  },
  quizzes: MULLE_QUIZZES,
  drafts(w, hashes) {
    const tx = {template: "onchain_tx" as const, slots: SLOTS, perPerson: 1, to: MULLE.seniorVault, since: w.opensAt, chain: GIWA, ...w};
    return [
      {
        ...tx,
        reward: 35,
        event: MULLE.depositEvent,
        title: "Deposit into the Mulle vault",
        topic: "Use the same wallet as on NARU, not a social login. Deposit test USDC into the Senior vault of Central Asia Government Bonds on Mulle, then paste the tx hash. Instant Swap doesn't count.",
      },
      {
        ...tx,
        reward: 25,
        event: MULLE.redeemEvent,
        title: "Request a redeem on Mulle",
        topic: "After your deposit settles, claim your Senior shares on Mulle and request a redeem with the same wallet. Paste the redeem request tx hash. Instant Swap doesn't count.",
      },
      quiz(w, {reward: 10, questions: MULLE_QUIZZES[0], hash: hashes[0], title: "Mulle quiz 1"}),
      quiz(w, {reward: 10, questions: MULLE_QUIZZES[1], hash: hashes[1], title: "Mulle quiz 2"}),
      tweet(w, {tags: ["@narupay_com", "@MulleProtocol"], proof: ["mulle.io/"], reward: 20, title: "Post about Mulle x NARU", texts: [
        "Trying Mulle on GIWA testnet. Deposited test USDC and got Senior vault shares after settlement 👇",
        "Senior or Junior? I went Senior on Mulle, paid first and lower risk. All on GIWA testnet 👇",
        "Doing the Mulle x NARU missions on GIWA testnet. Deposit, redeem, claim NPT 👇",
      ], topic: "Post about Mulle x NARU in your own words. Add a mulle.io link or a screenshot. Tag-only posts don't count."}),
    ];
  },
  /* 예치 · 출금: 참여자 = 이벤트의 owner(topic 2). `actorTopic` 은 `topicIs` 가 있어야 해서 늘 0 인 requestId(topic 3)를 고정한다 */
  patch: (i, params) => (i > 1 ? params : {...params, actorTopic: 2, topicIs: ["3:" + "0x" + "0".repeat(40)]}),
};

/**
 * Cashback Bake(cashback.bake-now.com, X `@bitbake_cash`) — AI(Claude · ChatGPT) 안에서 캐시백 링크를 찾아 주는 서비스. NARU 와 같은 팀이 만든다.
 * - 항목 0 은 Cashback Bake 서버가 이 지갑의 연결을 확인하면 준다(`partner_connect`). 구글 · 이메일 · 휴대폰으로 가입하면 지갑 주소가 없어 확인되지 않는다.
 *   AI 가 연결 뒤 한 번이라도 서비스를 불러야 연결로 센다(승인 직후에는 아직 아니다)
 * - 항목 1 은 사진이 꼭 있어야 하고(`has_photo`), 글이 보상 표시 문장으로 시작해야 한다
 * - 캐시백 링크를 만들거나 물건을 사는 데에는 보상이 없다
 * - 선착순 300명은 **항목마다** 센다 — 항목 0 과 1 의 300명이 서로 다를 수 있다
 * - 연결과 글 여섯은 X 계정이 **체인에 묶인 뒤에만** 준다(글은 `xOnchain`). 퀴즈는 다른 파트너와 같이 지갑마다 한 번이다
 */
export const CASHBACKBAKE = {
  site: "https://cashback.bake-now.com/en",
  mcp: "mcp.bake-now.com",
  slots: 300,
  /** 판정하는 부분 — 문장 전체가 아니라 앞부분만 본다. 뒤를 고쳐 써도 표시는 남는다 */
  adLine: "Ad: I receive NARU Points (NPT)",
  adSentence: "Ad: I receive NARU Points (NPT) for this post (Cashback Bake x NARU mission)",
  /** 인증샷을 뺀 글 다섯의 첫 문장. 글 여섯이 서로 달라서 고치지 않은 글 하나로는 두 미션을 받을 수 없다 */
  introLine: "Ad: I get NPT for sharing Cashback Bake",
  storeLine: "Ad: I get NPT for naming a store",
  setupLine: "Ad: I get NPT for showing my setup",
  questionLine: "Ad: I get NPT for sharing a question",
  tipLine: "Ad: I get NPT for sharing a shopping tip",
  /** 매일 체크인 — 1/6 ~ 1/19 (한국 날짜) */
  days: 14,
};

/** 퀴즈 네 묶음 — 답은 전부 cashback.bake-now.com/en 에 있다. 정답 글자는 저장소에 두지 않는다(예치 때 환경 변수로) */
export const CASHBACKBAKE_QUIZZES: string[][] = [
  [
    "캐시백베이크는 AI 안에서 무엇을 찾아 주나요? What does Cashback Bake find inside your AI? A) 대출 상품 Loans B) 캐시백 링크 Cashback links C) 코인 매매 신호 Trading signals",
    "캐시백베이크를 쓰려고 AI 에 추가하는 주소는? Which address do you add to your AI? A) mcp.bake-now.com B) pay.bake-now.com C) shop.bake-now.com",
    "캐시백 링크는 언제 달라고 하나요? When do you ask for a cashback link? A) 물건을 받은 뒤 After delivery B) 환불할 때 When you get a refund C) 사기 전에 Before you buy",
    "물건값은 누가 어디서 결제하나요? Who pays, and where? A) AI 가 대신 The AI pays for you B) 내가 가게 사이트에서 You, on the store's site C) NARU 가 대신 NARU pays for you",
  ],
  [
    "캐시백은 언제 들어오나요? When does the cashback land? A) 가게가 주문을 확정한 뒤 After the store confirms your order B) 링크를 누른 즉시 When you tap the link C) 매일 자정 Every midnight",
    "취소하거나 반품한 주문은? What about cancelled or returned orders? A) 두 배로 받음 You get double B) 그대로 받음 Nothing changes C) 캐시백 없음 No cashback",
    "캐시백을 받으려면 어떻게 결제하나요? How do you pay so it counts? A) 아무 링크나 Through any link B) AI 가 준 링크로 Through the link your AI gives you C) 코인으로만 Only with crypto",
    "캐시백베이크는 누가 만드나요? Who makes Cashback Bake? A) Bake 를 만든 팀 The team behind Bake B) Claude C) ChatGPT",
  ],
  [
    "캐시백 잔액은 어떤 돈으로 표시되나요? Which currency is your balance kept in? A) 원 Korean won B) 달러 US dollars C) 나루 포인트 NARU Points",
    "캐시백이 들어오기까지 보통 얼마나 걸리나요? How long does cashback usually take? A) 5분 Five minutes B) 하루 One day C) 두세 달 Two to three months",
    "AI 가 내 돈을 쓸 수 있나요? Can your AI spend your money? A) 아니요, 링크만 줘요 No, it only gives you a link B) 네, 언제든 Yes, any time C) 네, 밤에만 Yes, only at night",
    "가게에서는 어떤 방법으로 결제하나요? How do you pay at the store? A) NPT 로만 Only with NPT B) 가게가 받는 방법으로 With whatever the store accepts C) 코인으로만 Only with crypto",
  ],
  [
    "캐시백베이크를 연결할 수 있는 곳은? Where can you connect Cashback Bake? A) 계산기 앱 A calculator app B) Claude C) 시계 앱 A clock app",
    "AI 를 여러 개 쓰면 연결 주소는 몇 개가 필요한가요? How many connection addresses do you need for several AIs? A) 하나 Just one B) AI 마다 하나씩 One for each AI C) 가게마다 하나씩 One for each store",
    "가게별 캐시백 조건은 어디에서 보나요? Where do you see a store's cashback conditions? A) 영수증 뒷면 On the back of the receipt B) 볼 수 없음 Nowhere C) AI 가 링크와 함께 보여 줌 Your AI shows them with the link",
    "연결을 끊으려면? How do you disconnect? A) 새 휴대폰을 산다 Buy a new phone B) AI 에게 연결을 끊어 달라고 한다 Ask your AI to disconnect C) 가게에 전화한다 Call the store",
  ],
];

/** 1인 520 NPT = 연결 100 + 인증샷 200 + 연결 화면 30 + 글 20 × 4 + 퀴즈 10 × 4 + 체크인 5 × 14. 300명씩 · 합계 156,000 NPT */
export const cashbackbake: PartnerConfig = {
  slug: "cashbackbake",
  window: {opensKst: "2027-01-06T10:00", closesKst: "2027-01-19"},
  campaignId: CASHBACKBAKE_CAMPAIGN,
  name: "Cashback Bake",
  xHandle: "bitbake_cash",
  site: CASHBACKBAKE.site,
  brand: {
    title: "Cashback Bake × NARU",
    about: "Ads that pay out of escrow only for verified results",
    why: "Cashback Bake and NARU are built by the same team. Rewards are deposited up front and every payout is recorded on GIWA.",
  },
  quizzes: CASHBACKBAKE_QUIZZES,
  drafts(w, hashes) {
    const quizTerm = (i: number) => ({...quiz(w, {reward: 10, questions: CASHBACKBAKE_QUIZZES[i], hash: hashes[i], title: `Cashback Bake quiz ${i + 1}`}), slots: CASHBACKBAKE.slots});
    const post = {template: "tweet" as const, reward: 20, slots: CASHBACKBAKE.slots, tags: ["@bitbake_cash", "@narupay_com"], minTags: 2, disclosure: false, noPromise: false, xOnchain: true, ...w};
    return [
      {
        template: "partner_connect",
        reward: 100,
        slots: CASHBACKBAKE.slots,
        partner: "cashbackbake",
        title: "Connect your AI",
        topic: `Add ${CASHBACKBAKE.mcp} to Claude or ChatGPT, sign in with the same wallet you use on NARU, then use it once. Google, email or phone sign-in doesn't count. No purchase needed.`,
        ...w,
      },
      {
        template: "tweet",
        reward: 200,
        slots: CASHBACKBAKE.slots,
        tags: ["@bitbake_cash", "@narupay_com"],
        minTags: 2,
        code: CASHBACKBAKE.adLine,
        disclosure: false,
        noPromise: false,
        photo: true,
        xOnchain: true,
        texts: [
          "Connected Cashback Bake to my AI and asked for a cashback link. Here's what it showed me 👇",
          "I asked my AI where I could get cashback, using Cashback Bake. My screenshot 👇",
          "Trying Cashback Bake inside the AI I already use. My screenshot 👇",
        ].map((body) => `${CASHBACKBAKE.adSentence}\n${body}`),
        title: "Post your screenshot on X",
        topic: "Attach a screenshot of your Claude or ChatGPT chat using Cashback Bake, and tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. Hide personal details. No purchase needed.",
        ...w,
      },
      {
        ...post,
        code: CASHBACKBAKE.introLine,
        proof: ["cashback.bake-now.com/"],
        texts: [
          "Before you buy, ask your AI for a cashback link. Cashback Bake finds it.",
          "Add one URL to Claude or ChatGPT, and your AI can find cashback links.",
          "Your AI can look for cashback before you check out. That's Cashback Bake.",
        ].map((body) => `${CASHBACKBAKE.introLine}\n${body} cashback.bake-now.com/en`),
        title: "Introduce Cashback Bake on X",
        topic: "Say what Cashback Bake does in your own words. Add the cashback.bake-now.com link or a screenshot. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top.",
      },
      {
        ...post,
        code: CASHBACKBAKE.storeLine,
        texts: [
          "I'd want cashback on my next Klook booking. Which store would you pick?",
          "Udemy is where I'd want cashback first. Which store is yours?",
          "If I could pick one store for cashback, it'd be AliExpress. Yours?",
        ].map((body) => `${CASHBACKBAKE.storeLine}\n${body}`),
        title: "Name your cashback store",
        topic: "Post one store where you'd want cashback. Swap the store in the draft for yours. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. No purchase needed.",
      },
      quizTerm(0),
      quizTerm(1),
      {
        ...post,
        reward: 30,
        code: CASHBACKBAKE.setupLine,
        photo: true,
        texts: [
          "Cashback Bake is connected to my AI. Here's my settings screen 👇",
          "Added Cashback Bake to the AI I use every day. This is how it looks 👇",
          "One URL and it was connected. My Cashback Bake setup 👇",
        ].map((body) => `${CASHBACKBAKE.setupLine}\n${body}`),
        title: "Show your setup",
        topic: "Attach a screenshot showing Cashback Bake connected in your Claude or ChatGPT settings. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. Hide personal details.",
      },
      {
        ...post,
        code: CASHBACKBAKE.questionLine,
        texts: [
          "\"Which store sells this for less?\" That's what I'd ask my AI before buying. You?",
          "\"Can I get cashback on this trip?\" That's my first question for my AI. Yours?",
          "\"Is there a cashback link for this course?\" I'd ask my AI that. What would you ask?",
        ].map((body) => `${CASHBACKBAKE.questionLine}\n${body}`),
        title: "Share a question for your AI",
        topic: "Post one question you'd ask your AI before buying something. Swap the one in the draft for yours. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. No purchase needed.",
      },
      {
        ...post,
        code: CASHBACKBAKE.tipLine,
        texts: [
          "I leave things in my cart for a day before I buy. What's your trick?",
          "I compare three stores before I pay for anything. How do you save?",
          "I check for cashback before I check out. What do you do first?",
        ].map((body) => `${CASHBACKBAKE.tipLine}\n${body}`),
        title: "Share a shopping tip",
        topic: "Post one way you save when you shop online. Swap the tip in the draft for yours. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. No purchase needed.",
      },
      quizTerm(2),
      quizTerm(3),
      {template: "daily_checkin", reward: 5, slots: CASHBACKBAKE.slots * CASHBACKBAKE.days, days: CASHBACKBAKE.days, dailyCap: CASHBACKBAKE.slots, ...w},
    ];
  },
};

export const PARTNER_CONFIGS: Record<string, PartnerConfig> = {flizy, giwabets, mulle, cashbackbake};
