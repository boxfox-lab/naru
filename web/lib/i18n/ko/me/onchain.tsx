/**
 * 체인에서 직접 확인 (`components/me/OnchainPanel.tsx`).
 *
 * 크리에이터 화면에서 **유일하게** 온체인 용어가 허용되는 자리다 (UX.md §6).
 * 접혀 있고, 펴는 사람은 그걸 보러 편 것이다.
 */
export const onchain = {
  loading: "체인에서 읽어오는 중…",
  summary: "체인에서 직접 확인",
  joined: "참여 기록됨",
  notJoined: "참여 전",
  frozen: "지급 보류 중",
  myTotal: (amount: string) => `내가 받은 ${amount}`,

  title: "앱이 아니라 컨트랙트에서 읽은 값",
  campaignNo: (id: number) => `캠페인 #${id}`,
  lead1: "누구나 같은 숫자를 볼 수 있어요. 금액은 컨트랙트가 세는 ",
  leadStrong: (symbol: string) => `${symbol} 수량`,
  lead2: " 그대로예요.",

  held: "보관 중인 대금",
  released: "지금까지 나간 대금",
  /* 줄마다 `남음`을 붙이면 같은 단어가 항목 수만큼 반복된다. 한 번만 말한다 */
  termsLeft: "항목별 남은 대금",
  termFallback: (index: number) => `항목 ${index}`,
  myPayouts: "내가 받은 기록",
  /* 접은 줄에 이미 0이 떠 있다. "없어요"를 또 쓰지 않고, 이 자리가 뭘 하는 곳인지 말한다 */
  myPayoutsEmpty: "정산될 때마다 여기에 기록이 하나씩 쌓여요",
  brandWallet: (short: string) => `대금을 예치한 광고주 지갑 ${short} ↗`,
};
