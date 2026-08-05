/** 크리에이터 홈 (`/me`) */
export const home = {
  /* `/me/earnings`의 같은 숫자와 라벨을 맞춘다. 다르게 부르면 다른 돈으로 읽힌다 */
  balance: "지금 뺄 수 있는 대금",
  withdraw: "출금하기",
  history: "내역 보기",

  live: (n: number) => `진행 중 ${n}건`,
  myTurn: (n: number) => `· 내 차례 ${n}건`,
  findMore: "광고 더 찾기 →",

  emptyTitle: "참여 중인 광고가 없어요",
  emptyBody: "대금이 미리 예치된 광고만 올라와요. 조건에 맞는 것부터 보여드려요.",
  emptyCta: "광고 찾아보기",

  doneSection: (n: number) => `끝난 광고 ${n}건`,
  footer: (handle: string, n: number) => `${handle} · 지금까지 ${n}건 완주했어요`,

  card: {
    earned: (amount: string) => `${amount} 받았어요`,
    /* 아직 안 받았지만 조건만 채우면 내 몫이다. `남음`이라 쓰면 공유 예산과 헷갈린다 */
    guaranteed: (amount: string) => `${amount} 받을 차례`,
    nothingYet: "아직 들어온 대금이 없어요",
    daysLeft: (n: number) => `${n}일 남음`,
    closed: "모집 마감",
    peers: (n: number) => `${n}명 참여`,
    rate: (label: string, unit: string, amount: string) => `${label} ${unit}당 ${amount}`,
  },
};
