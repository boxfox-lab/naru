import type {profile as Ko} from "../../ko/me/profile";

export const profile: typeof Ko = {
  title: "My record",

  link: {
    label: "Linked accounts",
    followers: (n) => `${n} followers`,
    verified: "verified",
    none: "No accounts linked yet",
    unknown: "We couldn't read your linked accounts just now. Nothing has been unlinked.",
    needWallet: "Connect a wallet first",
    collapse: "Collapse",
    verify: "Verify",
    add: "Add an account",
    needWalletBody: "Connect your wallet above first. The verification is tied to that address.",
    choose: "Which account is it?",
    guide: {
      post: (name) =>
        `Post the code below from your ${name} account and paste that post's link here. Only someone who can post from that account could do it, which is what confirms it's you.`,
      bio: (name) =>
        `Put the code below in your ${name} account bio and paste your account link here. Only the owner can edit a bio, which is what confirms it's you. You can remove it once verified.`,
      wallet: (name) =>
        `If this wallet is connected to your ${name} account, no code is needed. Just paste your account link.`,
    },
    followersNote: "Your follower count is read at the same time, so there's nothing to type in.",
    checking: "Checking…",
    kept: "The result is kept on-chain, so verification survives signing in again.",
    onchainFailed: "The account checked out, but we couldn't record it on-chain. Try again before settlement.",
    deleted: "We found nothing at that link.",
    unreadable: "We couldn't read it just now. Try again in a moment.",
    noCode: (code) => `The code ${code} isn\u0027t there. Add it and try again.`,
    failed: "Couldn't verify that.",
    unsupported: "Instagram and YouTube can't be verified yet.",
  },

  wallet: {
    label: "Wallet for payouts",
    connecting: "Connecting…",
    connect: "Connect",
    note: "Payouts go to the wallet you signed in with. To change it, sign in again with that wallet.",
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
  signOut: "Sign out",
};
