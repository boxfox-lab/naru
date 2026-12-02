import type {misc as Ko} from "../../ko/landing/misc";

export const misc: typeof Ko = {
  intro: {
    pageTitle: "Intro video — NARU",
    pageDescription:
      "The real screens a creator goes through to take a campaign and get paid, and the ones an advertiser goes through to open one and deposit the budget. These are transactions that actually went out on GIWA Sepolia.",
    title: "Intro video",
    lead: "The same campaign from both sides. Real screens, and transactions that actually went out.",
    frameTitle: "NARU intro video",
    spinnerLabel: "Video being prepared",
    chaptersTitle: "What you see",
    ctaTour: "Get started",
    ctaCreator: "For creators",
    who: {brand: "Advertiser", creator: "Creator"},
    tabs: {brand: "Advertiser's side", creator: "Creator's side"},
    lead2: {
      brand: "The advertiser creating a campaign and depositing the budget.",
      creator: "A creator taking a campaign through to money landing in their wallet. One signature, at login.",
    },
    chapters: {
      brand: [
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
      creator: [
        {at: "0:00", what: "Zero earned so far", why: "This is where it starts, and it ends with money in the wallet"},
        {at: "0:02", what: "Browses open campaigns", why: "Every campaign listed already has its budget inside the contract"},
        {at: "0:05", what: "Connects an X account", why: "We have to know the post is yours before money goes out"},
        {at: "0:10", what: "Posts the code we gave them", why: "We read that post ourselves. Follower count is read in the same place"},
        {at: "0:25", what: "Checks the draft against the rules", why: "What is missing turns red, and the button stays locked until it is fixed"},
        {at: "0:35", what: "Posts the approved draft to X", why: "An approved draft cannot be overturned after posting"},
        {at: "0:40", what: "Pastes the post URL", why: "The server reads that post again and runs the same rules once more"},
        {at: "0:45", what: "30,000 KRWx arrives", why: "No waiting for the advertiser to click anything"},
        {at: "0:55", what: "Checks what was earned", why: "Not a single unit of gas was paid"},
        {at: "1:00", what: "Opens the transaction in the explorer", why: "Not a number on a screen — a record on the chain"},
      ],
    },
  },


  pitch: {
    pageTitle: "Final pitch video — NARU",
    pageDescription: "The NARU pitch video submitted for the GIWA GASOK Phase 4 final evaluation, and a revised cut of the same script with cleaner audio and subtitles.",
    title: "GASOK Phase 4 final pitch",
    lead: "The video we submitted, and a revised cut made afterwards, kept separate.",
    submitted: {
      tag: "Submitted",
      title: "Submitted video",
      note: "Submitted before the deadline on November 30, 2026. This is the version for evaluation.",
      frameTitle: "NARU final pitch — submitted",
    },
    revised: {
      tag: "Revised",
      title: "Revised cut",
      note: "Same script and slides as the submitted video. After the deadline we only cleaned up the audio joins and levels, and the subtitle placement and timing.",
      frameTitle: "NARU final pitch — revised",
    },
    ctaSite: "Open the app",
    ctaCode: "View the code",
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
    peekPrefix: "Want to see how it runs first — ",
    peekLink: "watch the intro",
  },
};
