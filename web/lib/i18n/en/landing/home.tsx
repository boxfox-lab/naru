import type {home as Ko} from "../../ko/landing/home";

export const home: typeof Ko = {
  srTitle: "NARU \u00b7 every campaign here has its budget deposited first",

  /* ── 미션 띠 — 미션 캠페인이 진행 중일 때 맨 위. 문구는 Gemini(ai-router)가 쓰고 걸렀다 (2026-11-01) ── */
  missions: {
    kicker: "Live",
    kickerPartners: (n: number) => `NARU + ${n} ${n === 1 ? "partner" : "partners"}`,
    title: (n: number) => `${n} ${n === 1 ? "mission" : "missions"}\nlive now`,
    titleNone: "NARU Missions",
    lead: "Check-ins, quizzes and GIWA project missions.\nRewards pre-funded. Every credit on-chain.",
    cta: "Go to Missions",
    left: "NPT left",
    open: "Missions open now",
    members: "Members joined",
  },

  partners: {
    kicker: "100% ON-CHAIN",
    title: "Where the GIWA\necosystem pays out.",
    lead: "GIWA projects running\n100% on-chain campaigns on NARU.",
    all: "All campaigns",
    live: "Live",
    starts: (d: string) => `Starts ${d}`,
    until: (d: string) => `Until ${d}`,
    seats: "spots",
    rewards: (token: string) => `${token} rewards`,
    missions: "missions",
    joined: "members joined",
    foot: (n: number, rewards: string, token: string) => `${n} missions · ${rewards} ${token} rewards`,
    units: (n: string) => `${n} spots`,
    perPerson: (n: number) => `${n} per wallet`,
    opens: (d: string) => `Opens ${d}`,
    open: "View missions",
    strip: "Building with",
    gasok: "Selected for GIWA GASOK Phase 3",
    byKey: {
      giwabets: {
        title: "GiwaBets × NARU",
        desc: "Guess the next number from GIWA blocks, for free. Earn NPT for minting GBETS, your first bet and each new round you bet in.",
        chips: ["Mint GBETS", "First bet", "Round bets"],
        cta: "",
      },
      mulle: {
        title: "Mulle × NARU",
        desc: "Real-world asset income, split onchain into Senior and Junior. Earn NPT for a vault deposit, a redeem request, two quizzes and a post.",
        chips: ["Vault deposit", "Redeem request", "Quiz", "Intro post"],
        cta: "",
      },
      cashbackbake: {
        title: "Cashback Bake × NARU",
        desc: "Cashback links inside the AI you already use, built by the team behind NARU. Receive NPT for connecting it, posting on X and solving quizzes.",
        chips: ["Connect to your AI", "Screenshot", "Post", "Quiz"],
        cta: "",
      },
      flizy: {
        title: "Flizy × NARU",
        desc: "Social payments on GIWA. Pay anyone by username or phone number, right inside your chat. Earn NPT for each mission: quizzes, posts and your first payment.",
        chips: ["Quiz", "Intro post", "Activity post", "Sign up · First payment"],
        cta: "",
      },
      numen: {
        title: "Numen Cash × NARU",
        desc: "Coin launchpad on GIWA. Launch, buy, graduate, give your coin a mind — all verified on-chain.",
        chips: ["Launch a coin", "First buy", "Graduate", "Mind coin"],
        cta: "",
      },
      vorda: {
        title: "Vorda × NARU",
        desc: "GIWA's bonding-curve launchpad. Trade, launch, graduate — all verified on-chain.",
        chips: ["First trade", "Launch a token", "Graduate", "Quiz"],
        cta: "",
      },
      hodlerstation: {
        title: "HodlerStation × NARU",
        desc: "Join · post · quiz → NPT. A joint campaign with the crypto community.",
        chips: [],
        cta: "",
      },
      mergit: {
        title: "Mergit Bounty",
        desc: "per GitHub bounty paid out on GIWA",
        chips: [],
        cta: "Find a bounty",
      },
      ammora: {title: "Ammora", desc: "", chips: [], cta: ""},
    },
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
    vaultEscrow: "Rewards in escrow",
  },

  sides: {
    advertiser: {
      role: "Advertisers & partners",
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
