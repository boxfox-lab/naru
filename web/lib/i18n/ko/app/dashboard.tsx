/** 캠페인 목록 (`/app`) */
export const dashboard = {
  title: "캠페인",
  create: "캠페인 만들기",

  empty: {
    title: "아직 캠페인이 없습니다",
    body1: "무엇을 이루고 싶은지만 고르면 나머지는 채워드립니다.",
    body2: "예산과 조건은 만들면서 바꿀 수 있고, 예치 전까지 비용이 들지 않습니다.",
    cta: "첫 캠페인 만들기",
  },

  card: {
    review: (n: number) => `검토 ${n}건`,
    payout: (n: number) => `지급 대기 ${n}건`,
    unsettled: (n: number) => `미정산 주문 ${n}건`,
    noProduct: "제품 미지정",
    meta: (terms: number, joined: number) => `지급 항목 ${terms}개 · 참여 ${joined}명`,
    /* 예치 전에는 집행이 있을 수 없다. 0을 크게 띄우는 대신 예치할 금액을 적는다 */
    toFund: "예치 예정",
    released: (funded: string) => `집행 / ${funded}`,
    fundHint: "예치해야 크리에이터에게 보입니다. 예치 전까지 비용이 들지 않습니다.",
    fundCta: (amount: string) => `${amount} 예치하기`,
  },

  stats: {
    /* 캠페인마다 토큰이 달라서 수량을 더할 수 없다. 합계만 원화로 환산한다 */
    funded: "예치 총액",
    fundedHint: (active: number) => `진행 중 ${active}건 · 원화 환산`,
    released: "집행",
    releasedHint: "성과가 확인된 만큼 · 원화 환산",
    remaining: "남은 금액",
    remainingHint: "미달분은 반환됩니다",
    todo: "내 차례",
    todoCount: (n: number) => `${n}건`,
    todoWaiting: "검토·지급을 기다립니다",
    todoNone: "기다리는 일이 없습니다",
  },
};
