import type {SsoId} from "@/components/auth";

/** 가입·로그인 (`/signup` · `/onboarding` · `/me/login` · 지갑 오류) */
export const auth = {
  /* ── 지갑 (hooks/useWallet.ts · lib/identity/creatorSession.ts) ── */
  wallet: {
    notFound: "브라우저 지갑을 찾을 수 없습니다",
    connectFailed: "연결에 실패했습니다",
    connectRejected: "지갑 창에서 취소하셨어요. 연결해야 예치할 수 있습니다.",
    connecting: "연결 중…",
    /* 지갑이 없다 — 텔레그램·카카오 인앱 브라우저에는 주입된 지갑이 없다 */
    loginNoWallet: "이 브라우저에서는 지갑을 찾을 수 없어요. 지갑이 있는 브라우저로 열어 주세요.",
    loginRejected: "서명을 취소하셨어요. 지갑으로 시작하려면 서명이 한 번 필요합니다.",
    loginFailed: "로그인에 실패했습니다",
    bindNoWallet: "이 브라우저에서는 지갑을 찾을 수 없어요. 대금을 받으려면 지갑이 있는 브라우저로 열어주세요.",
    bindRejected: "지갑 연결을 취소하셨어요. 대금을 받을 주소가 있어야 정산됩니다.",
    bindFailed: "지갑 연결에 실패했습니다",
  },

  /* ── 광고주 가입 (pages/signup.tsx) ── */
  signup: {
    /* 가입 화면이자 로그인 화면이다 — 지갑을 붙여 보고 나서야 어느 쪽인지 안다 */
    title: "광고주로 시작하기",
    /*
     * 여기 서 있는 사람은 지갑을 연결하기 직전이다. 그 자리에서 망설이는 이유는
     * 하나다 — "돈이 어떻게 나가는지 모르겠다". 그래서 제품 소개가 아니라
     * **돈이 나가는 규칙**을 적는다. 문장은 `/brand` 와 같은 사실만 쓴다.
     */
    lead1: "예산을 컨트랙트에 예치하고, ",
    leadStrong: "확인된 성과만큼만",
    lead2: " 내보냅니다. 지급을 거부할 수도, 조건을 뒤에 바꿀 수도 없습니다.",
    /*
     * 수수료(1.5~2.5%)를 여기서 말하지 않는다 (2026-08-07).
     *
     * 두 가지 이유다. ① 컨트랙트는 수수료를 떼지 않는다 — `pay()` 는 확인된
     * 금액을 크리에이터에게 그대로 보낸다(`CampaignEscrow.sol` `safeTransfer`).
     * 아직 받지 않는 돈을 받는다고 적을 수 없다. ② 이 자리에는 비교 대상이 없다.
     * `/brand` 에서는 어필리에이트 20~30% · 에이전시 15~20% 옆에 있어서 낮게
     * 읽히지만, 여기서는 유일하게 적힌 비용이라 그냥 비용으로 읽힌다.
     */
    point1Strong: "대금이 먼저 예치돼 있어",
    point1Rest: " 섭외가 빨라집니다. 크리에이터 87%가 지연·미지급을 겪어 봤습니다",
    point2: "미달성 예산은 캠페인이 끝나면 전액 회수합니다",
    point3: "원고는 게시 전에 검수하고, 지급 증빙은 체인에 그대로 남습니다",
    point4: "해외 크리에이터도 송금 서류·환전 없이 정산됩니다",
    creatorPrompt: "크리에이터 쪽이신가요?",
    creatorLink: "크리에이터로 시작하기",
    brandNameLabel: "광고주명",
    brandNamePlaceholder: "예: 물결 MULGYEOL",
    startWithWallet: "지갑 연결하고 시작",
    /*
     * 왜 지갑부터 묻는지, 그리고 지금 돈이 나가는지. 둘째 문장이 없으면
     * 연결 자체를 결제로 읽고 창을 닫는다 — 예치는 캠페인을 다 만든 뒤다.
     */
    walletFirstNote:
      "예치한 지갑이 곧 계정입니다. 이미 캠페인이 있으면 그대로 이어서 들어갑니다.",
    walletFirstCost: "연결만으로는 비용이 들지 않습니다. 예치는 캠페인을 만든 뒤 마지막 단계입니다.",
    newWallet: "처음 오는 지갑이에요. 광고주명을 정해 주세요.",
    createAccount: "계정 만들기",
    autoAddChain: "GIWA Sepolia가 자동으로 추가됩니다",
    comingSoon: "곧 열립니다",
    pending: [
      {id: "google", label: "Google로 계속"},
      {id: "apple", label: "Apple로 계속"},
      {id: "email", label: "이메일로 계속"},
    ] as {id: SsoId; label: string}[],
    pendingNote: "지갑 없이 시작하는 방법을 준비하고 있습니다",
    /** 주소에서 만드는 기본 이름 — 지갑으로 들어오면 이름을 모른다 */
    defaultBrandName: (short: string) => `광고주 ${short}`,
  },

  /* ── 크리에이터 로그인 (pages/me/login.tsx) ── */
  login: {
    title: "크리에이터로 시작하기",
    /*
     * 여기 서 있는 사람이 가장 먼저 재는 건 "떼이지 않느냐"다. 그래서 대금이
     * **이미 예치돼 있다**를 먼저 놓고, 그 다음에 언제 들어오는지를 적는다.
     * 아래 네 줄은 `/influencer` 가 실제로 하는 약속에서 가져온다 —
     * 랜딩에 없는 주장을 로그인 화면에서 새로 만들지 않는다.
     */
    lead1: "대금은 광고가 열릴 때 이미 예치돼 있습니다. ",
    leadStrong: "목표를 채운 만큼",
    lead2: " 승인을 기다리지 않고 그 자리에서 정산됩니다.",
    point1a: "참여 ",
    point1Strong: "수수료가 없습니다",
    point2: "원고는 올리기 전에 검수받고, 통과한 원고는 게시 뒤에 번복되지 않습니다",
    point3: "팔로워 수는 최소 자격일 뿐입니다. 금액은 게시료와 성과 단가로 정해집니다",
    point4: "확인된 실적은 지갑에 남습니다. 계정을 옮겨도, 저희가 없어져도 그대로입니다",
    brandPrompt: "광고주 쪽이신가요?",
    brandLink: "광고주로 시작하기",
    signing: "서명 확인 중…",
    startWithWallet: "지갑으로 시작",
    /* 지갑이 없는 브라우저 — 텔레그램·카카오 인앱에는 주입된 지갑이 없다 */
    noWalletTitle: "이 브라우저에는 지갑이 없어요",
    noWalletBody: "텔레그램·카카오 같은 앱 안의 브라우저에는 지갑이 없어요. 주소를 복사해서 지갑이 있는 브라우저(크롬·메타마스크 등)로 열어 주세요.",
    noWalletCopy: "이 페이지 주소 복사",
    noWalletCopied: "복사했어요. 지갑 브라우저에 붙여넣어 주세요",
    signOnce: "서명은 한 번뿐입니다. 대금은 그 지갑으로 들어오고, 정산할 때는 서명하지 않습니다.",
    comingSoon: "곧 열립니다",
    /* 대기 목록 맨 위가 텔레그램인 이유: 대부분 텔레그램 링크를 타고 들어온다 */
    pending: [
      {id: "telegram", label: "텔레그램으로 계속"},
      {id: "google", label: "Google로 계속"},
      {id: "apple", label: "Apple로 계속"},
    ] as {id: SsoId; label: string}[],
    pendingNote: "쓰시던 계정으로 바로 들어오는 방법을 준비하고 있습니다",
  },

  /* ── 광고주 온보딩 (pages/onboarding.tsx) ── */
  onboarding: {
    steps: ["광고주 정보", "스토어 연결", "지급 수단"],
    title: (brandName: string) => `${brandName} 설정`,
    lead: "3단계면 끝납니다. 나중에 바꿀 수 있습니다.",
    next: "다음",
    prev: "이전",
    finish: "설정 완료",
    categoryLabel: "주력 분야",
    categoryHint: "크리에이터를 고를 때 씁니다",
    categories: ["뷰티", "스킨케어", "패션", "식품", "앱·서비스"],
    websiteLabel: "웹사이트",
    optional: "선택",
    websitePlaceholder: "yourbrand.kr",
    storeTitle: "스토어를 연결하면 주문 수를 자동으로 셉니다",
    storeBody:
      "크리에이터마다 다른 할인코드를 발급하고, 그 코드로 들어온 주문만 성과로 인정합니다. 추적 코드를 사이트에 심을 필요가 없습니다.",
    storeCapability: "할인코드 · 주문 조회",
    storeDomainLabel: "스토어 주소",
    storeDomainPlaceholder: "yourbrand.myshopify.com",
    storeConnect: "연결하고 다음",
    storeLater: "나중에 하기",
    payoutTitle: "캠페인 자금을 예치할 지갑",
    payoutBody1: "예치한 돈은 ",
    payoutBodyStrong: "NARU도 꺼낼 수 없습니다.",
    payoutBody2: " 성과가 확인되면 크리에이터에게, 미달하면 광고주에게 돌아갑니다.",
    walletLinked: "지갑을 연결했습니다",
    checkNetwork: "네트워크 확인",
    walletOptional: "지갑이 없어도 계속할 수 있습니다. 캠페인을 예치할 때 다시 물어봅니다.",
    chainOff: "현재 테스트 환경이라 예치가 실제 트랜잭션으로 실행되지 않습니다. 컨트랙트 배포 후 전환됩니다.",
  },
};
