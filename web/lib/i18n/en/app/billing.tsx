import type {billing as Ko} from "../../ko/app/billing";

export const billing: typeof Ko = {
  title: "Settlement",
  stats: {
    total: "Total paid out",
    totalHint: "Converted to KRW",
    count: "Payouts",
    countValue: (n) => `${n}`,
    withholding: "Withholding tax",
    withholdingValue: "Not applicable",
  },
  noticeStrong: "Payments to creators resident abroad for services performed abroad",
  noticeRest:
    " are not subject to domestic withholding or tax invoices. We compile only the transaction records your accounting needs.",
  noticeSub:
    "Check the tax treatment with your own advisor. NARU compiles records and does not give tax advice.",
  exports: {
    payouts: {label: "Payout history", desc: "Date, amount, and evidence per creator"},
    campaigns: {label: "Per-campaign spend", desc: "Deposit, release, and refund summary"},
    proof: {label: "Performance evidence", desc: "Post URLs, order counts, confirmation times"},
    ledger: {label: "Transaction ledger", desc: "CSV for accounting import"},
  },
  empty: "Records collect here once payouts start",
  table: ["Date", "Creator", "Term", "Units", "Amount"],
  csvHeader: "Date,Creator,Campaign,Payment term,Units,Amount (KRW)",
};
