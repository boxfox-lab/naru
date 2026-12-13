/**
 * Numen Cash × NARU 파트너 공동 미션 — 설정만 둔다 (예치는 `tools/newNumenMission.mts`, 검사는 `test/mission.mts`).
 *
 * 합의(텔레그램 Gizdusum, 2026-12-09): 12/14 월 18:00 KST ~ 12/27, 보상은 NPT, 묶음 5개(발행 · 거래 · 졸업과 수수료 · 마인드 · 글).
 * 컨트랙트 · 이벤트는 Numen 이 12/10 보낸 문서(Numen-Cash-x-NARU-Testnet-Contracts.pdf) 그대로고, 실제 로그로 대조했다(2026-12-13):
 * 발행 · 마인드 발행 · 수수료 수령은 tx 를 보낸 주소가 그 이벤트의 사람(creator · human · account)과 같다.
 *
 * - 발행: LaunchpadV3 `TokenLaunched` — 마인드 코인 발행 tx 에도 같이 남는다(보낸 사람 = 사람)
 * - 거래: LaunchpadV3 `CurveBuy` — BuyThrough(커브+풀 한 번에 사기)로 산 tx 도 LaunchpadV3 가 로그를 남기고 보낸 사람이 산 사람이다
 * - 졸업: LaunchpadV3 `Graduated(token, pool, …)` 에는 사람이 없다. 그 토큰을 만든 사람(`curve(token)` 0번째 칸 = creator)이 받는다
 *   (`actorCall`). 마인드 코인은 creator 가 마인드 껍데기 컨트랙트라 이 미션으로 못 받는다 — 안내문에 적었다
 * - 수수료: FeeEscrow V3 `FeesClaimed(account, to, amount)`
 * - 마인드: MindLauncherV2 `LaunchedWithMind(token, agent, human, …)` — 보낸 사람 = human
 * - 글 두 개: Numen 에 지갑 · 글 목록을 넘긴다(`tools/exportPostProofs.mts`)
 *
 * 빠진 것: 졸업 뒤 Ammora 풀 거래(풀이 코인마다 따로라 대상 컨트랙트를 고정할 수 없다) · 마인드 방 대화(체인에 안 남는다 —
 * Numen 이 지갑 목록을 따로 준다고 했다). 하루 마인드 발행 66개 제한은 Numen 쪽에서 건다.
 *
 * ⚠️ 판정은 이벤트가 있었나만 본다 — 자기 코인 사고팔기 같은 어뷰징은 거르지 않는다(Vorda 와 같다).
 * ⚠️ 발행 tx 에는 첫 매수 `CurveBuy` 도 남는다. 한 tx 는 캠페인에서 한 번만 쓰여서 안내문으로 따로 하라고 적었다.
 */
import type {MissionDraft} from "../../lib/core/catalog";
import {kstMidnight} from "../vorda/campaign.mjs";

export const NUMEN = {
  name: "Numen Cash",
  handle: "@numencash",
  site: "https://testnet.numen.cash",
  chainId: 91342,
  launchpad: "0x3f7570023f6c962136f7f2cb8b4597c50311ffab",
  feeEscrow: "0xae064e5c0a0a3b92b666c765bc417b602dd259db",
  mindLauncher: "0x36ac352d49c576438297d605b7536c899f6126eb",
  /* topic0 는 Numen 문서와 같다 — 0x7a479a8c… · 0x1190d071… · 0x8d0453dc… · 0xfe3464cd… · 0xbe36f85f… */
  launchedEvent: "TokenLaunched(address,address,string,string,string,bool,uint256,uint256)",
  buyEvent: "CurveBuy(address,address,address,uint256,uint256,uint256,uint256,uint256)",
  graduatedEvent: "Graduated(address,address,uint256,uint256,uint256,uint256)",
  feesClaimedEvent: "FeesClaimed(address,address,uint256)",
  mindEvent: "LaunchedWithMind(address,address,address,address,uint256,uint256,uint256,uint256)",
  /* curve(token) → (creator, launchedAt, antiSnipe, graduated, realEth, tokensSold) */
  creatorCall: "curve(address):1:0",
} as const;

/** 12-14 18:00 KST (09:00 UTC) */
export const OPENS_AT = kstMidnight("2026-12-14") + 18 * 3_600;
/** 12-27 23:59:59 KST */
export const CLOSES_AT = kstMidnight("2026-12-27") + 86_400 - 1;
export const SLOTS = 5_000;
export const ACTIVE_TRADES = 5;
/** 하루 마인드 발행 66개(Numen 쪽 제한) × 14일 */
export const MIND_SLOTS = 924;

export const PROOF_LINKS = ["testnet.numen.cash/", "numen.cash/"];

