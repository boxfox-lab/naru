/** 내 기록 (`/me/profile`) */
export const profile = {
  title: "내 기록",

  /* ── X 계정 인증 ── */
  x: {
    label: "X 계정",
    followers: (n: string) => `팔로워 ${n}`,
    needWallet: "지갑 연결 먼저",
    collapse: "접기",
    verify: "인증하기",
    needWalletBody: "위에서 지갑을 먼저 연결해 주세요. 계정 인증을 그 주소에 묶어 둬요.",
    guide:
      "아래 코드를 넣은 글을 내 X 계정으로 올리고, 그 글 주소를 넣어주세요. 그 계정에 글을 쓸 수 있는 사람만 올릴 수 있으니 이걸로 본인 확인이 돼요. 팔로워 수도 그때 같이 읽어 두니 직접 적을 건 없어요.",
    checking: "확인 중…",
    kept: "확인 결과가 체인에 남아서 다시 로그인해도 인증이 유지돼요. 올린 글은 지워도 돼요.",
    onchainFailed: "계정은 확인됐지만 체인에 기록하지 못했어요. 정산 전에 다시 시도해 주세요.",
    deleted: "그 주소에 게시물이 없어요.",
    unreadable: "지금은 X에서 읽지 못했어요. 잠시 뒤 다시 해주세요.",
    noCode: (code: string) => `그 게시물에 ${code} 가 없어요. 코드를 넣어서 올린 글의 주소를 넣어주세요.`,
    failed: "확인하지 못했어요.",
  },

  /* ── 대금 받을 지갑 ── */
  wallet: {
    label: "대금 받을 지갑",
    connecting: "연결 중…",
    connect: "연결하기",
    note: "지갑으로 로그인하시면 그 주소로 대금이 들어와요. 둘러보기 중에는 연결할 수 없어요.",
  },

  /* ── 실적 ── */
  /* 광고마다 정산 토큰이 달라서 누적 정산만 환산값이다. 그 사실을 카드에 적는다 */
  statCompleted: "완주",
  statCompletedValue: (n: number) => `${n}건`,
  statRetention: "게시물 유지율",
  statTotal: "누적 정산",
  statTotalHint: "원화 환산",
  tempNote:
    "광고를 끝까지 마치면 오르고, 게시물을 약속보다 일찍 지우면 내려가요. 온도가 높을수록 조건이 좋은 광고에 들어갈 수 있어요.",

  recordsTitle: "끝까지 마친 광고",
  recordsEmpty: "광고를 하나 마치면 여기부터 쌓여요",
  completedFallback: "완주",
  portable: "이 기록은 NARU를 떠나도 계속 내 것으로 남아요. 다음 광고주에게 그대로 보여줄 수 있어요.",

  /* ── 계정 ── */
  accountTitle: "계정",
  email: "이메일",
  /* 지갑으로 들어온 사람은 이메일이 없다. 오른쪽을 비워 두면 등록할 데가 없는 건지 모른다 */
  noEmail: "지갑으로 들어와서 등록된 이메일이 없어요",
  payoutAccount: "받는 계좌",
  registerAccount: "계좌 등록하기",
  signOut: "로그아웃",
  /* 반복 시연용 — 승인·지급·출금은 되돌릴 방법이 없다 (UX.md §3.4) */
  resetSample: "둘러보기 데이터 초기화",
};
