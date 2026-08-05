/** 예산 예치 (`/app/c/[id]/fund`) */
export const fund = {
  title: "캠페인 예산 예치",
  backToList: "캠페인 목록",
  notFound: "캠페인을 찾을 수 없습니다",
  notFoundBody: "삭제되었거나 주소가 잘못되었습니다.",

  totalLabel: "예치 금액",
  volatileNote1: "예치하는 순간 ",
  volatileNote2: "이 묶입니다. 이후 시세가 움직이면 원화로 환산한 값도 같이 움직입니다.",

  /*
   * 예치는 되돌릴 수 없는 자리다. 여기서 무엇이 고정되는지 일반론으로 적어 두면
   * ("돈이 묶입니다") 정작 이 캠페인에 무엇을 걸었는지는 만들 때 화면을 떠난 뒤로
   * 다시 볼 데가 없다. 그래서 약속이 아니라 이 캠페인의 설정값을 그대로 보여준다.
   */
  fixedTitle: "예치하면 바꿀 수 없는 것",
  fixedLead:
    "아래 값은 예치와 함께 컨트랙트에 들어갑니다. NARU도 광고주도 나중에 바꿔서 지급을 거부할 수 없습니다.",

  gates: {
    title: "참여 조건",
    access: "타게팅",
    minTemp: "최소 평판 온도",
    minTempValue: (n: number) => `${n}° 이상`,
    minFollowers: "최소 팔로워 수",
    minFollowersValue: (n: string) => `${n} 이상`,
    categoryPlatform: "활동 분야 · 플랫폼",
    seats: "모집 인원",
    seatsValue: (n: number) => `${n}명`,
    allowlist: "지명",
    allowlistValue: (n: number) => `${n}명에게만 노출`,
  },

  /*
   * 회수 시점을 정확히 적는다. 마감 직후가 아니라 청구 유예까지 지나야 한다
   * (PROTOCOL.md §7.1). 유예가 없으면 마감 직전 성과가 어테스테이션 전에
   * 회수돼서, 우리가 없앴다고 말하는 리스크가 그대로 살아난다.
   */
  period: {
    title: "기간",
    note: (grace: number) =>
      `청구 유예가 끝나면 달성되지 않은 예산이 광고주에게 반환됩니다. 마감 +${grace}일 이전에는 회수할 수 없습니다.`,
    deadline: "모집 마감",
    deadlineValue: (n: number) => `${n}일 뒤`,
    grace: "청구 유예",
    graceValue: (n: number) => `마감 +${n}일`,
    dispute: "이의 제기",
    disputeValue: (n: number) => `마감 +${n}일`,
  },

  rulesTitle: "원고 규칙",

  panel: {
    title: (symbol: string) => `${symbol} 예치`,
    realTx: "실제 트랜잭션",
    switchChain: "GIWA Sepolia로 전환이 필요합니다",
    short: (amount: string) => `${amount} 모자랍니다. 예치가 실패합니다.`,
    minting: "받는 중…",
    /* KRWx 말고도 받아갈 수 있게 됐다. 심볼을 박아 두지 않는다 */
    mint: (symbol: string) => `테스트 ${symbol} 받기`,
    notMintable: "이 토큰은 지갑에 직접 채워야 합니다.",
    walletNotFound: "지갑을 찾을 수 없습니다",
    /* 지갑 팝업이 여러 번 뜬다. 몇 번째인지와 무엇에 서명하는지를 같이 적는다 */
    step1: (symbol: string) => `[1/3] ${symbol} 사용 승인 서명`,
    step2: "[2/3] 예치 트랜잭션 확정 중…",
    step3: "[3/3] 캠페인 정보 공개 서명",
    submit: (amount: string) => `${amount} 예치하기`,
    metaFailed: (reason: string) => `예치는 끝났습니다. 캠페인 정보 공개만 실패했습니다 — ${reason}`,
    chainOff:
      "컨트랙트가 아직 배포되지 않아 이 예치는 화면에서만 처리됩니다. 배포 후 실제 트랜잭션으로 전환되며, 그때까지 거짓 트랜잭션 링크를 만들지 않습니다.",
    /* 고른 정산 수단이 GIWA에 없다. 없는 주소로 서명을 시키지 않는다 */
    noTokenProject: (symbol: string) =>
      `${symbol}의 컨트랙트 주소가 없어 이 예치는 화면에서만 처리됩니다.`,
    noTokenListed: (symbol: string) =>
      `고른 정산 수단(${symbol})이 GIWA Sepolia에 배포돼 있지 않아 이 예치는 화면에서만 처리됩니다.`,
    noTokenFix: " 실제 트랜잭션으로 예치하려면 KRWx를 고르거나, 자체 토큰의 컨트랙트 주소를 넣으세요.",
  },
};
