import type {home as Ko} from "../../ko/me/home";

export const home: typeof Ko = {
  balance: "Available to withdraw",
  withdraw: "Withdraw",
  history: "See history",

  live: (n) => `${n} in progress`,
  myTurn: (n) => `· ${n} on you`,
  findMore: "Find more campaigns →",

  emptyTitle: "You haven't joined any campaigns",
  emptyBody: "Only campaigns with the money already deposited show up here. We list the ones you qualify for first.",
  emptyCta: "Browse campaigns",

  doneSection: (n) => `${n} finished`,
  footer: (handle, n) => `${handle} · ${n} campaigns completed so far`,

  card: {
    earned: (amount) => `${amount} received`,
    guaranteed: (amount) => `${amount} coming to you`,
    nothingYet: "Nothing has come in yet",
    daysLeft: (n) => `${n} days left`,
    closed: "Closed",
    peers: (n) => `${n} joined`,
    rate: (label, unit, amount) => `${label} ${amount} per ${unit}`,
  },
};
