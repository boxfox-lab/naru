import type {earnings as Ko} from "../../ko/me/earnings";

export const earnings: typeof Ko = {
  title: "Earnings",
  balanceHint: "Converted to won across campaigns",
  totalEarned: "Paid out so far",
  paidToWallet: "Payouts land in your wallet as soon as they clear. There is nothing to request.",

  payoutsTitle: (n) => `${n} payouts`,
  payoutsEmpty: "Each verified result adds a line here",
  units: (n) => `${n}`,
  pastCampaign: "Past campaign",
};
