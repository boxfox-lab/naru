/*
 * `React` 를 직접 들여온다.
 *
 * Next 는 자동 JSX 런타임이라 이 줄이 없어도 화면은 돈다. 그런데 `pnpm check`
 * 는 tsx 로 이 모듈을 그냥 require 하고, 거기서는 JSX 가 `React.createElement`
 * 로 풀려서 `React is not defined` 로 죽는다.
 */
import React from "react";

import type {newCampaign as Ko} from "../../ko/app/newCampaign";

export const newCampaign: typeof Ko = {
  title: "New campaign",
  backToList: "Campaigns",
  prev: "Back",
  next: (n, total, label) => `Next (${n}/${total} ${label})`,
  deposit: "Go to deposit",
  defaultBrandName: "Advertiser",

  steps: {
    goal: "Goal",
    basics: "Details",
    target: "Targeting",
    pay: "Token",
    kpi: "KPIs",
    brief: "Brief",
    review: "Review",
  },

  goalStep: {
    title: "Goal",
    guide: "Pick a goal and the KPIs fill themselves in. Rates and budgets come in the next steps.",
    popular: "Most picked",
  },
  segment: {
    web3: "Web3 projects",
    commerce: "Commerce and apps",
  },
  goal: {
    token_launch: {
      title: "Token launch · TGE",
      desc: "KOLs spread the word, and the wallets that actually arrive get counted",
      forWhom: "New tokens · mainnet launches",
    },
    onchain_users: {
      title: "Onchain user growth",
      desc: "Wallet sign-ups and deposits confirmed directly on-chain",
      forWhom: "DeFi · staking · bridges",
    },
    trading_volume: {
      title: "Volume and liquidity",
      desc: "Paid on the volume the users you brought actually trade",
      forWhom: "DEXes · perps · launchpads",
    },
    launch: {
      title: "Product launch",
      desc: "Ties the post and the resulting orders into one campaign",
      forWhom: "New products · relaunches",
    },
    sales: {
      title: "Grow sales",
      desc: "Paid only on orders that come in",
      forWhom: "Repeat purchase · seasonal promotions",
    },
    install: {
      title: "App installs",
      desc: "Paid per confirmed install",
      forWhom: "App services",
    },
  },

  basics: {
    title: "Campaign details",
    guide:
      "This is what creators read when deciding whether to join. The more you write, the closer the drafts land to what you had in mind.",
    brandSection: "About the advertiser",
    brandSectionHint: "About your company. Shown separately from the campaign itself.",
    aboutLabel: "One line about you",
    aboutHint: "Shown as your headline in the creator list",
    aboutPlaceholder: "e.g. We make skincare for sensitive skin",
    siteLabel: "Website or store",
    siteHint: "Optional · a link creators can browse the product from",
    sitePlaceholder: "naru.compounding.co.kr",

    campaignSection: "This campaign",
    campaignSectionHint: "Everything here applies to this campaign only.",
    titleLabel: "Campaign name",
    titleHint: "Shown to creators",
    titleError: "Required. Enter a campaign name.",
    titlePlaceholder: "e.g. Deep Ocean serum global launch",
    productLabel: "Product or service",
    productPlaceholder: "e.g. Deep Ocean serum 30ml",
    whyLabel: "Why you're running this",
    whyHint: "Optional · background, not a payment criterion",
    whyPlaceholder:
      "e.g. This is the first product we're taking abroad. Before sales,\nwe want real reviews showing it works on sensitive skin.",
    wantedLabel: "Creators you'd prefer",
    wantedHint: "Optional · a preference, not an eligibility rule",
    wantedPlaceholder:
      "e.g. Someone who posts cosmetics reviews regularly.\nWe'd rather have a review after two weeks of use than a short ad line.",
    codeLabel: "Base discount code",
    codeHint: "Per-creator codes are generated from this",
    deadlineLabel: "Recruiting period",
    deadlineHint: "days",
    seatsLabel: "Seats",
    seatsHint: "creators",
  },

  target: {
    title: "Target creators",
    guide:
      "Set who can join. Change the criteria and the list below follows immediately.",
    reach: (n) => `${n} match`,
    access: {
      open: {label: "Open to all", desc: "No criteria — visible to everyone"},
      reputation: {label: "Targeted by criteria", desc: "Filter by temperature, followers, category"},
      allowlist: {label: "Invited creators only", desc: "Visible only to creators you name"},
    },
    minTempLabel: "Minimum reputation temperature",
    minTempHint: "starts at 36.5°",
    minFollowersLabel: "Minimum followers",
    categoryLabel: "Category",
    categoryName: {
      Web3: "Web3",
      디파이: "DeFi",
      트레이딩: "Trading",
      뷰티: "Beauty",
      스킨케어: "Skincare",
      라이프스타일: "Lifestyle",
      식품: "Food",
      패션: "Fashion",
      앱: "Apps",
    },
    openReach: (all, seats) => (
      <>
        Visible to all {all} registered. It closes at {seats}, first come first served.
      </>
    ),
    openReachAll: (n) => `${n} creators`,
    openReachSeats: (n) => `${n} seats`,
    noMatch: "Nobody matches. Try lowering the temperature or follower bar.",
    matchCount: (n) => <>{n} match the criteria</>,
    matchCountValue: (n) => `${n}`,
    seatsMid: " · recruiting ",
    seatsValue: (n) => `${n}`,
    seatsTail: ", first come first served",
    belowBar: (n) => ` · ${n} fall short`,
    moreTargets: (n) => `and ${n} more. Narrow the criteria to shrink this.`,
    searchPlaceholder: "Search by handle, name, or category",
    noResults: "No results.",
    moreResults: (n) => `and ${n} more. Try a narrower search.`,
    searchGuide: "Search for who you want to invite. Only the ones you pick will see it.",
    pickAtLeastOne: "Pick at least one creator.",
    rowMeta: (city, followers, categories) => `${city} · ${followers} followers · ${categories}`,
  },

  pay: {
    title: "Settlement token",
    guide:
      "The token used for the deposit and the payouts. Depositing locks that quantity of this token in the contract.",
    projectToken: "Your own token",
    projectTokenHint: "Register it yourself",
    symbolLabel: "Symbol",
    addressLabel: "Contract address",
    addressHint: "GIWA",
    rateLabel: "Reference rate",
    rateHint: "1 token = ? KRW",
    volatileNote1: "Depositing locks a ",
    volatileNoteStrong: "quantity of tokens",
    volatileNote2: ". If the price falls afterwards, the KRW value of the payouts falls with it.",
    feeOnTransfer:
      "Tokens that charge a fee on transfer are rejected. The contract compares balances before and after the deposit.",
    noAddress:
      "A contract address is required for a real deposit. Without one, the deposit is handled on screen only.",
    notDeployed:
      "This token isn't deployed on GIWA Sepolia. The deposit is handled on screen only.",
    needSymbol: "Enter the token symbol.",
    needRate: "Enter what 1 token is worth in KRW.",
  },

  kpi: {
    title: "KPIs",
    guide:
      "Budget is drawn down only for confirmed performance. Set a rate and a budget cap per term; those caps add up to the deposit.",
    plannedDeposit: "To deposit",
    verifiedBy: (source) => `Verified by: ${source}`,
    retention: (days) => ` · must stay up ${days} days`,
    unitPriceLabel: (unit) => `Price per ${unit}`,
    budgetLabel: "Budget cap",
    budgetError: "Fill in the rate first so the number of units can be worked out.",
    capBefore: "Up to ",
    capValue: (units, unit) => `${units} ${unit}`,
    capAfter: " will be settled. When the cap is reached, that term stops there.",
    needOne: "Pick at least one KPI.",
    addTerm: "+ Add a payment term",
  },

  brief: {
    title: "Brief — review criteria",
    guide1: "What you write here becomes ",
    guideStrong: "the criteria for the automatic review",
    guide2:
      ". Depositing fixes it as a hash, so nobody can change the terms later to refuse payment. Creators are checked against this before they post.",
    hashNote: "This value goes into the contract when you deposit",
    addRule: "+ Add a criterion",
    defaultRules: {
      base: {
        r1: 'Include the phrase "vegan-certified" in the body',
        r2: "Put the discount code in the first 3 lines of the caption",
        r3: "Ad disclosure (#ad) required",
        r4: "No mentioning competing brands",
        r5: "No medical efficacy claims (cures, treats)",
        r6: "Written as a real user review, not ad copy",
        r7: "Do not delete or unlist for 30 days after posting",
      },
      web3: {
        r1: "Put the referral link in the first 3 lines",
        r2: "Write the contract address out exactly",
        r3: "Ad disclosure (#ad) required",
        r4: "No promises of returns or price increases",
        r5: "No disparaging competing protocols",
        r6: "Written as first-hand experience, not price hype",
        r7: "Do not delete or unlist for 30 days after posting",
      },
    },
  },

  review: {
    title: "Review",
    guide:
      "Depositing puts exactly these terms into the contract. This is the last point you can change them.",
    untitled: "Untitled",
    accessLabel: "Who can join",
    gatesLabel: "Criteria",
    gatesReputation: (temp, followers, category) => `${temp}°+ · ${followers}+ followers · ${category}`,
    gatesAllowlist: (n) => `${n} invited`,
    gatesOpen: "None",
    recruitLabel: "Recruiting",
    recruitValue: (days, seats) => `${days} days · ${seats} seats`,
    codeLabel: "Discount code",
    codeUnset: "not set",
    briefLabel: "Brief",
    briefValue: (n) => `${n} rules · fixed`,
    tokenLabel: "Settlement token",
    tokenUnset: "not set",
    tokenProject: " · own token",
    termsTitle: "Payment terms",
    termLine: (price, unit, max, source) => `${price} / ${unit} · up to ${max} ${unit} · ${source}`,
    depositLabel: "Deposit",

    signTitleOn: "Two signatures on the next screen",
    signTitleOff: "Deposit on the next screen",
    sign1: (symbol) => `Approve ${symbol} spending`,
    sign1Desc: "Lets the escrow move the deposit",
    sign2: "Create the campaign and deposit",
    sign2Desc: "The terms and budget are fixed in the contract",
    signNoteOn:
      "Signing runs real transactions. The deposit is held in escrow, and gas is paid in GIWA ETH.",
    signNoteNoToken: (symbol) =>
      `The settlement token you picked (${symbol}) isn't deployed on GIWA Sepolia, so this deposit is handled on screen only.`,
    signNoteOff:
      "The contract isn't deployed yet, so this deposit is handled on screen only. It becomes a real signature once deployed.",
    footNote:
      "Nothing costs anything before the deposit, and whatever isn't earned comes back when recruiting ends.",
  },
};
