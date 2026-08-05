import type {onchain as Ko} from "../../ko/me/onchain";

export const onchain: typeof Ko = {
  loading: "Reading from the chain…",
  summary: "Check it on-chain yourself",
  joined: "Recorded on-chain",
  notJoined: "Not joined",
  frozen: "Payouts on hold",
  myTotal: (amount) => `${amount} to you`,

  title: "Read from the contract, not from this app",
  campaignNo: (id) => `Campaign #${id}`,
  lead1: "Anyone can see the same numbers. Amounts are the ",
  leadStrong: (symbol) => `${symbol} quantity`,
  lead2: " the contract counts, as-is.",

  held: "Held in escrow",
  released: "Released so far",
  termsLeft: "Left per term",
  termFallback: (index) => `Term ${index}`,
  myPayouts: "What you've received",
  myPayoutsEmpty: "A record lands here each time you're settled",
  brandWallet: (short) => `Advertiser wallet that deposited it: ${short} ↗`,
};
