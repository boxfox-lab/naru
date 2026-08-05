import type {earnings as Ko} from "../../ko/me/earnings";

export const earnings: typeof Ko = {
  title: "Earnings",
  balance: "Available to withdraw",
  balanceHint: "Converted to KRW across all your campaigns",
  totalEarned: "Settled to you so far",
  totalWithdrawn: "Already withdrawn",
  withdraw: "Withdraw",
  nothingToWithdraw: "Nothing to withdraw",

  form: {
    title: "Withdraw",
    amount: "Amount",
    max: (amount) => `up to ${amount}`,
    tooMuch: "You can't withdraw more than your balance.",
    bank: "Bank",
    banks: ["국민", "신한", "하나", "우리", "농협", "카카오뱅크", "토스뱅크", "Nubank", "Wise"],
    holder: "Account holder",
    accountNumber: "Account number",
    change: "Change",
    close: "Close",
    submit: (amount) => `Withdraw ${amount}`,
  },

  payoutsTitle: (n) => `${n} settlements`,
  payoutsEmpty: "A line lands here each time a result is confirmed",
  units: (n) => `${n}`,
  pastCampaign: "A past campaign",

  withdrawalsTitle: (n) => `${n} withdrawals`,
  sent: "Sent",
  pending: "Processing",
};
