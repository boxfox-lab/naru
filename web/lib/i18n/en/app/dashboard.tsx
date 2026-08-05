import type {dashboard as Ko} from "../../ko/app/dashboard";

export const dashboard: typeof Ko = {
  title: "Campaigns",
  create: "Create a campaign",

  empty: {
    title: "No campaigns yet",
    body1: "Pick what you want to achieve and the rest is filled in for you.",
    body2:
      "Budget and terms stay editable while you build it, and nothing costs anything until you deposit.",
    cta: "Create your first campaign",
  },

  card: {
    review: (n) => `${n} to review`,
    payout: (n) => `${n} awaiting payout`,
    unsettled: (n) => `${n} unsettled orders`,
    noProduct: "No product set",
    meta: (terms, joined) => `${terms} payment terms \u00b7 ${joined} joined`,
    toFund: "To deposit",
    released: (funded) => `released / ${funded}`,
    fundHint: "Creators see it once it's deposited. Nothing costs anything before that.",
    fundCta: (amount) => `Deposit ${amount}`,
  },

  stats: {
    funded: "Total deposited",
    fundedHint: (active) => `${active} running \u00b7 converted to KRW`,
    released: "Released",
    releasedHint: "As much as performance confirmed \u00b7 converted to KRW",
    remaining: "Remaining",
    remainingHint: "Anything short comes back",
    todo: "Your turn",
    todoCount: (n) => `${n}`,
    todoWaiting: "Reviews and payouts are waiting",
    todoNone: "Nothing waiting on you",
  },
};
