/**
 * Vorda × NARU 파트너 공동 미션 — 설정만 둔다 (예치는 `tools/newVordaMission.mts`, 검사는 `test/mission.mts`).
 *
 * 2회차 설정(2026-11-30 사용자 결정): 5,000명이 약 490만 NPT 를 나눠 갖는 규모 · 미션 8개. 1차 예치(#1000027 · 미션 3개 ·
 * 300건 · 단가 500~1,500)는 단가가 체인에 고정이라 고칠 수 없어 공개 전에 내렸다(`RETIRED_CAMPAIGN_IDS`).
 *
 * Vorda(vorda.io)는 GIWA 의 본딩 커브 런치패드다. 런치패드 컨트랙트가 발행에 `TokenCreated`, 사고팔기에 `Trade` 를 남긴다
 * (익스플로러 verify 소스 · 실제 로그 topic0 로 대조함 2026-11-30). tx 를 보낸 주소(`from`)가 거래자 · 발행자 본인 EOA 다.
 *
 * 기간: 2026-12-07 0시 ~ 12-20 23:59:59 KST. 미션마다 `opensAt` · `closesAt` 을 걸어 시작 전에 예치해도 화면엔 안 보이고
 * (`missionRefs` · `visibleMissionCampaigns`) 서버가 지급을 막는다(`windowUnpayable`). 기간은 미션 해시에 묶여 체인에 고정된다 —
 * 단 컨트랙트가 직접 시각을 보지는 않는다(판정은 우리 어테스터). 주간 미션과 같은 방식이다.
 *
 * ⚠️ 판정은 이벤트가 있었나만 본다. Vorda 의 어뷰징 규칙(자전 거래 · 자기 토큰 사고팔기)은 거르지 않는다 — 파일럿이라 받아들였다 (2026-11-30).
 * ⚠️ 발행 tx 에는 첫 매수 `Trade` 도 같이 남는다. 한 tx 는 한 캠페인에서 한 번만 쓰인다(`tx:<해시>`)라
 *    발행 tx 를 「첫 거래」에 내면 「토큰 발행」에 못 쓴다 — 안내문(`topic`)에 따로 하라고 적었다. 판정으로 막지는 않는다.
 */
import type {MissionDraft} from "../../lib/core/catalog";

/** `YYYY-MM-DD` → 그날 0시 KST (unix 초) */
export function kstMidnight(day: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`날짜 형식: ${day}`);
  const [y, m, d] = day.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d, -9, 0, 0) / 1000);
}

export const VORDA = {
  name: "Vorda",
  handle: "@VordaLaunch",
  site: "https://vorda.io",
  chainId: 91342,
  launchpad: "0xb36ee0aceae9685c3fce5e6cb9e05d385f7bd5fb",
  /* 익스플로러 ABI 의 정확한 모양 — 공백 없이. topic0 는 0xd5bfddbe72… · 0x062b450ec4… */
  tradeEvent: "Trade(address,address,bool,uint256,uint256,uint256,uint256,uint256,uint256,uint256)",
  createdEvent: "TokenCreated(address,address,string,string,string,uint16,uint256,uint256)",
  /* 커브가 다 찬 매수 tx 안에서 난다(2026-11-30 실제 졸업 tx 3건 대조 — 보낸 사람 = 그 tx 의 Trade.trader) */
  graduatedEvent: "Graduated(address,uint256,uint256)",
  /* 창작자가 `claimCreatorFees()` 를 부를 때 — topic 1 = creator = tx 보낸 사람 */
  feesClaimedEvent: "CreatorFeesClaimed(address,uint256)",
} as const;

export const OPENS_AT = kstMidnight("2026-12-07");
/** 12-20 23:59:59 KST */
export const CLOSES_AT = kstMidnight("2026-12-20") + 86_400 - 1;
/** 기본 미션 건수 = 받을 사람 수 (2026-11-30 사용자 결정 「5천 명」) */
export const SLOTS = 5_000;
/** 거래를 여러 번 하는 미션의 1인 횟수 */
export const ACTIVE_TRADES = 5;

/*
 * 트윗 후보 — 유저가 자기 계정에 올리는 글이라 유저 목소리로 짧게. 영어(Vorda 커뮤니티 · X 문맥). 줄표 · 과장 없이.
 * 태그(@narupay_com @VordaLaunch)와 초대 링크는 초안이 붙인다. 코드는 요구하지 않는다 — 두 계정 태그가 이 캠페인의 표시다
 * (HodlerStation 에서 코드를 뺀 이유와 같다 · `CODE_NOT_ASKED`).
 */
