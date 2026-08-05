import type {find as Ko} from "../../ko/me/find";

export const find: typeof Ko = {
  title: "Find campaigns",
  allCategories: "All",

  sorts: {
    deadline: "Closing soon",
    guaranteed: "Highest guaranteed",
    total: "Largest total",
    fresh: "Newest",
  },

  summaryMobile1: (open) => `${open} open · you can join `,
  summaryMobileFit: (n) => `${n}`,
  summaryMobile2: " of them right now.",
  summaryMobile3: "Deposited and waiting: ",
  summaryMobile4: " (converted to KRW).",
  statLocked: "Deposited and waiting",
  statLockedHint: (n) => `${n} campaigns open · converted to KRW`,
  statOpen: "Open to you now",
  statOpenValue: (n) => `${n}`,
  statOpenNone: (total) => `Meet the criteria to unlock these (${total} in total)`,
  statOpenSome: (total) => `out of ${total}`,
  statGuaranteed: "Guaranteed if you join them all",
  statGuaranteedHint: "Performance terms excluded · converted to KRW",

  searchPlaceholder: "Search by advertiser, product, or platform",
  fitCount: (n) => `${n} campaigns open to you`,

  emptySearch: "Nothing matches what you're looking for",
  emptyNeedsX: "Verify your X account to open up more campaigns",
  emptyLocked: "Everything open right now has criteria you don't meet yet",
  emptyNone: "Nothing to join right now",
  emptySearchBody: "Try a different category or clear the search.",
  emptyNoneBody: "New campaigns show up here as they open.",
  emptyNeedsXBody: (n) =>
    `${n} open campaigns look at a minimum follower count. Verifying your X account confirms your followers, which opens the ones you qualify for.`,
  emptyLockedBody: (n) =>
    `${n} campaigns are open but the criteria don't match. You can see what's missing below.`,
  clearFilters: "Clear filters",
  verifyX: "Verify your X account",
  showLocked: "See locked campaigns",

  lockedTitle: (n) => `${n} campaigns you don't qualify for yet`,
  lockedHint: "We've written down what's missing and by how much",
  collapse: "Collapse",
  expand: "Expand",

  hiddenNoMeta: (n) =>
    `${n} campaigns are deposited on-chain but the advertiser hasn't published the details yet, so they're not listed. They show up once published.`,
  hiddenNotOurs: (n) =>
    `${n} are campaigns NARU can't confirm performance for. Meeting the criteria wouldn't release the money automatically, so we don't recommend them.`,

  card: {
    depositConfirmed: "Deposit confirmed",
    guaranteed: "yours once you meet the terms",
    pool: "shared budget",
    rate: (label, unit, amount) => `${label} ${amount} per ${unit}`,
    estimate: (amount) => `Around ${amount} at your usual numbers`,
    estimateBasis: (label, units, unit) => ` · past ${label} averaged ${units} ${unit}`,
    seatsLeft: (total, left) => `${left} of ${total} seats left`,
    seatsFull: "Seats full",
    daysLeft: (n) => ` · ${n} days left`,
    detail: "See details",
    join: "Join",
    joinFull: "Seats are full",
  },
};
