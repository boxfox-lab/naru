/** 받은 대금 (`/me/earnings`) */
export const earnings = {
  title: "대금",
  /* 광고마다 정산 토큰이 달라서 수량을 더할 수 없다. 합계는 원화 환산이다 */
  balanceHint: "여러 광고를 합친 원화 환산 금액이에요",
  totalEarned: "지금까지 받은 대금",
  /*
   * 출금 절차가 없다는 걸 여기서 말한다. 이 줄이 없으면 "언제 찾나"를 찾게 된다.
   * 컨트랙트가 크리에이터 지갑으로 직접 보내므로 중간에 신청할 것이 없다.
   */
  paidToWallet: "대금은 확인될 때마다 지갑으로 바로 들어와요. 따로 신청할 게 없어요.",

  payoutsTitle: (n: number) => `정산 내역 ${n}건`,
  payoutsEmpty: "성과가 확인될 때마다 여기에 한 줄씩 쌓여요",
  units: (n: number) => `${n}건`,
  pastCampaign: "지난 광고",
};