export const TWEETS = [
  "Made my first trade on Vorda today. Bonding curve launchpad on GIWA testnet, took a minute 👇",
  "Launching a token on Vorda is way simpler than I expected. Trying it on GIWA testnet with the NARU missions 👇",
  "Doing the Vorda x NARU missions on GIWA testnet. Trade or launch a token on Vorda, then claim NPT on NARU 👇",
];
/** 두 번째 글 — 내가 만든 토큰 자랑. Vorda 가 인증 글 XP 를 지갑당 2개까지 줘서 짝을 맞췄다 */
export const BRAG_TWEETS = [
  "Launched my own token on Vorda for the Vorda x NARU missions. Who's buying first? 👇",
  "My token is live on Vorda, GIWA testnet. Trying to get it to graduate before the missions end 🎓",
  "Built a token on Vorda in two minutes. Now I need traders so I can claim my creator fees 👀",
];
export const BRAG_NOTE =
  "Show off the token you launched on Vorda: its name, ticker or link. Use a different post from your first one.";

export const TRADE_NOTE =
  "Buy or sell any token on vorda.io from the wallet you use on NARU, then paste that tx hash. Use a separate trade, not your launch tx. One tx counts for one mission only.";
export const LAUNCH_NOTE =
  "Launch a token on vorda.io from the wallet you use on NARU, then paste the launch tx hash. A launch tx can only be used here, not for the first trade mission.";
export const ACTIVE_NOTE =
  "Every buy or sell on vorda.io from your NARU wallet counts, up to 5. Paste each tx hash. A tx already used for another mission can't be used again.";
export const CREATOR_NOTE =
  "When people trade a token you launched, you earn creator fees. Claim them on vorda.io from your NARU wallet, then paste the claim tx hash.";
/**
 * 고친 수수료 문구 — 크리에이터 수수료는 발행할 때 0~4% 로 고르고, 0% 면 받을 게 없다(Vorda 12/1 지적).
 * 옛 문구(`CREATOR_NOTE`, 항목 6)는 체인에 고정돼 고칠 수 없어 이 문구로 항목 8 을 붙이고 6 은 내렸다(`RETIRED_TERMS`)
 */
export const CREATOR_NOTE_V2 =
  "Launch your token on vorda.io with a creator fee above 0% (0% leaves nothing to claim). When people trade it, claim your fees from your NARU wallet, then paste the claim tx hash.";
/**
 * 고친 글 미션 — 태그만 단 글은 안 된다. Vorda 토큰 페이지 링크(`vorda.io/token/…`)나 스크린샷이 있어야 한다(`link_or_media`).
 * Vorda 가 XP 를 주는 기준(12/1)과 맞췄다. 옛 2 · 5 는 이 조건이 없어 9 · 10 으로 다시 붙이고 내렸다
 */
export const PROOF_LINKS = ["vorda.io/token/"];
export const INTRO_NOTE_V2 =
  "Post about what you did on Vorda: add your token's vorda.io/token/… link or a screenshot of your trade or launch. Tag-only posts don't count.";
export const BRAG_NOTE_V2 =
  "Show off the token you launched: add its vorda.io/token/… link or a screenshot. Use a different post from your first one.";
export const GRAD_NOTE =
  "Be the buyer that fills a token's bonding curve on vorda.io. Paste that graduating buy here first, not in a trade mission. One tx counts once.";

/*
 * 퀴즈 — 문항만 여기 둔다. 답은 운영 서버 비밀로 잠그고(`QUIZ_VORDA` 환경 변수, 쉼표) 파일에 안 남긴다 (`lib/server/quiz.ts`).
 * 근거: 런치패드 ABI(익스플로러 verify) — 가상 준비금 본딩 커브 · `Graduated` 뒤 `Migrated(token, pair)` · `CreatorFeesClaimed(creator)`
 */
export const QUIZ = [
  "Vorda 새 토큰 가격은 무엇으로 정해질까요? What sets a new token's price on Vorda? A) 운영팀이 정함 The team B) 본딩 커브 Bonding curve C) 고정 가격 Fixed price",
  "본딩 커브가 다 차면 토큰은 어떻게 될까요? What happens when a token's curve fills up? A) DEX 풀로 졸업 Graduates to a DEX pool B) 소각 Burned C) 거래 영구 정지 Trading stops",
  "Vorda 토큰의 크리에이터 수수료는 누가 받을까요? Who earns creator fees on a Vorda token? A) 토큰을 만든 사람 The creator B) 첫 구매자 The first buyer C) 아무도 No one",
];

const WINDOW = {opensAt: OPENS_AT, closesAt: CLOSES_AT};

