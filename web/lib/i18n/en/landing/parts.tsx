/*
 * `React` 를 직접 들여온다.
 *
 * Next 는 자동 JSX 런타임이라 이 줄이 없어도 화면은 돈다. 그런데 `pnpm check`
 * 는 tsx 로 이 모듈을 그냥 require 하고, 거기서는 JSX 가 `React.createElement`
 * 로 풀려서 `React is not defined` 로 죽는다.
 */
import React from "react";

import type {parts as Ko} from "../../ko/landing/parts";

export const parts: typeof Ko = {
  category: {
    all: "All",
    web3: "Web3",
    beauty: "Beauty",
    skincare: "Skincare",
    lifestyle: "Lifestyle",
    fashion: "Fashion",
    gaming: "Gaming",
    finance: "Finance",
    pets: "Pets",
  },

  /*
   * Advertiser names here are invented for the showcase list, not real
   * customers (see `lib/landing/campaigns.ts`). Names that read as a
   * description in Korean are translated; names that read as a wordmark
   * (SEOUL LOOP) are left alone.
   */
  campaign: {
    cmp_giwa: {brand: "A GIWA ecosystem project", title: "Wallet sign-ups and deposits"},
    cmp_dex: {brand: "An onchain exchange", title: "Trading volume campaign"},
    cmp_derma: {brand: "Lumin Derma", title: "Low-irritation sunscreen launch review"},
    cmp_hair: {brand: "Gyeoldam", title: "Scalp ampoule launch"},
    cmp_meal: {brand: "Hankkimeal", title: "Low-sugar meal box subscription"},
    cmp_pilates: {brand: "CoreSpot", title: "Home pilates app installs"},
    cmp_cafe: {brand: "Yeonnam Roastery", title: "Coffee bean subscription signups"},
    cmp_ledger: {brand: "A budgeting app", title: "Still installed after 7 days"},
    cmp_street2: {brand: "SEOUL LOOP", title: "FW pre-order lookbook"},
    cmp_game: {brand: "Pixel Lane", title: "Idle RPG pre-registration"},
    cmp_money: {brand: "MoneyPlan", title: "Savings comparison signups"},
    cmp_pet: {brand: "PoPoPet", title: "Fresh-cooked dog food review"},
  },

  grid: {
    seatsLeft: (n) => `${n} seats left`,
    minFollowers: (n) => `${n}+ followers`,
    budget: (amount) => `${amount} budget`,
    note: (fund) => (
      <>
        A campaign opens only once {fund}. Once the terms are met, the contract pays out regardless of
        how the advertiser feels about it.
      </>
    ),
    noteStrong: "the money is in the contract",
  },

  how: {
    colBrand: "Advertiser",
    colCreator: "Creator",
    steps: [
      {
        onchain: "Deposit · terms fixed",
        brand: {
          title: "Create the campaign and deposit the budget",
          body: "Pick a goal and the per-unit prices and caps fill themselves in. One signature and the budget sits in escrow.",
        },
        creator: {
          title: "Check the terms and the deposit, then accept",
          body: "What you do, what it pays, and whether that money is actually being held — all visible before you accept.",
        },
      },
      {
        onchain: "Performance recorded",
        brand: {
          title: "Review the draft and approve it",
          body: "Missing required lines and banned phrasing get caught by machine first. If what goes up differs from what you approved, nothing is paid.",
        },
        creator: {
          title: "Post it and submit the link",
          body: "Rule violations show up as you write, so you don't spend time on a draft that won't pass.",
        },
      },
      {
        onchain: "Conditional payout",
        brand: {
          title: "Settle term by term, as each is confirmed",
          body: "Each term pays confirmed units times the unit price. Whatever isn't earned comes back to you when the campaign closes.",
        },
        creator: {
          title: "Get paid without waiting",
          body: "No waiting on approval or a change of heart. When a term is confirmed, it lands in your balance right then.",
        },
      },
    ],
  },

  kpi: {
    short: {
      post: "Post",
      engagement: "Reach",
      conversion: "Purchase",
      install: "Install",
      retention: "Kept up",
    },
    orbLabel: (name, on) => `${name} ${on ? "confirmed" : "not yet confirmed"}`,
    balance: "My balance",
    justAdded: (amount) => `just now +${amount}`,
    allDone: "All five confirmed",
    progress: (done, total) => `${done}/${total} confirmed`,
  },

  brief: {
    code: "MULGYEOL15",
    /*
     * 영어판 원고에는 영어 위반어가 있어야 밑줄이 그어진다. 한국어 낱말을 그대로
     * 두면 아무것도 안 걸려서 도구가 고장 난 것처럼 보인다.
     */
    medical: ["cures", "treats", "medically"],
    competitors: ["Estée Lauder", "Sulwhasoo", "Laneige"],
    adTag: "#ad",
    adTagPattern: "#ad\\b|#광고|#paidpartnership",
    veganPattern: "vegan[- ]certified",
    veganLabel: "vegan-certified",
    failDraft: `A month with the Deep Ocean serum.
My skin flares up easily and this cures it.
I switched over from Laneige.

Three drops at night. 15% off with the code MULGYEOL15!`,
    fixedDraft: `#ad 15% off with the code MULGYEOL15!

A month with the Deep Ocean serum. It's vegan-certified,
so even my sensitive skin handled it fine.

Three drops at night, mostly on the dry patches.`,
    why: {
      medical: "states an effect as fact",
      competitor: "a competing brand",
      adTag: "the ad disclosure is missing",
      vegan: "a line that has to be in there",
      codePlace: "the discount code has a fixed spot",
    },
    codeInHead: (code) => `${code} within the first 3 lines`,
    chip: {remove: "Remove", add: "Add", later: "Later"},
    retentionLabel: "Keep up 30 days",
    retentionWhy: "checked after you post",
    toFix: (n) => `${n} things to fix`,
    allFixed: "All set",
    fixIt: "Apply the fixes",
    undo: "Back to before",
    hint: "Anything to fix, you hear about it before you post.",
    voice: {
      influencer: {
        caption: "This is the check you get before posting",
        author: "My draft",
        pass: "Good to post. No change requests after it's up.",
      },
      brand: {
        caption: "This is what the creator sees before posting",
        author: "The creator's draft",
        pass: "Rules all pass. Only the tone is left for you.",
      },
    },
  },

  finder: {
    followers: "Followers",
    topic: "Topic",
    /* 한국어의 만·천 단위는 영어에 없다. K 표기로 바꾼다 */
    tier: (n) => `${n / 1_000}K+`,
    perSeat: "/ creator",
    seatsLeft: (n) => `${n} seats left`,
    none: "No campaign matches those criteria yet. Leave your contact below and we'll tell you first when one opens.",
    summary: (count, amount) => (
      <>
        Open to you right now: {count}
        <span className="mx-2 text-dim">·</span>
        deposited: {amount}
      </>
    ),
    summaryCount: (n) => (n === 1 ? "1 campaign" : `${n} campaigns`),
    more: (n) => `${n} more match these criteria. `,
    deposited: "The amounts shown are money already deposited.",
  },

  pricing: {
    head: ["Method", "Fee", "Time to settle", "Payout guaranteed", "To get started"],
    yes: "Yes",
    no: "No",
    rows: {
      affiliate: {
        label: "Affiliate network",
        rate: "20–30% of commission",
        when: "Month-end close, paid the next month",
        start: "Join the network, pass review",
      },
      agency: {
        label: "Marketing agency",
        rate: "15–20%",
        when: "Varies by contract",
        start: "Contract and paperwork",
      },
      paypal: {
        label: "Cross-border transfer (PayPal)",
        rate: "7–8%",
        when: "Several business days",
        start: "Open an account, verify identity",
      },
      naru: {
        label: "NARU",
        rate: "1.5–2.5%",
        when: "As soon as the term is met",
        start: "Connect a wallet address",
      },
    },
    note: "Look at the payout-guaranteed column. Creators accept performance-based terms only when they can see for themselves that the money is already being held. The other three leave that column empty, which is why those deals end up priced by follower count.",
  },

  lead: {
    role: {
      influencer: "Creator · KOL",
      brand: "Advertiser · brand",
      agency: "Agency",
    },
    hint: {
      influencer: "We'll tell you first when a campaign you can accept opens.",
      brand: "We'll work through the campaign design and the escrow setup with you.",
      agency: "We'll talk through running campaigns for several advertisers from one dashboard.",
    },
    doneTitle: "Got your contact.",
    doneBody: (hint, via) => `${hint} We'll reply to the ${via} you left.`,
    viaEmail: "email address",
    viaOther: "contact",
    title: "Hear from us first",
    fieldRole: "Which side are you on",
    required: "Required",
    optional: "Optional",
    fieldNameCreator: "Handle or channel name",
    fieldNameBrand: "Company name",
    placeholderNameBrand: "Advertiser · company name",
    fieldContact: "How to reach you",
    contactHint: "Email · Telegram · X DM",
    contactPlaceholder: "you@example.com or @telegram",
    fieldNote: "Anything you want to add",
    notePlaceholderCreator: "What you usually cover, your audience size, the kind of campaigns you want",
    notePlaceholderBrand: "Product, goal, rough budget",
    error: "Couldn't send that. Try again in a moment.",
    sending: "Sending…",
    submit: "Leave your contact",
    privacy:
      "Used only to get in touch, and passed to no one else. No ID documents or bank details are collected at this stage.",
  },
};
