import type {errors as Ko} from "../ko/errors";

export const errors: typeof Ko = {
  attestor_disabled: "The attestor isn't configured, so your participation wasn't recorded on-chain.",
  no_session_address: "There's no payout address. Connect a wallet first.",
  not_reputation: "This campaign doesn't record participation on-chain.",
  unverifiable_platform:
    "Go to My record, connect your wallet and verify your X account. Verifying confirms your follower count at the same time.",
  unverifiable_other: (fields) =>
    `There's no way to confirm ${fields} right now, so participation can't be recorded for this campaign.`,

  no_x_link: "Your X account link isn't confirmed.",
  post_deleted: "There's no post there.",
  brief_missing: "This campaign's requirements aren't on-chain, so the rules can't be checked.",
  brief_mismatch: "The requirements published on-chain don't match the hash fixed at deposit time.",
  awaiting_approval: "The advertiser's approval isn't on-chain yet. Try again after they approve.",

  preapproval_disabled: "Pre-approval isn't configured.",

  need_wallet_first: "Connect your payout wallet first. The account verification is tied to that address.",

  revert: {
    UnitCapReached: "You've already been paid for this term (per-person cap).",
    AttestationReused: "That attestation has already been used.",
    TermBudgetExhausted: "This term's budget is exhausted.",
    ClaimWindowClosed: "The claim window has closed.",
    UntrustedAttester: "Not an attester this campaign trusts.",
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
