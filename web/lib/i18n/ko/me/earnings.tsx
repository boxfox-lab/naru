/** 대금과 출금 (`/me/earnings`) */
export const earnings = {
  title: "대금",
  /* `/me` 홈의 같은 숫자와 라벨을 맞춘다. 다르게 부르면 다른 돈으로 읽힌다 */
  balance: "지금 뺄 수 있는 대금",
  /* 광고마다 정산 토큰이 달라서 수량을 더할 수 없다. 합계는 원화 환산이다 */
  balanceHint: "여러 광고를 합친 원화 환산 금액이에요",
  totalEarned: "지금까지 정산받은 대금",
  totalWithdrawn: "이미 출금한 대금",
  withdraw: "출금하기",
  nothingToWithdraw: "뺄 수 있는 대금이 없어요",

  form: {
    title: "출금하기",
    amount: "금액",
    max: (amount: string) => `최대 ${amount}`,
    tooMuch: "잔액보다 많이 뺄 수 없어요.",
    bank: "은행",
    /** 은행 이름은 상호라 번역하지 않는다 */
    banks: ["국민", "신한", "하나", "우리", "농협", "카카오뱅크", "토스뱅크", "Nubank", "Wise"],
    holder: "예금주",
    accountNumber: "계좌번호",
    change: "바꾸기",
    close: "닫기",
    submit: (amount: string) => `${amount} 출금`,
  },

  payoutsTitle: (n: number) => `정산 내역 ${n}건`,
  payoutsEmpty: "성과가 확인될 때마다 여기에 한 줄씩 쌓여요",
  units: (n: number) => `${n}건`,
  pastCampaign: "지난 광고",

  withdrawalsTitle: (n: number) => `출금 내역 ${n}건`,
  /* 태그는 상태 이름이다. 문장으로 쓰면 옆 금액과 한 줄에서 부딪힌다 */
  sent: "보냄",
  pending: "처리 중",
};
