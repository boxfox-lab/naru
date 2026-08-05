/** 광고 찾기 (`/me/find`) */
export const find = {
  title: "광고 찾기",
  allCategories: "전체",

  sorts: {
    deadline: "마감 임박",
    guaranteed: "확정 대금 높은 순",
    total: "전체 대금 큰 순",
    fresh: "새로 올라온 순",
  },

  /* ── 요약 ── */
  summaryMobile1: (open: number) => `모집 중 ${open}건 · 지금 참여할 수 있는 건 `,
  summaryMobileFit: (n: number) => `${n}건`,
  summaryMobile2: "이에요.",
  summaryMobile3: "예치돼 기다리는 대금 ",
  summaryMobile4: " (원화 환산).",
  /* 광고마다 정산 토큰이 달라서 수량을 더할 수 없다. 합계만 원화로 환산한다 */
  statLocked: "예치돼 기다리는 대금",
  statLockedHint: (n: number) => `모집 중인 광고 ${n}건 · 원화 환산`,
  statOpen: "지금 참여할 수 있는 광고",
  statOpenValue: (n: number) => `${n}건`,
  /* 0건일 때 왜 0인지가 여기 없으면 목록이 빈 이유를 아래까지 내려가야 안다 */
  statOpenNone: (total: number) => `참여 조건을 채워야 열려요 (전체 ${total}건)`,
  statOpenSome: (total: number) => `전체 ${total}건 중`,
  statGuaranteed: "전부 참여하면 받는 확정 대금",
  statGuaranteedHint: "성과분 제외 · 원화 환산",

  searchPlaceholder: "브랜드, 제품, 플랫폼으로 찾기",
  fitCount: (n: number) => `참여할 수 있는 광고 ${n}건`,

  /* ── 빈 화면 ── */
  emptySearch: "찾으시는 조건에 맞는 광고가 없어요",
  /*
   * 빈 화면의 제목은 상태가 아니라 다음 행동이어야 한다.
   * `조건이 맞아야 열리는 광고만 있어요`는 사실이지만, 읽고 나서 뭘 해야 하는지는
   * 그 아래 두 문단을 더 읽어야 알 수 있었다.
   */
  emptyNeedsX: "X 계정을 인증하고 더 많은 캠페인에 참여해보세요",
  emptyLocked: "조건이 맞아야 열리는 광고만 있어요",
  emptyNone: "지금은 참여할 광고가 없어요",
  emptySearchBody: "분야를 바꾸거나 검색어를 지워보세요.",
  emptyNoneBody: "새 광고가 열리면 여기에 올라와요.",
  /* `즉시 열립니다`로 쓰지 않는다. 인증해도 팔로워가 모자라면 안 열린다 */
  emptyNeedsXBody: (n: number) =>
    `모집 중인 광고 ${n}건이 최소 팔로워 조건을 봐요. X 계정을 인증하면 팔로워가 확인돼서, 조건을 채운 광고가 열려요.`,
  emptyLockedBody: (n: number) =>
    `모집 중 ${n}건이 있지만 조건이 맞지 않아요. 아래에서 무엇이 모자란지 볼 수 있어요.`,
  clearFilters: "조건 지우기",
  verifyX: "X 계정 인증하기",
  showLocked: "잠긴 광고 보기",

  lockedTitle: (n: number) => `아직 조건이 안 맞는 광고 ${n}건`,
  lockedHint: "무엇이 얼마나 모자란지 적어 뒀어요",
  collapse: "접기",
  expand: "펼치기",

  /* 목록에 못 세운 것을 밝힌다. 조용히 빼면 "예치된 대금" 합계와 어긋난다 */
  hiddenNoMeta: (n: number) =>
    `체인에 예치된 광고 ${n}건은 광고주가 아직 상세를 공개하지 않아 목록에 없어요. 공개되면 여기 올라와요.`,
  hiddenNotOurs: (n: number) =>
    `${n}건은 NARU가 성과를 확인해 줄 수 없는 광고예요. 조건을 채워도 대금이 자동으로 나가지 않아서 권하지 않아요.`,

  /* ── 카드 ── */
  card: {
    depositConfirmed: "예치 확인됨",
    /* 게시 항목이 없는 광고도 있다(유지만 있는 경우). "올리면"으로 못 박지 않는다 */
    guaranteed: "조건 채우면 내 몫",
    pool: "나눠 갖는 예산",
    rate: (label: string, unit: string, amount: string) => `${label} ${unit}당 ${amount}`,
    /* `예상`을 빼면 확정 금액으로 읽힌다. 지난 실적을 이 단가로 환산한 추정이다 */
    estimate: (amount: string) => `내 실적이면 예상 ${amount}`,
    estimateBasis: (label: string, units: number, unit: string) =>
      ` · 지난 ${label} 평균 ${units}${unit}`,
    seatsLeft: (total: number, left: number) => `${total}자리 중 ${left}자리 남음`,
    seatsFull: "자리 마감",
    daysLeft: (n: number) => ` · ${n}일 남음`,
    detail: "자세히 보기",
    join: "참여하기",
    joinFull: "자리가 찼어요",
  },
};
