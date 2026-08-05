/*
 * `React` 를 직접 들여온다.
 *
 * Next 는 자동 JSX 런타임이라 이 줄이 없어도 화면은 돈다. 그런데 `pnpm check`
 * 는 tsx 로 이 모듈을 그냥 require 하고, 거기서는 JSX 가 `React.createElement`
 * 로 풀려서 `React is not defined` 로 죽는다.
 */
import React from "react";

import type {creatorPage as Ko} from "../../ko/landing/creatorPage";

export const creatorPage: typeof Ko = {
  hero: {
    tag: "Creators",
    /* 타이핑 애니메이션이 두 행을 나눠 친다. 아랫줄이 남는 말이라 짧아야 한다 */
    headlines: [
      {top: "Performance deals that pay", bottom: "the moment you hit it."},
      {top: "No chasing the money.", bottom: "It's already there."},
    ],
    lead: "The advertiser deposits the money up front, and you're settled as soon as you hit the target — views, visits, installs, purchases.",
    statBudget: "Budget open for creators",
    statCount: "Campaigns open",
    statCountUnit: "",
    statSeats: "Seats left",
    statSeatsUnit: "",
    ctaPrimary: "Get started",
    ctaSecondary: "See what you can join",
  },

  kpi: {
    label: "How settlement works",
    title: "Hit the campaign goal and you're settled right then",
    lead1: "When the goal the advertiser set is met — a post, reach, a purchase —",
    lead2: " you're settled in real time, with no approval step and no waiting.",
    note: "It runs on the social accounts connected to NARU and the metrics the advertiser connected, and settles by itself. That part is what the blockchain is for.",
  },

  growth: {
    label: "A record that accumulates",
    title: "Small audience, but paid for what you actually deliver.",
    lead: "Right now you prove yourself from scratch every time, with DM screenshots and insights captures. Here, every finished campaign leaves a confirmed record instead.",
    points: [
      {
        t: "No screenshotting “38 conversions” to prove it",
        b: "How many you committed to and how many were confirmed stays on record for every campaign. Screenshots can be deleted or edited; this can't, which is why the other side takes it at face value.",
      },
      {
        t: "Your rate can go up without forcing your follower count up",
        b: "Someone who converts well earns more at 3,000 followers than someone at 30,000. On performance terms, that difference shows up as a number.",
      },
      {
        t: "It survives an account ban, and it survives us",
        b: "This record isn't locked inside a platform account. Move elsewhere and you take it with you, and you can show it to the next advertiser as-is.",
      },
    ],
    card: {
      badge: "On-chain record",
      doneCount: "9",
      doneLabel: "campaigns completed",
      stats: [
        {k: "Delivered as agreed", v: "100%"},
        {k: "Avg. conversions", v: "34"},
        {k: "Repeat bookings", v: "3"},
      ],
      rows: [
        {brand: "MULGYEOL", campaign: "Deep Ocean serum launch", proof: "1 post confirmed", amount: 150_000},
        {brand: "Hanareum Cosmetics", campaign: "Repeat-purchase season", proof: "34 orders confirmed", amount: 408_000},
        {brand: "SEOUL LOOP", campaign: "SS collection lookbook", proof: "30-day retention confirmed", amount: 80_000},
      ],
      total: "Settled to date",
      portable: "This card is attached to you, not to a platform account. Change accounts and it stays.",
    },
  },

  review: {
    label: "Draft review",
    title1: "Complaints from the advertiser after you post —",
    title2: "not something you have to worry about",
    lead: "Your draft is checked in the dashboard first. You're told what to change and where, and once a draft passes review it isn't reopened after you post.",
    points: [
      {
        t: "The guidelines are fixed when the campaign opens",
        b: "The requirements are set the moment the campaign opens. A draft that passed review is judged against those requirements, so nobody can change the terms later to block your payment.",
      },
      {
        t: "No doing the work and not getting paid",
        b: "You don't spend time on a draft that won't pass, and you don't hear “that's not our tone” after it's up. The judgment moved to before publication.",
      },
    ],
  },

  faqTitle: "Frequently asked",

  faq: [
    {
      q: "Is it really impossible not to get paid?",
      a: (
        <>
          When the campaign opens, the money moves into a separate account, and hitting the target
          pays you out of that account automatically. The advertiser{" "}
          <strong className="text-fg">can only get back what wasn't earned.</strong> The measure is
          always what you actually delivered, though — nothing is guaranteed for work not done.
        </>
      ),
    },
    {
      q: "Do I need to understand crypto or anything difficult?",
      a: (
        <>
          One line of email and you're started. Nothing to learn, nothing to install.{" "}
          <strong className="text-fg">The screen shows amounts and buttons.</strong> The difficult
          words are handled behind it.
        </>
      ),
    },
    {
      q: "How do I get the money out?",
      a: (
        <>
          You send it to your account from the screen. The route differs by country, though, and{" "}
          <strong className="text-fg">we don't handle that route for you.</strong> Widening coverage
          is in progress; at this stage it isn't connected yet.
        </>
      ),
    },
    {
      q: "My follower count is low. Can I still join?",
      a: (
        <>
          Follower count is only a minimum bar; the amount comes from the posting fee and the
          performance rates. Some campaigns open at 1,000 followers. If you convert well, a smaller
          audience is actually an advantage on performance terms.
        </>
      ),
    },
    {
      q: "What if the advertiser nitpicks after I post?",
      a: (
        <>
          That's why there's a review step before you post. Anything to fix is flagged while you
          write, and a draft that passed review isn't reopened once it's up. Whether you posted is
          confirmed from{" "}
          <strong className="text-fg">the post itself</strong>, not from what the advertiser says.
        </>
      ),
    },
    {
      q: "Who decides whether I hit the target? Do I have to trust that?",
      a: (
        <>
          We confirm whether the target was met, and the amount is computed automatically.{" "}
          <strong className="text-fg">Right now we are the ones doing that confirming — that's the
          honest answer.</strong>{" "}
          In exchange, what the call was based on is kept as a record that can't be erased, and you
          can dispute it. The next step splits that authority across several parties. It's also worth
          weighing against the alternative today: &ldquo;sign a contract, send emails, and have no
          practical way to sue across a border.&rdquo;
        </>
      ),
    },
    {
      q: "What happens if I delete the post later?",
      a: (
        <>
          Campaigns with a retention term pay the balance only if you keep it up for the set period.
          How many days is written next to the rate before you accept, and once that period passes
          you can delete it with no effect on settlement.
        </>
      ),
    },
  ],

  final: {
    title1: "Deals that pay out on results,",
    title2: "starting now.",
    lead: "You can look at what's open first. Signing up afterwards is not too late.",
    points: [
      {strong: "We take no fee.", rest: " Nothing comes out of what you're paid."},
      {strong: "One line of email to start.", rest: " Nothing to prepare."},
      {strong: "The work leaves a record.", rest: " It stays even if we don't."},
    ],
    ctaPrimary: "See open campaigns",
    ctaSecondary: "Preview the payout screen",
    toBrand: "Here as an advertiser?",
    toBrandLink: "Go to the advertiser page →",
  },

  footerCampaigns: "Open campaigns",
};
