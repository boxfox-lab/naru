import type {campaign as Ko} from "../../ko/app/campaign";

export const campaign: typeof Ko = {
  notFound: "Campaign not found",
  notFoundBody: "Check the address.",
  backToList: "Campaigns",

  needsFunding: {
    title: "Not deposited yet",
    body1: "It becomes visible to creators, and can take participants, once you deposit.",
    body2: "Nothing costs anything before that.",
    cta: (amount) => `Deposit ${amount}`,
  },

  publishMeta: {
    title: "Creators can't see this yet",
    body:
      "The money is deposited, but the campaign title and requirements haven't gone on-chain. The contract holds only the amounts and terms; the human-readable part is published separately. One signature does it.",
    publishing: "Publishing…",
    publish: "Publish campaign details",
    done: "Published. It shows up in the creator list shortly.",
    walletNotFound: "No wallet found",
  },

  summary: {
    joined: (n) => `${n} joined`,
    funded: "Deposited",
    released: "Released",
    remaining: "Remaining",
    onchainLine: (funded, released, left) =>
      `deposited ${funded} \u00b7 released ${released} \u00b7 left ${left}`,
    deadline: "Recruiting closes",
    deadlineLeft: (n) => `${n} days left`,
    deadlineDays: (n) => `${n} days`,
    grace: "Claim grace",
    dispute: "Dispute window",
    days: (n) => `${n} days`,
    token: "Settlement token",
    refundNote: (amount) =>
      `The remaining ${amount} comes back once recruiting closes and the claim grace period ends. Only what's earned is paid.`,
  },

  terms: {
    title: "KPIs",
    count: (n) => `${n} \u00b7 fixed`,
    unitLine: (price, unit, paid, left) =>
      `${price}/${unit} \u00b7 ${paid} ${unit} paid \u00b7 ${left} ${unit} still available`,
    retention: (days) => ` \u00b7 judged after ${days} days up`,
    source: (source) => `\u00b7 verified by ${source}`,
  },

  participants: {
    title: (n) => `${n} participants`,
    pendingReview: (n) => `${n} to review`,
    awaitingPayout: (n) => `${n} awaiting payout`,
    unsettled: (n) => `${n} unsettled orders`,
    emptyFunded: "Nobody has joined yet",
    emptyUnfunded: "Once deposited, it's shown to creators who meet the criteria",
    meta: (city, temp, followers) => `${city} \u00b7 ${temp}° \u00b7 ${followers} followers`,
    orders: (n) => ` \u00b7 ${n} orders`,
    paidLabel: "paid",

    observed: "Post confirmed automatically",
    openPost: "Open the post ↗",
    ownershipNote:
      "We confirmed the post exists and what it says. The creator's X account isn't linked yet, so account ownership is not confirmed.",

    collapse: "Collapse",
    reviewDraft: "Review the draft",
    payForPost: "Confirm the post and pay",
    settleOrders: (n) => `Settle ${n} orders`,
    rejectSent: (reason) => `Reason sent: ${reason}`,
    waitingDraft: "Waiting for a draft",
    waitingPost: "Approved. Waiting for the post",

    draftTitle: "Submitted draft",
    checksTitle: "Against the brief",
    approve: "Approve",
    requestChanges: "Request changes",
    defaultRejectReason: "Please check the requirements again",
    blocked: "Some requirements aren't met, so this can't be approved.",
    approveNote: "Approving alone doesn't pay. Payment follows the post being confirmed.",

    needWallet: "Connect a wallet and the approval is recorded on-chain too.",
    onchainFailed: "Couldn't record the approval on-chain. Try again before paying.",
    noRecipient: "This creator has no payout address yet, so nothing was recorded on-chain.",
  },

  conversions: {
    title: (code) => `Orders via the discount code \u00b7 ${code}`,
    noCode: "no code set",
    note:
      "In production Shopify sends the orders in, and payment follows confirmation automatically. Here the button stands in for an order arriving.",
  },

  brief: {
    title: "Brief",
    note: "Fixed at deposit time. It cannot be changed now.",
  },

  gates: {
    title: "Target creators",
    access: "Targeting",
    temp: "Reputation temperature",
    tempValue: (n) => `${n}° or higher`,
    followers: "Followers",
    followersValue: (n) => `${n} or more`,
    categoryPlatform: "Category · platform",
    allowlistNote: (n) => `Visible only to the ${n} creators you invited.`,
  },
};
