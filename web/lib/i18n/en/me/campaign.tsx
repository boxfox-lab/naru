import type {campaign as Ko} from "../../ko/me/campaign";

export const campaign: typeof Ko = {
  notFound: "Campaign not found",
  notFoundBody: "It's gone, or the address is wrong. Try again from your campaign list.",
  backJoined: "Campaigns I've joined",
  backFind: "Find campaigns",

  settledTag: "Settled",

  how: {
    post: "Paste the link and NARU reads the post to confirm it",
    retention: "NARU checks periodically that the post hasn't been deleted",
    conversion: "Orders through your own discount code, settled per order",
    install: "Confirmed installs",
    engagement: "How many people the X post reached",
    visitors: "Visits that came through the link",
    referral: "New wallets created",
    tvl: "Deposits that came through your referral",
    volume: "Trading volume from the people you brought",
    follower: "Followers gained during the campaign and kept",
  },

  whatToDo: (platform, units, unit, amount) =>
    `Post ${units} ${unit} on ${platform} and get ${amount}`,
  rate: (label, unit, amount) => `${label} ${amount} per ${unit}`,
  poolLeft: (amount) => `(${amount} left in the budget)`,
  minFollowers: (n) => `${n}+ followers`,
  seats: (seats, peers) => `${seats} seats · ${peers} joined`,

  earned: "Received",
  pool: "Shared budget",
  guaranteedJoined: "Coming to you",
  guaranteedOpen: "Yours once you meet the terms",
  closed: "This campaign is over",
  dday: (n) => `${n} days to the deadline`,
  recruitClosed: "Recruiting has closed",

  postedTitle: "Your post",
  open: "Open ↗",

  join: {
    title: "Can you join",
    blocked: "You don't meet the criteria",
    busy: "Joining…",
    cta: "Join",
  },

  draft: {
    title: "Get checked before you post",
    toFix: (n) => `${n} to fix`,
    rulesPass: "Rule check passed",
    lead: "Post exactly what passes here and the money goes out. Nothing changes after you post.",
    fixFirst: (n) => `Fix ${n} things to send it`,
    submit: "Send the draft for review",
    titleAuto: "Match the rules before you post",
    leadAuto:
      "There is no approval to wait for on this one. Pass the rules and you can post right away — the same rules run again on what you posted, and that is what releases the money.",
    submitAuto: "Lock this in and go post",
    seed: (code, product) => `15% off with the code ${code}!

A month with ${product}. It's vegan-certified,
so even my sensitive skin handled it fine.

Three drops at night, mostly on the dry patches.`,
    seedCode: "CODE",
    seedProduct: "the product",
  },

  checkState: {
    pass: "Met",
    fail: "Not met",
    later: "Not judged yet",
  },

  post: {
    reviewedTitle: "Your draft passed",
    directTitle: "Go ahead and post",
    reviewedBody: "Post exactly what was reviewed, then paste the post's link.",
    directBody:
      "This campaign has no advertiser review. Post per the requirements below, then paste the link.",
    observable: " It's checked the moment you paste it, and if it passes the posting fee lands right away.",
    needAccountTitle: (platform: string) => `Link your ${platform} account first`,
    needAccountBody:
      "We have to confirm the post came from your account before money goes out. Once is enough.",
    needAccountLink: "My record → link it under Account",
    authorMismatch: (author, mine) =>
      `That post is from @${author}. Paste the link to a post from your linked account (@${mine}).`,
    authorNotMine: (author) =>
      `That post is from ${author}. Paste the link to a post from the account you verified.`,
    notAuthored: "That post was forwarded. Paste the link to a post written on this channel.",
    mismatch: "What went up differs from what was reviewed",
    mismatchHint: (author) =>
      `Fix the post and paste the same link again. We checked it against @${author}.`,
    unreadTitle: "We couldn't read the post just now",
    unreadBody: " · Nothing is wrong with what you posted. Submit it as-is and the advertiser checks it by eye.",
    submitPlain: "Submit it as-is",
    checking: "Checking the post…",
    verifyAndPay: "Verify and get settled",
    sendUrl: "Send the link",
    noServer: "Couldn't reach the checking server",
    noPost: "There's no post at that link. Check the address.",
    cannotCheck: "Can't check it right now",
    awaitingApproval: "The advertiser's approval isn't on-chain yet. The money goes out as soon as it is.",
    noAccountLink:
      "We couldn't confirm a verified account on the platform this campaign asks for. Verify it under My record → Account.",
    platformMismatch:
      "That post isn't on the platform this campaign asks for. Paste a link to a post on that platform.",
    capReached: "You've already received everything this campaign pays you. Leave the post up.",
    capUnknown: "We couldn't check how many you have left",
  },

  waitReview: {
    title: "The advertiser is reading your draft",
    body: "If it passes, a field for the post link opens right here. If anything needs changing, it comes back with what to change.",
  },
  waitPosted: {
    title: "We're checking the post you made",
    body: "The posting fee lands as soon as the check finishes.",
  },

  about: {
    title: "About this campaign",
    lead: "Notes the advertiser wrote for context. Payment is decided only by the requirements below.",
    why: "Why they're running it",
    wanted: "Who they're looking for",
  },

  brand: {
    label: "Advertiser",
    noAbout: "They didn't write an introduction. The money is already deposited and goes out per the terms below.",
    others: "Other campaigns from them →",
  },

  terms: {
    title: "What you get paid for",
    lead: "These terms were fixed when the campaign opened. The advertiser can't change them or refuse to settle.",
    perUnit: (unit) => `per ${unit} `,
    received: (amount) => `${amount} received`,
    retentionProgress: (needed, passed, left) =>
      `${passed} of ${needed} days done · ${left} more days and it lands`,
    retentionStart: (needed) => `Leave it up ${needed} days after posting and it lands`,
    fixedPending: "Post exactly what passed review and this is guaranteed",
    confirmed: (units, unit, amount) => `${units} ${unit} confirmed · ${amount} received`,
    poolLeft: (amount) => `${amount} left in the budget`,
  },

  rules: {
    title: "What you have to do",
    lead: "Meet all of these to pass review. Nothing outside this list can stop you being paid.",
  },
};
