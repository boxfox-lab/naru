import type {common as Ko} from "../ko/common";

/**
 * Shared strings. Mirrors `../ko/common` — the type below fails to compile
 * the moment a key is missing or an argument list drifts.
 *
 * Register: plain, declarative English. No "instantly", "100%", "guaranteed",
 * "fully secure" — the Korean original avoids unfounded claims and so does this
 * (UX.md §8.1). Money terms: escrow, deposit, payout, settle.
 */
export const common: typeof Ko = {
  platform: {
    x: "X",
    telegram: "Telegram",
    naver: "Naver Blog",
    farcaster: "Farcaster",
    tiktok: "TikTok",
  } as Record<string, string>,

  meta: {
    title: "NARU — influencer marketing, paid out on verified results",
    description:
      "The advertiser deposits the budget up front, and the contract releases only what verified performance earns. The advertiser cannot refuse, and whatever is left comes back. Running on GIWA.",
  },

  nav: {
    creator: "Creators",
    advertiser: "Advertisers",
    campaigns: "Campaigns",
    introVideo: "Intro video",
  },
  /* 한글 워드마크는 번역하지 않는다 — 로고의 일부다 */
  logoSub: "나루",

  /* 영어판을 권할 때만 쓰인다 — 상세는 `../ko/common` 의 같은 항목 */
  localeHint: {
    body: "NARU is also available in English.",
    cta: "View in English",
    dismiss: "Dismiss",
  },

  business: {
    company: "Compounding Co., Ltd.",
    /* 한국 사업자등록번호 — 번호 자체는 번역 대상이 아니다 */
    registration: "Business reg. no. 647-86-03697",
    /*
     * 주소는 한글 그대로 둔다 — 번역하지 않는다.
     * 영문 Play 스토어 페이지도 같은 방식이고, 임의 로마자 표기는 우편 정확성만 떨어뜨린다.
     */
    address: "경기도 남양주시 와부읍 수레로116번길 16 4층 402-제이270호 (덕소리)",
    email: "contact@compounding.co.kr",
    site: "compounding.co.kr",
    copyright: (year: number) => `© ${year} Compounding Co., Ltd.`,
  },


  wallet: {
    connected: "Connected wallet",
    disconnect: "Disconnect",
    connect: "Connect wallet",
    balance: "Wallet balance",
    otherNetwork: "Wrong network",
    switchNetwork: "Switch",
    copyAddress: "Copy address",
    viewOnExplorer: "View on explorer",
  },

  walletSheet: {
    title: "Start with your wallet",
    subInjected: "One signature and you're in. NARU pays the gas.",
    continueWith: (name: string) => `Continue with ${name}`,
    browserWallet: "Browser wallet",
    otherWays: "Other ways",
    phoneWallet: "Wallet app on your phone",
    phoneWalletDesc: "Scan a QR code · WalletConnect",
    subDesktopNone: "Scan the QR code with a wallet app on your phone.",
    scanQr: "Scan with your phone",
    noWalletQ: "No wallet yet?",
    installMetaMask: "Install MetaMask",
    installMetaMaskDesc: "Browser extension · come back to this page after installing",
    steps: ["Your wallet app opens", "Approve the connection and signature", "Come back here and you're done"],
    openMetaMask: "Open in MetaMask",
    otherApps: "Choose another wallet app",
    howToMake: "How to get a wallet",
    waitingTitle: "Approve in your wallet app",
    waitingSub: "Once you approve, this continues on its own.",
    reopen: "Open wallet app again",
    restart: "Start over",
    iosNote: "On iPhone the wallet may not send you back automatically. Come back to this screen yourself and it will continue.",
    noWalletTitle: "A wallet is where your rewards go",
    noWalletSub: "It's free and takes a minute. Come back to this link afterwards to pick up where you left off.",
    storeDesc: "App Store · Google Play",
    copyLink: "Copy link to this page",
    copied: "Link copied",
    copyNote: "If you came from an invite link, the copied link keeps the invite.",
    back: "Back",
    close: "Close",
    failed: "Couldn't connect. Please try again.",
  },

  action: {
    start: "Get started",
    next: "Next",
    prev: "Back",
    cancel: "Cancel",
    close: "Close",
    save: "Save",
    saved: "Saved",
    remove: "Remove",
    signOut: "Sign out",
    settings: "Settings",
    retry: "Try again",
    copy: "Copy",
    copied: "Copied",
    viewAll: "View all",
  },
  loading: "Loading…",
  empty: "Nothing here yet",

  access: {
    open: "Open to all",
    reputation: "Targeted by criteria",
    allowlist: "Invited creators only",
  },

  rule: {
    must: "Required",
    forbid: "Not allowed",
    tone: "Tone",
    retain: "Keep up",
  },

  ruleNote: {
    found: (word) => `Found "${word}"`,
    noCode: "No code or link set",
    outsideHead: "It's below the first 3 lines",
    manual: "Decided by the advertiser at draft review",
    retention: "Checked 30 days after posting",
    afterPost: "Checked after posting",
    unspecified: "No check defined",
  },

  trust: {
    top: "Read from the chain",
    high: "Verified via external API",
    low: "Reference figure",
  },

  temp: {
    great: "Excellent",
    good: "Good",
    base: "Starting value",
    low: "Needs attention",
    scaleBase: "Base 36.5",
    label: "Reputation temperature",
  },

  gate: {
    temp: "Reputation temperature",
    followers: "Followers",
    followerCount: "Follower count",
    category: "Category",
    platform: "Platform account",
    atLeast: (value) => `${value} or more`,
    tempValue: (mine, need) => `${mine}° of ${need}° required`,
    followersValue: (mine, need) => `${mine} of ${need} required`,
    tempShort: (gap) => `${gap}° short on reputation temperature`,
    followersShort: (gap) => `${gap} followers short`,
    categoryMiss: (category) => `Not in the ${category} category`,
  },

  token: {
    KRWx: {name: "Korean won stablecoin", desc: "Pegged to ₩1. Deposits and payouts stay in won."},
    USDT: {name: "Tether", desc: ""},
    USDC: {name: "Circle USD", desc: ""},
    WBTC: {name: "Bitcoin (wrapped)", desc: "The price moves. The deposited quantity is fixed; its won value is not."},
    WETH: {name: "Ethereum (wrapped)", desc: "The price moves. The deposited quantity is fixed; its won value is not."},
    project: {name: "Project token", desc: "Issued by the advertiser. The advertiser sets the reference rate."},
  },

  term: {
    post: {
      label: "Content post",
      desc: "Flat fee once it goes up per the brief",
      unitLabel: "post",
      source: "the post itself",
      onPlatform: (platform) => `the ${platform} post`,
    },
    conversion: {
      label: "Purchase",
      desc: "Paid per order that came through the discount code",
      unitLabel: "order",
      source: "Shopify order data",
    },
    retention: {
      label: "Post kept up",
      desc: "Balance paid if it stays up for the set period",
      unitLabel: "post",
      source: "Periodic check of the public URL",
    },
    install: {label: "App install", desc: "Paid per confirmed install", unitLabel: "install", source: "App attribution"},
    referral: {
      label: "New wallets",
      desc: "Paid per wallet created that is still around after a set period",
      unitLabel: "wallet",
      source: "On-chain",
    },
    tvl: {label: "Deposits brought in", desc: "Based on deposits from your referral", unitLabel: "$K", source: "On-chain"},
    volume: {label: "Trading volume", desc: "Cumulative volume from users you brought", unitLabel: "$K", source: "On-chain"},
    visitors: {
      label: "Visitors",
      desc: "Sessions that arrived through the link",
      unitLabel: "K sessions",
      source: "NARU link server",
    },
    follower: {
      label: "Follower growth",
      desc: "Paid per follower gained and kept during the campaign",
      unitLabel: "follower",
      source: "X profile \u00b7 period comparison",
    },
    engagement: {label: "Reach and saves", desc: "Post reach and save counts", unitLabel: "K reach", source: "X post metrics"},
  },

  unit: {
    people: (n) => `${n} people`,
    items: (n) => `${n} items`,
    days: (n) => `${n} days`,
    perItem: (amount) => `${amount} each`,
    dday: (n) => (n > 0 ? `${n} days left` : n === 0 ? "Closes today" : "Closed"),
  },
};
