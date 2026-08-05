import type {shared as Ko} from "../../ko/me/shared";

/**
 * Korean uses the softer 해요체 across the creator app and the formal 합니다체 in
 * the advertiser console. English carries that difference through sentence
 * length instead: short and direct here, fuller sentences in `app`.
 */
export const shared: typeof Ko = {
  tabs: {
    home: "My campaigns",
    find: "Find campaigns",
    earnings: "Earnings",
    profile: "My record",
  },
  balanceLabel: "My earnings",

  stage: {
    open: {label: "Not joined", todo: "Join"},
    joined: {label: "Joined", todo: "Get your draft reviewed"},
    review: {label: "In review", todo: ""},
    rejected: {label: "Draft needs changes", todo: "Revise and resend"},
    approved: {label: "Draft approved", todo: "Post it, then add the link"},
    ready: {label: "Your turn to post", todo: "Post it, then add the link"},
    posted: {label: "Being checked", todo: ""},
    earning: {label: "Settling", todo: ""},
    done: {label: "Finished", todo: ""},
  },

  steps: {
    join: "Join",
    review: "Review",
    post: "Post",
    settle: "Settle",
  },
};
