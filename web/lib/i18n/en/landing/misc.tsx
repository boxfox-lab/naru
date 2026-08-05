import type {misc as Ko} from "../../ko/landing/misc";

export const misc: typeof Ko = {
  intro: {
    pageTitle: "Intro video — NARU",
    pageDescription:
      "The real screens an advertiser goes through to create a campaign and deposit the budget into escrow. These are transactions that actually went out on GIWA Sepolia.",
    title: "Intro video",
    lead: "The advertiser creating a campaign and depositing the budget, shown end to end on the real screens.",
    frameTitle: "NARU intro video",
    spinnerLabel: "Video being prepared",
    chaptersTitle: "What you see",
    ctaTour: "Look around yourself",
    ctaCreator: "For creators",
    who: {brand: "Advertiser"},
    chapters: [
      {at: "0:00", what: "Arrives at the advertiser console", why: "No wallet and no crypto needed yet"},
      {at: "0:02", what: "Fills in the advertiser profile", why: "Creators see this introduction as written"},
      {at: "0:10", what: "Connects a wallet", why: "Both the deposit and the signatures use this wallet"},
      {at: "0:14", what: "Picks what they want to get", why: "The goal decides how the later steps are filled in"},
      {at: "0:16", what: "Writes the campaign details", why: "Title and description go on-chain, so anyone can check them"},
      {at: "0:28", what: "Sets the targeting criteria", why: "How many creators match shows up right there"},
      {at: "0:32", what: "Sets what to buy and at what price", why: "This is what decides the deposit amount"},
      {at: "0:40", what: "Fixes the review criteria", why: "Locked together with the deposit and unchangeable afterwards"},
      {at: "0:47", what: "Deposits \u2014 two signatures", why: "Token approval and campaign creation each leave a transaction"},
      {at: "0:54", what: "150,000 KRWx sits in escrow", why: "From here on, only confirmed performance takes money out"},
    ],
  },

  tour: {
    title: "Take a look around",
    lead: "You start with one campaign already in progress. Sign-up is skipped.",
    opening: "Opening…",
    asBrand: "View as an advertiser",
    asBrandHint: "Create a campaign · deposit · review · pay",
    asCreator: "View as a creator",
    asCreatorHint: "Find campaigns · get reviewed · post · get paid",
    note1: "Both views read the same data. When the advertiser pays,",
    note2: "the creator's balance goes up right then. Try opening them in two windows.",
  },

  start: {
    pageTitle: "Get started — NARU",
    pageDescription: "Choose whether you're starting as a creator or as an advertiser.",
    title: "Get started",
    lead: "Which side you come in on decides the next screen. The wallet is asked for after you choose.",
    creator: {
      label: "Creator",
      lead: "Find campaigns and get paid",
      points: [
        "Sign in with a wallet \u2014 one signature",
        "Payments land at that address directly",
        "No fee",
      ],
    },
    advertiser: {
      label: "Advertiser",
      lead: "Open campaigns and deposit the budget",
      points: [
        "Connect a wallet and sign the deposit",
        "Review criteria are fixed along with the deposit",
        "Only confirmed performance takes money out",
      ],
    },
    peekPrefix: "You can just look at the screens first — ",
    peekLink: "take a look around",
  },
};
