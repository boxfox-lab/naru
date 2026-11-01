import type {home as Ko} from "../../ko/landing/home";

export const home: typeof Ko = {
  srTitle: "NARU \u00b7 every campaign here has its budget deposited first",

  /* ── 미션 띠 — 미션 캠페인이 진행 중일 때 맨 위. 문구는 Gemini(ai-router)가 쓰고 걸렀다 (2026-11-01) ── */
  missions: {
    kicker: "Live",
    title: "NARU Missions Are Live",
    lead: "Check in daily, take quizzes and finish weekly missions to earn NPT until Dec 31. Every credit stays on-chain.",
    cta: "Go to Missions",
    left: "NPT left",
    open: "Missions open now",
    members: "Members joined",
  },

  stats: {
    budget: "Budget open for creators",
    openCount: "Open now",
    openUnit: "campaigns",
    seats: "Seats left",
    seatsUnit: "creators",
    empty: "No campaigns are open right now. They appear here once an advertiser deposits the budget.",
  },

  what: {
    /*
     * 한국어는 `NARU,` 뒤에 목적어가 붙고 2행이 동사로 끝난다. 영어는 그 어순이
     * 안 되므로 1행에 주어·목적어를, 2행에 동사구를 둔다 — 두 행으로 끊는 리듬만 지킨다.
     */
    title1: " puts the money and the work",
    title2: "on terms both sides can trust",
    lead: "Performance is measured against criteria fixed in advance, and only that much is paid out. No budget leaves without results, and no one hits the target and goes unpaid.",
    vaultLabel: "Budget open for creators",
  },

  sides: {
    advertiser: {
      role: "Advertisers",
      line: "Deposit the budget up front, pay only for verified results.",
      cta: "For advertisers",
    },
    creator: {
      role: "Creators",
      line: "See the terms, accept, and get paid for what you deliver.",
      cta: "For creators",
    },
  },

  orbAlt: {
    krCreator: "Korean lifestyle creator",
    web3Kol: "Web3 KOL",
    degen: "Degen PFP",
    trader: "Crypto trader",
    punk: "CryptoPunk PFP",
  },

  steps: {
    title1: "Built to be workable",
    title2: "for advertisers and creators alike",
  },

  start: {
    title: "Either way, it starts with one campaign.",
    asBrand: "Open a campaign",
    asCreator: "Join as a creator",
  },

  footer: {
    grant: "Selected for GIWA GASOK phase 3 \u00b7 2026-08",
  },
};
