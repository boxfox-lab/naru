/** 광고 하나 (`/me/c/[id]`) */
export const campaign = {
  notFound: "광고를 찾을 수 없어요",
  notFoundBody: "없어졌거나 주소가 잘못됐어요. 참여중인 광고 목록에서 다시 들어와 주세요.",
  backJoined: "내가 참여중인 광고",
  backFind: "광고 찾기",

  /*
   * 세는 쪽이 누구인지 지우면 안 된다. `올리신 게시물을 직접 확인해요`는
   * 누가 확인하는지가 없어서 "네가 확인해라"로 읽힌다 — 세는 쪽은 NARU다.
   */
  how: {
    post: "주소를 넣으면 NARU가 게시물을 읽어서 확인해요",
    retention: "게시물이 지워지지 않았는지 NARU가 주기적으로 확인해요",
    conversion: "받으신 전용 할인코드로 들어온 주문을 건당 정산해요",
    install: "설치가 확인된 수예요",
    engagement: "X 게시물이 닿은 사람 수예요",
    visitors: "링크를 타고 들어온 방문 수예요",
    referral: "새로 생긴 지갑 수예요",
    tvl: "레퍼럴로 들어온 예치 금액이에요",
    volume: "데려오신 분들의 거래 금액이에요",
    follower: "캠페인 기간에 늘어서 유지된 팔로워 수예요",
  },

  /* ── 머리글 ── */
  whatToDo: (platform: string, units: number, unit: string, amount: string) =>
    `${platform}에 글 ${units}${unit} 올리면 ${amount}`,
  rate: (label: string, unit: string, amount: string) => `${label} ${unit}당 ${amount}`,
  poolLeft: (amount: string) => `(남은 예산 ${amount})`,
  minFollowers: (n: string) => `팔로워 ${n} 이상`,
  seats: (seats: number, peers: number) => `모집 ${seats}명 · ${peers}명 참여 중`,

  /* ── 내 상태 ── */
  earned: "받은 대금",
  /* 이건 내 몫이 아니라 여럿이 나눠 갖는 예산이다. 라벨에서 그걸 말한다 */
  pool: "나눠 갖는 예산",
  guaranteedJoined: "받을 확정 대금",
  guaranteedOpen: "조건만 채우면 내 몫",
  closed: "끝난 광고예요",
  dday: (n: number) => `캠페인 마감 D-${n}`,
  recruitClosed: "모집이 마감됐어요",

  postedTitle: "올린 게시물",
  open: "열기 ↗",

  /* ── 참여 자격 ── */
  join: {
    title: "참여할 수 있는지",
    blocked: "조건에 맞지 않아요",
    busy: "참여 중…",
    cta: "참여하기",
  },

  /*
   * `정산 중`은 더 받을 게 남았을 때만 맞다. 1인 1건짜리는 지급된 순간 끝인데도
   * 같은 라벨이 떠서 "아직 안 됐나"로 읽혔다 (2026-08-20).
   */
  settledTag: "정산 완료",

  /* ── 초안 검수 ── */
  draft: {
    title: "올리기 전에 검수받기",
    /*
     * 광고주 승인이 걸린 광고에서는 `자동 검수 통과`로 쓰지 않는다. 여기서 도는 건
     * 기계 검사뿐이고 승인이 남아 있다. 통과했다고 쓰면 이 버튼 다음에 오는 대기
     * 화면이 배신으로 읽힌다.
     */
    toFix: (n: number) => `수정 사항 ${n}건`,
    rulesPass: "규칙 검사 통과",
    lead: "여기서 통과한 내용 그대로 올리면 대금이 나가요. 올린 뒤에 말이 바뀌지 않아요.",
    fixFirst: (n: number) => `${n}곳 고치면 보낼 수 있어요`,
    submit: "원고 검수 요청하기",
    /*
     * 광고주 승인이 없는 광고. 기다리는 사람이 없으므로 `요청`이 아니다 —
     * 요청이라고 쓰면 누군가 답을 줄 때까지 기다려야 하는 것으로 읽힌다.
     */
    titleAuto: "올리기 전에 규칙 맞춰 보기",
    leadAuto:
      "이 광고는 기다릴 승인이 없어요. 규칙을 통과하면 바로 올릴 수 있고, 올린 글을 같은 규칙으로 다시 확인해서 대금이 나가요.",
    submitAuto: "이대로 확정하고 올리러 가기",
    /** 초안 초기값 — 일부러 광고 표기를 빼 뒀다. 검수가 이걸 잡아낸다 */
    seed: (code: string, product: string) => `${code} 코드로 15% 할인!

한 달 써본 ${product} 후기예요. 비건 인증 받은 제품이라
민감성 피부인 저도 부담 없이 썼어요.

밤에 3방울씩, 건조한 부위 위주로 발랐습니다.`,
    seedCode: "코드",
    seedProduct: "제품",
  },

  /*
   * 아이콘만으로는 상태가 안 읽힌다. ✓ 와 ✕ 는 색이 빠지면 구분이 안 되고,
   * 색맹이거나 화면이 밝으면 목록 전체가 그냥 회색 줄로 보인다. 말로도 적는다.
   */
  checkState: {
    pass: "충족",
    fail: "미충족",
    /* 기계가 지금 판정할 수 없는 것. 왜 못 하는지는 옆의 note가 말한다 */
    later: "판정 전",
  },

  /* ── 게시 ── */
  post: {
    reviewedTitle: "검수를 통과했어요",
    directTitle: "바로 올리시면 돼요",
    reviewedBody: "검수받은 그대로 올린 다음, 게시물 주소를 넣어주세요.",
    /* 검수가 없다고 규칙이 없는 게 아니다. 아래 요청사항이 판정 기준이라고 못 박는다 */
    directBody:
      "이 광고는 광고주 검수가 없어요. 아래 요청사항대로 올린 다음 게시물 주소를 넣어주세요.",
    observable: " 넣는 즉시 확인하고, 통과하면 게시 대금이 바로 들어와요.",
    /*
     * 계정을 안 묶으면 "이 사람이 올렸다"를 말할 수 없다. 한 번만 하면 된다.
     * ⚠️ 매체를 X 로 못박지 않는다 — 커머스 광고는 네이버 블로그를 요구한다.
     */
    needAccountTitle: (platform: string) => `${platform} 계정을 먼저 연결해 주세요`,
    needAccountBody: "내 계정으로 올린 글이라는 걸 확인해야 대금이 나가요. 한 번만 하면 돼요.",
    needAccountLink: "내 기록 → 계정에서 연결하기",
    authorMismatch: (author: string, mine: string) =>
      `@${author} 이 올린 글이에요. 연결한 계정(@${mine})으로 올린 글의 주소를 넣어주세요.`,
    /* 서버가 체인의 신원 기록으로 대조한 경우 — 화면은 내 계정 이름을 모른다 */
    authorNotMine: (author: string) =>
      `${author} 이 올린 글이에요. 인증한 계정으로 올린 글의 주소를 넣어주세요.`,
    /* 계정은 맞는데 전달한 글이다. 채널은 내 것이라 "남의 계정" 이라고 말하면 안 된다 */
    notAuthored: "전달한 글이에요. 이 채널에서 직접 쓴 글의 주소를 넣어주세요.",
    mismatch: "올라온 글이 검수받은 내용과 달라요",
    mismatchHint: (author: string) =>
      `게시물을 고친 뒤 같은 주소를 다시 넣어주세요. @${author} 계정으로 확인했어요.`,
    /* 관측 실패는 미달성이 아니다. 접수는 받고 광고주가 눈으로 확인한다 */
    /* 매체를 이름으로 적지 않는다 — 이 화면은 다섯 매체에서 같이 뜬다 */
    unreadTitle: "지금은 게시물을 읽지 못했어요",
    unreadBody: " · 올리신 게 잘못된 게 아니에요. 그대로 접수하면 광고주가 눈으로 확인해요.",
    submitPlain: "그대로 접수하기",
    checking: "게시물 확인 중…",
    verifyAndPay: "확인하고 정산받기",
    sendUrl: "주소 보내기",
    noServer: "확인 서버에 연결하지 못했어요",
    noPost: "그 주소에 게시물이 없어요. 주소를 확인해 주세요.",
    cannotCheck: "지금은 확인할 수 없어요",
    awaitingApproval: "광고주 승인이 아직 체인에 기록되지 않았어요. 기록되면 대금이 바로 나가요.",
    /* 요구 매체가 X 라고 단정하지 않는다 — 커머스 광고는 네이버 블로그를 요구한다 */
    noAccountLink: "이 광고가 요구하는 매체의 계정 인증을 확인하지 못했어요. 내 기록 → 계정에서 그 매체를 인증해 주세요.",
    platformMismatch: "이 광고가 요구하는 매체의 글이 아니에요. 그 매체에 올린 글의 주소를 넣어주세요.",
    /* 미달이 아니다 — 이 광고에서 받을 몫을 이미 다 받았다는 뜻이다 */
    capReached: "이 광고에서 받을 수 있는 만큼 이미 받으셨어요. 게시물은 그대로 두시면 돼요.",
    capUnknown: "남은 건수를 확인하지 못했어요",
  },

  /* ── 대기 ── */
  waitReview: {
    title: "광고주가 초안을 보고 있어요",
    body: "통과하면 이 자리에 게시물 주소를 넣는 칸이 열려요. 고칠 곳이 있으면 어디를 고쳐야 하는지 같이 적혀서 돌아와요.",
  },
  waitPosted: {
    title: "올리신 게시물을 확인하는 중이에요",
    /* 주소는 페이지 맨 아래 `올린 게시물` 카드가 이미 보여준다. 여기서 또 적지 않는다 */
    body: "확인이 끝나면 게시 대금이 바로 들어와요.",
  },

  /* ── 이 광고에 대해 ── */
  about: {
    title: "이 광고에 대해",
    lead: "광고주가 참고하시라고 적어 둔 설명이에요. 대금 판정은 아래 지켜야 할 것으로만 해요.",
    why: "이 광고를 왜 하나요",
    wanted: "어떤 분을 찾나요",
  },

  /* ── 광고주 ── */
  brand: {
    label: "광고주",
    /* 소개를 안 적은 광고주도 많다. 빈 카드로 두지 않고 그 사실을 적는다 */
    noAbout: "소개를 따로 적지 않았어요. 대금은 이미 예치돼 있고, 아래 조건대로 나가요.",
    others: "이 브랜드의 다른 광고 →",
  },

  /* ── 받는 조건과 대금 ── */
  terms: {
    title: "받는 조건과 대금",
    /* §8.1.1 — 조건에 쓰는 동사는 `고정되다`다. 돈이 아니라 해시다 */
    lead: "광고가 열릴 때 고정된 조건이에요. 광고주가 바꾸거나 정산을 거부할 수 없어요.",
    perUnit: (unit: string) => `${unit}당 `,
    received: (amount: string) => `${amount} 받았어요`,
    retentionProgress: (needed: number, passed: number, left: number) =>
      `${needed}일 중 ${passed}일 지났어요 · ${left}일 더 두면 들어와요`,
    retentionStart: (needed: number) => `올리고 ${needed}일 그대로 두면 들어와요`,
    fixedPending: "검수 통과한 원고 그대로 올리면 확정 지급돼요",
    confirmed: (units: number, unit: string, amount: string) =>
      `${units}${unit} 확인 · ${amount} 받았어요`,
    poolLeft: (amount: string) => `남은 예산 ${amount}`,
  },

  /* ── 지켜야 할 것 ── */
  rules: {
    title: "지켜야 할 것",
    /*
     * "모두 지켜야 승인된다"로만 쓰면 이 목록이 조건표가 되고, 우리가 파는 보증이
     * 사라진다. 목록 밖의 이유로는 못 자른다는 게 이 제품의 약속이다. 둘 다 적는다.
     */
    lead: "아래를 모두 지켜야 검수를 통과해요. 이 목록에 없는 이유로 대금을 못 받는 일은 없어요.",
  },
};