export const TWEETS = [
  "Trying Numen Cash on GIWA testnet with the NARU missions. Launch a coin, trade it, claim NPT 👇",
  "Launched my first coin on Numen Cash today. Took a couple of minutes on GIWA testnet 👇",
  "Doing the Numen x NARU missions this week. Coins with minds on GIWA testnet are a fun idea 👇",
];
export const BRAG_TWEETS = [
  "My coin is live on Numen Cash. Who's buying first? 👇",
  "Launched a coin on Numen Cash for the Numen x NARU missions. Trying to get it to graduate 🎓",
  "Gave my Numen coin a mind. Now it needs holders 👀",
];

export const LAUNCH_NOTE =
  "Launch a coin on testnet.numen.cash from the wallet you use on NARU, then paste the launch tx hash. Use a separate buy for the trade missions.";
export const TRADE_NOTE = "Buy any coin on testnet.numen.cash from your NARU wallet, then paste the tx hash. Your own launch tx doesn't count here.";
export const ACTIVE_NOTE = "Every buy on testnet.numen.cash from your NARU wallet counts, up to 5. Paste each tx hash. One tx counts for one mission only.";
export const GRAD_NOTE =
  "When a coin you launched fills its curve and moves to the Ammora pool, paste the graduating tx hash. Coins launched with a mind don't count here.";
export const FEES_NOTE = "Claim the creator fees from your coins on testnet.numen.cash with your NARU wallet, then paste the claim tx hash.";
export const MIND_NOTE = "Launch a coin with a mind on testnet.numen.cash from your NARU wallet, then paste the tx hash. Daily mind slots are limited on Numen.";
export const INTRO_NOTE = "Post about Numen x NARU in your own words. Add a testnet.numen.cash link or a screenshot. Tag-only posts don't count.";
export const BRAG_NOTE = "Show off the coin you launched: add its testnet.numen.cash link or a screenshot. Use a different post from your first one.";

const WINDOW = {opensAt: OPENS_AT, closesAt: CLOSES_AT};

/** 미션 8개 — 순서가 화면 순서다(발행 → 거래 → 졸업 · 수수료 → 마인드 → 글) */
export function numenDrafts(): MissionDraft[] {
  const tx = {template: "onchain_tx" as const, reward: 0, slots: SLOTS, perPerson: 1, to: NUMEN.launchpad, since: OPENS_AT, chain: NUMEN.chainId, ...WINDOW};
  const tweet = {
    template: "tweet" as const,
    tags: ["@narupay_com", NUMEN.handle],
    minTags: 2,
    code: "",
    disclosure: false,
    noPromise: false,
    proof: PROOF_LINKS,
    ...WINDOW,
  };
  return [
    /* 0 발행 */ {...tx, reward: 200, slots: 3_000, event: NUMEN.launchedEvent, title: "Launch a coin on Numen", topic: LAUNCH_NOTE},
    /* 1 첫 매수 */ {...tx, reward: 100, event: NUMEN.buyEvent, title: "First buy on Numen", topic: TRADE_NOTE},
    /* 2 액티브 트레이더 */ {
      ...tx,
      reward: 20,
      slots: SLOTS * 2,
      perPerson: ACTIVE_TRADES,
      event: NUMEN.buyEvent,
      title: "Active trader (up to 5 buys)",
      topic: ACTIVE_NOTE,
    },
    /* 3 졸업 — 만든 사람이 받는다 */ {
      ...tx,
      reward: 1_000,
      slots: 50,
      event: NUMEN.graduatedEvent,
      actorCall: NUMEN.creatorCall,
      title: "Graduate your coin",
      topic: GRAD_NOTE,
    },
    /* 4 수수료 수령 */ {...tx, to: NUMEN.feeEscrow, reward: 300, slots: 500, event: NUMEN.feesClaimedEvent, title: "Claim your creator fees", topic: FEES_NOTE},
    /* 5 마인드 발행 */ {...tx, to: NUMEN.mindLauncher, reward: 300, slots: MIND_SLOTS, event: NUMEN.mindEvent, title: "Launch a coin with a mind", topic: MIND_NOTE},
    /* 6 소개 글 */ {...tweet, reward: 300, slots: SLOTS, texts: TWEETS, title: "Post about Numen x NARU", topic: INTRO_NOTE},
    /* 7 자랑 글 */ {...tweet, reward: 200, slots: SLOTS, texts: BRAG_TWEETS, title: "Show off your coin", topic: BRAG_NOTE},
  ];
}

export const BRAND_INFO = {
  brand: "NARU",
  title: `${NUMEN.name} × NARU`,
  about: "Ads that pay out of escrow only for verified results",
  site: "https://narupay.com",
  why: "Numen Cash and NARU run this joint mission together. Rewards are deposited up front and every payout is recorded on chain.",
};
