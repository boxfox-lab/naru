import type {profile as Ko} from "../../ko/me/profile";

export const profile: typeof Ko = {
  title: "My record",

  x: {
    label: "X account",
    followers: (n) => `${n} followers`,
    needWallet: "Connect a wallet first",
    collapse: "Collapse",
    verify: "Verify",
    needWalletBody: "Connect your wallet above first. The verification is tied to that address.",
    guide:
      "Post the code below from your X account and paste that post's link here. Only someone who can post from that account could do it, which is what confirms it's you. Your follower count is read at the same time, so there's nothing to type in.",
    checking: "Checking…",
    kept: "The result is kept on-chain, so verification survives signing in again. You can delete the post afterwards.",
    onchainFailed: "The account checked out, but we couldn't record it on-chain. Try again before settlement.",
    deleted: "There's no post at that link.",
    unreadable: "We couldn't read it from X just now. Try again in a moment.",
    noCode: (code) => `That post doesn\u0027t contain ${code}. Paste the link to a post that includes the code.`,
    failed: "Couldn't verify that.",
  },

  wallet: {
    label: "Wallet for payouts",
    connecting: "Connecting…",
    connect: "Connect",
    note: "Sign in with a wallet and payments come to that address. It can't be connected during the tour.",
  },

  statCompleted: "Completed",
  statCompletedValue: (n) => `${n}`,
  statRetention: "Posts kept up",
  statTotal: "Settled to date",
  statTotalHint: "converted to KRW",
  tempNote:
    "It goes up when you finish a campaign, and down when you delete a post earlier than agreed. A higher temperature opens campaigns with better terms.",

  recordsTitle: "Campaigns you finished",
  recordsEmpty: "Finish one campaign and it starts collecting here",
  completedFallback: "Completed",
  portable: "This record stays yours if you leave NARU. You can show it to the next advertiser as-is.",

  accountTitle: "Account",
  email: "Email",
  noEmail: "You came in with a wallet, so there's no email on file",
  payoutAccount: "Payout account",
  registerAccount: "Add an account",
  signOut: "Sign out",
  resetSample: "Reset tour data",
};
