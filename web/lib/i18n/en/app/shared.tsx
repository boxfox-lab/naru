import type {shared as Ko} from "../../ko/app/shared";

export const shared: typeof Ko = {
  nav: {
    campaigns: "Campaigns",
    billing: "Settlement",
    settings: "Settings",
  },
  resetSample: "Reset tour data",

  status: {
    draft: "Draft",
    funding: "Awaiting deposit",
    active: "Running",
    closed: "Closed",
  },

  participantStage: {
    joined: "Joined",
    ready: "Awaiting post",
    review: "Draft submitted",
    rejected: "Changes requested",
    approved: "Approved \u00b7 awaiting post",
    posted: "Posted",
    paid: "Paid",
  },

  untitled: "Untitled campaign",
};