/** 미션 8개 — 순서가 화면 순서다. 예산 합 490만 NPT */
export function vordaDrafts(quizAnswerHash?: string): MissionDraft[] {
  const tx = {reward: 0, slots: SLOTS, perPerson: 1, to: VORDA.launchpad, since: OPENS_AT, chain: VORDA.chainId, ...WINDOW};
  const tweet = {template: "tweet" as const, tags: ["@narupay_com", VORDA.handle], minTags: 2, code: "", disclosure: false, noPromise: false, ...WINDOW};
  return [
    /* 0 첫 거래 — Trade */ {...tx, template: "onchain_tx", reward: 100, event: VORDA.tradeEvent, title: "First trade on Vorda", topic: TRADE_NOTE},
    /* 1 토큰 발행 — TokenCreated */ {...tx, template: "onchain_tx", reward: 200, event: VORDA.createdEvent, title: "Launch a token on Vorda", topic: LAUNCH_NOTE},
    /* 2 Vorda 소개 글 */ {...tweet, reward: 300, slots: SLOTS, texts: TWEETS, title: "Post about Vorda x NARU"},
    /* 3 퀴즈 */ {template: "quiz", reward: 100, slots: SLOTS, questions: QUIZ, answerHash: quizAnswerHash, title: "Vorda quiz", ...WINDOW},
    /* 4 액티브 트레이더 — Trade 최대 5번 */ {
      ...tx,
      template: "onchain_tx",
      reward: 20,
      slots: SLOTS * 2,
      perPerson: ACTIVE_TRADES,
      event: VORDA.tradeEvent,
      title: "Active trader (up to 5 trades)",
      topic: ACTIVE_NOTE,
    },
    /* 5 내 토큰 자랑 글 */ {...tweet, reward: 200, slots: SLOTS, texts: BRAG_TWEETS, title: "Show off your token", topic: BRAG_NOTE},
    /* 6 크리에이터 수수료 받기 — CreatorFeesClaimed(creator = tx 보낸 사람) */ {
      ...tx,
      template: "onchain_tx",
      reward: 300,
      slots: 500,
      event: VORDA.feesClaimedEvent,
      title: "Claim your creator fees",
      topic: CREATOR_NOTE,
    },
    /* 7 졸업시키기 — Graduated(매수 tx 안에서 난다 · 보낸 사람 = 마지막 매수자) */ {
      ...tx,
      template: "onchain_tx",
      reward: 1_000,
      slots: 50,
      event: VORDA.graduatedEvent,
      title: "Graduate a token",
      topic: GRAD_NOTE,
    },
  ];
}

export const BRAND_INFO = {
  brand: "NARU",
  title: `${VORDA.name} × NARU`,
  about: "Ads that pay out of escrow only for verified results",
  site: "https://narupay.com",
  why: "Vorda and NARU run this joint mission together. Rewards are deposited up front and every payout is recorded on chain.",
};

/**
 * #1000028 에 나중에 붙인 항목 — `tools/vorda/addVordaTerms.mts`. 순서대로 항목 8, 9 … 가 된다.
 *   8  크리에이터 수수료 받기(문구 고침) — 6 을 대신한다
 *   9  Vorda 소개 글(토큰 링크 · 스크린샷 필수) — 2 를 대신한다
 *   10 내 토큰 자랑 글(토큰 링크 · 스크린샷 필수) — 5 를 대신한다
 */
export function vordaFixDrafts(): MissionDraft[] {
  const old = vordaDrafts();
  const [intro, brag, creator] = [old[2], old[5], old[6]];
  if (creator.template !== "onchain_tx" || intro.template !== "tweet" || brag.template !== "tweet") throw new Error("항목 2 · 5 · 6 모양이 예상과 다르다");
  return [
    {...creator, topic: CREATOR_NOTE_V2},
    {...intro, topic: INTRO_NOTE_V2, proof: PROOF_LINKS},
    {...brag, topic: BRAG_NOTE_V2, proof: PROOF_LINKS},
  ];
}

/*
 * 퀴즈 2판 — Vorda(Berluen)가 12/1 보낸 8문항 중 1 · 2 · 3 · 6 · 8 을 보기만 줄여 쓴다(정답은 그대로 B · C · A · B · A).
 * 퀴즈 미션은 문항 5개 · 문항당 200자까지라(`QUIZ_LIMITS`) 8문항을 원문대로 넣을 수 없다.
 * 화면은 "문제 A) … B) …" 를 보기 단추로 가른다(`MissionModal` 의 `splitQuiz`) — 답은 글자 하나다. 영어만 둔다(두 말로는 200자를 넘는다)
 */
export const QUIZ_V2 = [
  "On Vorda's bonding curve, how does a token's price move? A) Fixed until it graduates B) Up when people buy, down when they sell C) Set by the creator once a day D) Down on buys, up on sells",
  "What makes a Vorda token graduate? A) A USD market cap target B) A set number of trading days C) All 800M tokens on the curve are bought D) The creator presses a graduate button",
  "What happens when a token graduates? A) Its ETH and 200M reserved tokens go to a Uniswap V2 pool, LP burned B) The ETH goes to the creator C) The curve stays open D) Buyers get their ETH back",
  "Which is true about a Vorda creator fee? A) Always 1% B) 0–4%, picked at launch, fixed after C) 0–4%, can change anytime D) 0–10%, picked at launch",
  "How many free tokens does a creator get at launch? A) None, they buy on the curve like everyone else B) 20% of supply C) 5%, locked until graduation D) 200M at graduation",
];

/** 퀴즈 2판 — 옛 퀴즈(항목 3)와 보상 · 자리 · 기간은 같고 문항 · 답만 바뀐다 */
export function vordaQuizV2Draft(answerHash: string): MissionDraft {
  const quiz = vordaDrafts()[3];
  if (quiz.template !== "quiz") throw new Error("항목 3 모양이 예상과 다르다");
  return {...quiz, questions: QUIZ_V2, answerHash};
}
