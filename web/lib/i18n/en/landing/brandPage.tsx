/*
 * `React` 를 직접 들여온다.
 *
 * Next 는 자동 JSX 런타임이라 이 줄이 없어도 화면은 돈다. 그런데 `pnpm check`
 * 는 tsx 로 이 모듈을 그냥 require 하고, 거기서는 JSX 가 `React.createElement`
 * 로 풀려서 `React is not defined` 로 죽는다.
 */
import React from "react";

import type {brandPage as Ko} from "../../ko/landing/brandPage";

export const brandPage: typeof Ko = {
  hero: {
    tag: "Advertisers",
    pain: "Creator marketing you paid for but couldn't measure",
    title1: "Spend the budget only",
    title2: "on results you can verify.",
    lead: "Drafts are reviewed before they go up, and you pay only for posts, sales, and retention that are confirmed. Whatever isn't earned comes back to you when the campaign closes.",
    ctaPrimary: "Create your first campaign",
    ctaSecondary: "Watch the intro",
    stats: [
      {k: "Fee", v: "1.5–2.5%", s: "Charged only on what's settled"},
      {k: "Time to settle", v: "Right away", s: "Credited as soon as the term is confirmed. Creators claim it whenever they like"},
      {k: "Unearned budget", v: "All of it", s: "Yours to withdraw once the campaign closes"},
    ],
  },

  problem: {
    label: "What you're dealing with now",
    title1: "Contracts, transfers, quality control —",
    title2: "still all by hand?",
    lead: "Deals happen in DMs, and both the performance call and the payment rest on mutual goodwill.",
    items: [
      {
        t: "Creators pick their advertisers too",
        b: "87% of creators have hit a late payment, a wrong amount, or no payment at all. So with an advertiser they haven't worked with, the first thing they check is whether the money actually arrives and whether they might get stiffed. If they can't confirm that, the deal drags or dies.",
        toLabel: "See how the deposit works",
      },
      {
        t: "One marketer, dozens of drafts to review",
        b: "Someone checks each draft by hand for missing required lines and banned phrasing. Either the review is skipped and it ships as-is, or the revision loop pushes the schedule.",
        toLabel: "See the automatic review",
      },
      {
        t: "Every campaign ends with a manual paper chase",
        b: "For creators abroad it's chat screenshots, invoice photos, and transfer receipts; domestically it's tax invoices — all collected and filed by hand.",
        toLabel: "See records and tax",
      },
      {
        t: "Cross-border fees hurt most on small amounts",
        b: "Transfer fees run from a few dollars up to 11%, which makes low-value deals impractical. And when something goes wrong, litigation costs more than the budget, so it gets dropped.",
        toLabel: "See cross-border settlement",
      },
    ],
  },

  steps: {
    label: "How it runs",
    title: "Advertisers get quality, creators get payment — both guaranteed",
    lead: "At every stage, the advertiser's risk and the creator's fear of not being paid are removed at the same time.",
    advGuarantee: ["What the", "advertiser gets"],
    infGuarantee: ["What the", "creator gets"],
    advTag: "Advertiser ",
    infTag: "Creator ",
    note: "If you want it, there's a tool for reviewing and approving content before the creator posts.",
    flow: [
      {t: "Budget deposited", adv: "", inf: "The money is held, so there's no non-payment risk"},
      {t: "Automated pre-check", adv: "Missing required lines and banned words get caught by machine", inf: ""},
      {
        t: "Advertiser approval",
        adv: "Approve or reject the draft yourself before it goes up (optional)",
        inf: "Once approved, the advertiser can't change their mind and refuse to settle",
      },
      {t: "Post-publication check", adv: "If it differs from what you approved, nothing is paid", inf: ""},
      {t: "Automatic settlement", adv: "", inf: "It lands in the wallet without waiting on the advertiser to release funds"},
    ],
  },

  model: {
    label: "Terms and payout",
    title1: "Set the results you want",
    title2: "and they're evaluated and settled for you.",
    lead: "Whether the creator met each term is tracked automatically, and payment follows the per-unit price and budget you set.",
    formula: {
      lhs: "Payout = ",
      qty: "confirmed units",
      cap: " (within the budget cap) ",
      unit: "× unit price",
    },
    example: "₩12,000 each × 30 confirmed purchases = ₩360,000",
    groupsTitle: "Terms you can set",
    groups: {
      content: "Content · awareness",
      conversion: "Conversion · revenue",
      onchain: "On-chain",
    },
    onlyHardData: "Only data that can't be gamed is used to decide payment.",
    escrowNote:
      "Your deposit goes into this contract. It never passes through an account of ours, and anyone can check the balance and the payout history directly.",
  },

  review: {
    label: "Pre-publication review",
    title: "Neither creators nor advertisers should lose sleep over content quality",
    lead: "Turn it on for a campaign and the draft is checked before the creator posts. Content that falls short doesn't get settled.",
    points: [
      {
        t: "Less time spent reviewing",
        b: "Missing ad disclosure, discount-code placement, and banned phrasing are caught by machine. You only look at tone. No repeating the same feedback to ten people.",
      },
      {
        t: "Disputes move to before publication",
        b: "A change request after publication is expensive. It's already been seen, and the other side has finished the work. Move the judgment earlier and that cost disappears.",
      },
    ],
  },

  proof: {
    label: "Records and tax",
    title: "Settlement records come out in one click.",
    lead: "Deals with creators abroad end with a single file; domestic deals are tracked through to receiving the tax invoice.",
    nowTitle: "Now · someone collects this every campaign",
    naruTitle: "NARU · comes out as one file",
    fileName: "2026_campaign_transactions.csv",
    scattered: [
      {what: "Chat screenshots", how: "12 files"},
      {what: "Cross-border transfer history", how: "pdf"},
      {what: "View-count screenshots", how: "folder"},
      {what: "Invoice photos", how: "jpg"},
      {what: "Transfer receipts", how: "png"},
      {what: "Contract email thread", how: "—"},
    ],
    packaged: [
      {k: "Volume", v: "12 campaigns · 37 creators"},
      {k: "Evidence", v: "Links that check the original against its hash"},
      {k: "Payout record", v: "Transaction hash · time · address"},
      {k: "Tamper-evidence", v: "Timestamped and unchangeable"},
    ],
    domesticTitle: "Domestic deals pay out only once the tax invoice is received",
    domestic: [
      {t: "KYC passed", b: "Only creators who clear business verification can join the campaign"},
      {t: "Tax invoice confirmed", b: "Once the creator issues it, it's confirmed automatically from Hometax purchase records"},
      {t: "Settlement", b: "Once confirmed, the contract pays. No human approves it"},
    ],
    disclaimer1:
      "Personal details are matched by one-way hash only; the originals are not stored. What any of this means under tax law is for the advertiser and their tax advisor to decide. ",
    disclaimer2: "We do not issue tax documents.",
  },

  cross: {
    label: "Creators abroad",
    title: "Days just to send it, and no recourse when something goes wrong.",
    lead: "This is where most people get stuck the first time they work with a creator abroad.",
    nowLabel: "Now",
    now: {
      t1: "Open an account, verify identity, wait several days",
      b1a: "Send $30 and ",
      b1strong: "$3.34 goes to fees",
      b1b: ". The smaller the amount, the bigger that share — so it costs you most with micro-influencers.",
      t2: "When something goes wrong, it starts with which law applies",
      b2: "Even winning costs more than the payment, so in practice nobody sues. You end up accepting whatever you got.",
    },
    remit: [
      {k: "Payment fee 4.49%", v: "$1.35"},
      {k: "Fixed per transfer", v: "$0.49"},
      {k: "Cross-border 1.5%", v: "$0.45"},
      {k: "FX spread 3.5%", v: "$1.05"},
    ],
    naru: [
      {
        t: "All you need is a wallet address",
        b: "No account to open, no identity check to pass. Creators start by connecting a wallet once.",
      },
      {
        t: "Confirmed terms land right then",
        b: "Same process whether they're in Seoul or São Paulo. No waiting on business days.",
      },
      {
        t: "Unearned money comes back",
        b: "The money is already in the contract, so nobody is chasing you for it and there's nothing to argue about.",
      },
    ],
    source: "Calculated from PayPal's published international rates and a mid-range FX spread",
  },

  fees: {
    label: "Fees",
    title1: "The lowest fee there is,",
    title2: "charged only on what actually paid out.",
    lead: "Nothing is charged on amounts that come back unearned. For creators it's always zero.",
  },

  team: {
    label: "Who's building it",
    title: "Built by people who have run the campaigns.",
    lead: "How to design campaign terms and what to review isn't invented here — it's what running campaigns taught us.",
    yolo: "Our partner ad agency. They've run campaigns at tens of millions of dollars in scale; the list below is that work.",
    bitbake:
      "Runs seven ad networks. Eight years of hands-on work with install and purchase attribution and performance settlement.",
  },

  faqTitle: {
    label: "Frequently asked",
    title: "The things people want to check first.",
  },

  faq: [
    {
      q: "I have no wallet and know nothing about crypto. Can I use this?",
      a: (
        <>
          The only thing you do with a wallet is sign once, when you deposit the budget. After that
          you create campaigns and approve drafts from a web dashboard. Creators connect a wallet
          once and never pay gas or handle coins themselves.
        </>
      ),
    },
    {
      q: "If I don't like the result, can I block the payment?",
      a: (
        <>
          The one place you can block it is{" "}
          <strong className="text-fg">the approval before publication</strong>. If the draft doesn't
          match the terms, reject it there. Once you've approved, the contract pays the moment the
          terms are confirmed, and neither we nor you can stop it. In exchange, if what goes up
          differs from what you approved, or it's deleted before the agreed period, nothing is paid.
          That asymmetry is why creators accept performance-based terms at all.
        </>
      ),
    },
    {
      q: "Who decides whether the terms were met? Do I have to trust that call?",
      a: (
        <>
          An oracle decides whether a term was met, and the contract computes the amount. And{" "}
          <strong className="text-fg">
            right now we are the ones running that oracle — that's the honest answer.
          </strong>{" "}
          Which is why we don&rsquo;t say &ldquo;trust no one&rdquo;; we say{" "}
          <strong className="text-fg">trust you can check</strong>. What the call was based on is
          written on-chain, disputes are accepted, and the next step is splitting that judgment
          across several parties.
        </>
      ),
    },
    {
      q: "Where does the deposited money sit? What if NARU disappears?",
      a: (
        <>
          It never passes through an account of ours. The budget goes straight into the campaign
          contract, and anyone can check the balance and payout history. Once the campaign closes and
          the grace period passes,{" "}
          <strong className="text-fg">you withdraw whatever is left yourself</strong> — you don't
          need our approval, and we can't take it out on your behalf. The grace period exists because
          some results, like purchases, are confirmed late.
        </>
      ),
    },
    {
      q: "Is there an SDK to install or an integration to build?",
      a: (
        <>
          No. You start with per-creator discount codes and tracking links. If you're on Shopify, you
          can connect order data and make purchases a payment term too.
        </>
      ),
    },
    {
      q: "What about tax invoices and records?",
      a: (
        <>
          Domestic creators join only after clearing business verification. When they issue a tax
          invoice, it's confirmed automatically from Hometax purchase records, and the contract pays
          on confirmation. Creators abroad aren't subject to domestic VAT, so no tax invoice is
          needed; instead you get the transaction history, the evidence behind each result, and the
          payout record as a single file.{" "}
          <strong className="text-fg">We do not issue the tax documents ourselves</strong>. The
          parties to the transaction issue them, and what applies under tax law is for the advertiser
          and their tax advisor to decide.
        </>
      ),
    },
  ],

  final: {
    title1: "We'll work out the terms",
    title2: "that fit you, together.",
    points: [
      {strong: "Whatever isn't earned comes back.", rest: " Refunded exactly as deposited."},
      {
        strong: "Records pile up on their own.",
        rest: " Download the transactions, the results, and the payouts in one go.",
      },
      {strong: "Nothing to integrate.", rest: " Start with a discount code and a link."},
    ],
    ctaPrimary: "Create a campaign",
    ctaSecondary: "Watch the intro",
  },

  footerCampaigns: "Campaigns",
};
