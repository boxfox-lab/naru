import type {errors as Ko} from "../ko/errors";

export const errors: typeof Ko = {
  attestor_disabled: "The oracle isn't configured, so your participation wasn't recorded on-chain.",
  no_session_address: "There's no payout address. Connect a wallet first.",
  not_reputation: "This campaign doesn't record participation on-chain.",
  unverifiable_platform:
    "Go to My record, connect your wallet and verify an account. Verifying confirms your follower count at the same time.",
  verify_platform: (platform) =>
    `This campaign needs a ${platform} account. Go to My record, connect your wallet and verify your ${platform} account. Verifying confirms your follower count at the same time.`,
  unverifiable_other: (fields) =>
    `There's no way to confirm ${fields} right now, so participation can't be recorded for this campaign.`,
  followers_ambiguous:
    "This platform reports your follower count rounded off, so we can't say for sure whether you clear this campaign's threshold. Campaigns with a lower threshold still go through.",

  unverifiable_payout:
    "Something this campaign requires isn't confirmed yet, so the payout didn't go through. Check your account verification under My record.",
  no_account_link: "There's no verified account for this platform. Verify it from My record first.",
  post_deleted: "There's no post there.",
  unsupported_host: "We can't read that link yet. Paste an X, Telegram, Naver Blog, or Farcaster link.",
  platform_disabled:
    "That platform isn't available to link yet. We can't verify it reliably right now, so we haven't opened it. X, Telegram, Naver Blog and Farcaster all work.",
  bad_post_url: "We couldn't make sense of that post link. Paste the link to a single post.",
  short_link: "Short links can't be read. Open it and paste the address it lands on.",
  sign_in_required: "You've been signed out. Sign in with your wallet again, then paste the same link.",
  rate_limited: "Too many checks in a row. Try again in a moment.",
  platform_mismatch: "The platform this campaign asks for isn't the one your verified account is on.",
  rules_failed:
    "What went up doesn't match the requirements, so the payout didn't go through. Fix the post and paste the same link again.",
  brief_missing: "This campaign's requirements aren't on-chain, so the rules can't be checked.",
  brief_mismatch: "The requirements published on-chain don't match the hash fixed at deposit time.",
  wrong_template: "This mission isn't claimed with a post.",
  awaiting_approval: "The advertiser's approval isn't on-chain yet. Try again after they approve.",

  preapproval_disabled: "Pre-approval isn't configured.",

  need_wallet_first: "Connect your payout wallet first. The account verification is tied to that address.",
  handle_taken: "That account is already tied to a different wallet. Sign in with the wallet you first verified it from.",
  identity_unreadable: "We couldn't read the existing verification records just now. Try again in a moment.",
  not_a_channel:
    "That isn't a channel. Anyone can post in a group, so it can't confirm it's you. Paste a post from a public channel.",
  forwarded_post: "That post was forwarded. Paste a link to a post you wrote yourself.",
  no_wallet_verification:
    "This wallet isn't connected to that account right now. Connect it in the Farcaster app and try again.",

  revert: {
    UnitCapReached: "You've already been paid for this term (per-person cap).",
    AttestationReused: "That attestation has already been used.",
    TermBudgetExhausted: "This term's budget is exhausted.",
    ClaimWindowClosed: "The claim window has closed.",
    UntrustedAttester: "Not an oracle this campaign trusts.",
    WrongSchema: "The attestation schema doesn't match the term's schema.",
    NotEligible: "Not eligible (joinCampaign is required first).",
    ScoreTooLow: "Reputation temperature is below the campaign's bar.",
    FollowersTooLow: "Follower count is below the campaign's bar.",
    CategoryMismatch: "Category doesn't match the campaign's criteria.",
    PlatformMismatch: "Platform doesn't match the campaign's criteria.",
    PreApprovalRequired: "This term needs the advertiser's approval first.",
    PreApprovalMissing: "The advertiser's approval isn't on-chain yet.",
    BriefMismatch: "The approved requirements differ from this term's requirements.",
  },
};
