/** 캠페인 상세 (`/app/c/[id]`) */
export const campaign = {
  notFound: "캠페인을 찾을 수 없습니다",
  notFoundBody: "주소를 확인해 주세요.",
  backToList: "캠페인 목록",

  /* ── 아직 예치 전 ── */
  needsFunding: {
    title: "아직 예치하지 않았습니다",
    body1: "예치해야 크리에이터에게 보이고, 참여를 받을 수 있습니다.",
    body2: "예치 전까지 비용이 들지 않습니다.",
    cta: (amount: string) => `${amount} 예치하기`,
  },

  /* ── 예치는 됐는데 제목·규칙이 체인에 없다 ── */
  publishMeta: {
    title: "크리에이터에게 아직 안 보입니다",
    body:
      "대금은 예치됐지만 캠페인 제목과 요청사항이 체인에 올라가지 않았습니다. 컨트랙트는 금액과 조건만 담고, 사람이 읽는 내용은 따로 올려야 합니다. 서명 한 번이면 됩니다.",
    publishing: "공개 중…",
    publish: "캠페인 정보 공개",
    done: "공개했습니다. 잠시 뒤 크리에이터 목록에 올라옵니다.",
    walletNotFound: "지갑을 찾을 수 없습니다",
  },

  /* ── 요약 ── */
  summary: {
    joined: (n: number) => `참여 ${n}명`,
    funded: "예치",
    released: "집행",
    remaining: "남은 금액",
    onchainLine: (funded: string, released: string, left: string) =>
      `예치 ${funded} · 집행 ${released} · 남음 ${left}`,
    deadline: "모집 마감",
    deadlineLeft: (n: number) => `${n}일 남음`,
    deadlineDays: (n: number) => `${n}일`,
    grace: "청구 유예",
    dispute: "이의제기",
    days: (n: number) => `${n}일`,
    token: "정산 수단",
    refundNote: (amount: string) =>
      `남은 ${amount}은 모집 마감과 청구 유예가 끝나면 그대로 돌아옵니다. 채운 만큼만 지급됩니다.`,
  },

  /* ── 지급 항목 ── */
  terms: {
    title: "KPI",
    count: (n: number) => `${n}개 · 확정`,
    unitLine: (price: string, unit: string, paid: number, left: number) =>
      `${price}/${unit} · ${paid}${unit} 지급 · ${left}${unit} 더 가능`,
    retention: (days: number) => ` · ${days}일 유지 후 판정`,
    source: (source: string) => `· 검증 ${source}`,
  },

  /* ── 참여자 ── */
  participants: {
    title: (n: number) => `참여자 ${n}명`,
    pendingReview: (n: number) => `검토 대기 ${n}`,
    awaitingPayout: (n: number) => `지급 대기 ${n}`,
    unsettled: (n: number) => `미정산 주문 ${n}건`,
    emptyFunded: "아직 참여한 사람이 없습니다",
    emptyUnfunded: "예치하면 조건에 맞는 크리에이터에게 노출됩니다",
    meta: (city: string, temp: string, followers: string) => `${city} · ${temp}° · 팔로워 ${followers}`,
    orders: (n: number) => ` · 주문 ${n}건`,
    paidLabel: "지급됨",

    /*
     * 게시물을 우리가 직접 읽은 경우 그 근거를 남긴다. 광고주가 "확인했다"고
     * 눌러 준 게 아니라 서버가 본 것이라, 무엇을 봤는지 적지 않으면 자동 지급이
     * 그냥 마법으로 보인다.
     */
    observed: "게시물 자동 확인됨",
    openPost: "게시물 열기 ↗",
    /* 계정 연결이 없으면 "이 사람이 올렸다"까지는 말할 수 없다 */
    ownershipNote:
      "글의 내용과 존재는 확인했습니다. 크리에이터의 X 계정 연결은 아직이라 계정 소유까지는 확인하지 못합니다.",

    collapse: "접기",
    reviewDraft: "초안 검토하기",
    payForPost: "게시 확인하고 지급",
    settleOrders: (n: number) => `주문 ${n}건 정산`,
    rejectSent: (reason: string) => `보낸 사유: ${reason}`,
    waitingDraft: "초안을 기다리는 중입니다",
    waitingPost: "승인했습니다. 게시를 기다리는 중입니다",

    draftTitle: "보내온 초안",
    checksTitle: "브리프 대조",
    approve: "승인",
    requestChanges: "수정 요청",
    defaultRejectReason: "요청사항을 다시 확인해 주세요",
    blocked: "충족하지 못한 항목이 있어 승인할 수 없습니다.",
    approveNote: "승인만으로는 지급되지 않습니다. 게시물이 확인돼야 지급됩니다.",

    /* 승인을 체인에 남기는 경로가 막혔을 때 */
    needWallet: "지갑을 연결하면 승인을 체인에도 남깁니다.",
    onchainFailed: "승인을 체인에 남기지 못했습니다. 지급 전에 다시 시도해 주세요.",
    /* 크리에이터가 받을 주소를 아직 안 만들었다 */
    noRecipient: "이 크리에이터의 수취 주소가 아직 없어 체인에는 남기지 못했습니다.",
  },

  /* ── 외부 데이터 유입 ── */
  conversions: {
    title: (code: string) => `할인코드 주문 유입 · ${code}`,
    noCode: "코드 미설정",
    note:
      "실제로는 Shopify가 주문을 보내오고, 확인되는 즉시 자동 지급됩니다. 여기서는 유입 시점을 버튼으로 대신합니다.",
  },

  /* ── 브리프 ── */
  brief: {
    title: "브리프",
    note: "예치할 때 확정됐습니다. 지금은 바꿀 수 없습니다.",
  },

  /* ── 참여 조건 ── */
  gates: {
    title: "타겟 크리에이터",
    access: "타게팅",
    temp: "평판 온도",
    tempValue: (n: number) => `${n}° 이상`,
    followers: "팔로워",
    followersValue: (n: string) => `${n} 이상`,
    categoryPlatform: "분야 · 플랫폼",
    allowlistNote: (n: number) => `지명한 ${n}명에게만 보입니다.`,
  },
};
