import type {fund as Ko} from "../../ko/app/fund";

export const fund: typeof Ko = {
  title: "Deposit the campaign budget",
  backToList: "Campaigns",
  notFound: "Campaign not found",
  notFoundBody: "It was deleted, or the address is wrong.",

  totalLabel: "Deposit",
  volatileNote1: "Depositing locks ",
  volatileNote2: ". If the price moves afterwards, the KRW figure moves with it.",

  fixedTitle: "What the deposit locks in",
  fixedLead:
    "The values below go into the contract along with the deposit. Neither NARU nor you can change them later to refuse payment.",

  gates: {
    title: "Eligibility",
    access: "Targeting",
    minTemp: "Minimum reputation temperature",
    minTempValue: (n) => `${n}° or higher`,
    minFollowers: "Minimum followers",
    minFollowersValue: (n) => `${n} or more`,
    categoryPlatform: "Category · platform",
    seats: "Seats",
    seatsValue: (n) => `${n}`,
    allowlist: "Invited",
    allowlistValue: (n) => `visible to ${n} only`,
  },

  period: {
    title: "Timing",
    note: (grace) =>
      `Once the claim grace period ends, unearned budget goes back to the advertiser. You cannot withdraw before close +${grace} days.`,
    deadline: "Recruiting closes",
    deadlineValue: (n) => `in ${n} days`,
    grace: "Claim grace period",
    graceValue: (n) => `close +${n} days`,
    dispute: "Dispute window",
    disputeValue: (n) => `close +${n} days`,
  },

  rulesTitle: "Draft rules",

  panel: {
    title: (symbol) => `Deposit ${symbol}`,
    realTx: "Real transaction",
    switchChain: "Switch to GIWA Sepolia first",
    short: (amount) => `${amount} short. The deposit would fail.`,
    minting: "Getting them…",
    mint: (symbol) => `Get test ${symbol}`,
    notMintable: "You have to fund this token into your wallet yourself.",
    walletNotFound: "No wallet found",
    step1: (symbol) => `[1/3] Sign the ${symbol} approval`,
    step2: "[2/3] Confirming the deposit transaction…",
    step3: "[3/3] Sign to publish the campaign details",
    submit: (amount) => `Deposit ${amount}`,
    metaFailed: (reason) =>
      `The deposit went through. Only publishing the campaign details failed — ${reason}`,
    chainOff:
      "The contract isn't deployed yet, so this deposit is handled on screen only. It switches to a real transaction once deployed, and until then no fake transaction links are made.",
    noTokenProject: (symbol) =>
      `There's no contract address for ${symbol}, so this deposit is handled on screen only.`,
    noTokenListed: (symbol) =>
      `The settlement token you picked (${symbol}) isn't deployed on GIWA Sepolia, so this deposit is handled on screen only.`,
    noTokenFix:
      " To deposit as a real transaction, pick KRWx or enter your own token's contract address.",
  },
};
