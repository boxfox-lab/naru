/**
 * 여러 화면이 같이 쓰는 문구.
 *
 * 여기 있는 건 전부 **두 군데 이상에서 쓰인다.** 한 화면에서만 쓰는 문구는
 * 그 화면의 사전(landing·app·me)에 둔다. 여기가 커지면 어느 화면 얘긴지
 * 몰라서 고치기가 무서워진다.
 */

export const common = {
  /**
   * 매체 이름.
   *
   * 온체인 표기(`lib/observe/index.ts` 의 `onchain`)와 다르다 — 그쪽은 대조에
   * 쓰는 값이라 번역하지 않는다. 여기는 사람이 읽는 이름이다.
   */
  platform: {
    x: "X",
    telegram: "텔레그램",
    naver: "네이버 블로그",
    farcaster: "Farcaster",
    tiktok: "틱톡",
  } as Record<string, string>,

  /* ── 문서 메타 (pages/_app.tsx) ── */
  meta: {
    title: "NARU — 인플루언서 마케팅 대금, 확인된 성과만큼만 지급됩니다",
    description:
      "광고주가 대금을 먼저 넣어두고, 성과가 확인된 만큼만 컨트랙트가 지급합니다. 광고주는 거부할 수 없고, 남은 돈은 돌려받습니다. GIWA 위에서 동작합니다.",
  },

  /* ── 헤더 ── */
  nav: {
    creator: "크리에이터",
    advertiser: "광고주",
    campaigns: "캠페인",
    introVideo: "소개 영상",
  },
  logoSub: "나루",

  /* ── 언어 안내 배너 (components/LocaleBanner.tsx) ──
     이 사전의 문구는 **한국어판을 권할 때**만 쓰인다. 지금 영어 화면을 보고 있는
     사람에게 뜨므로, 지금 무슨 언어로 보고 있는지는 말하지 않는다 —
     읽는 쪽이 그걸 이미 알고 있고, 틀리게 단정할 위험만 남는다. */
  localeHint: {
    body: "NARU는 한국어로도 볼 수 있습니다.",
    cta: "한국어로 보기",
    dismiss: "닫기",
  },

  /* ── 사업자 정보 (푸터) ──
     NARU 를 누가 만들고 운영하는지 페이지 안에서 확인할 수 있어야 한다.
     외부 심사(클라우드 프로그램·스토어·제휴)에서 회사를 특정하지 못해 막히는 일이 있었다.

     주소 출처: Play 스토어 개발자 연락처. 구글이 정부24 로 신원을 검증해 표시하는
     값이라 신뢰할 수 있고, 함께 표시된 사업자등록번호도 아래 값과 일치한다.
     형제 서비스(toon-diary-v2 `apps/web/src/lib/config.ts`)와 같은 값을 쓴다 —
     한쪽만 고치면 서비스마다 회사 주소가 달라진다.

     ⚠️ 대표자명·통신판매업 신고번호는 미확인이라 넣지 않았다. 추측해서 채우지 말 것. */
  business: {
    company: "주식회사 컴파운딩",
    registration: "사업자등록번호 647-86-03697",
    address: "경기도 남양주시 와부읍 수레로116번길 16 4층 402-제이270호 (덕소리)",
    email: "contact@compounding.co.kr",
    site: "compounding.co.kr",
    copyright: (year: number) => `© ${year} 주식회사 컴파운딩`,
  },


  /* ── 지갑 ── */
  wallet: {
    connected: "연결된 지갑",
    disconnect: "연결 끊기",
    connect: "지갑 연결",
    balance: "지갑 잔액",
    otherNetwork: "다른 네트워크",
    switchNetwork: "바꾸기",
    copyAddress: "주소 복사",
    viewOnExplorer: "익스플로러에서 보기",
  },

  /* ── 지갑 고르기 시트 (components/WalletSheet.tsx · 피그마 13 · 최종) ── */
  walletSheet: {
    title: "지갑으로 시작하기",
    subInjected: "서명 한 번이면 끝나요. 가스비는 NARU 가 냅니다.",
    continueWith: (name: string) => `${name} 로 계속하기`,
    browserWallet: "브라우저 지갑",
    otherWays: "다른 방법",
    phoneWallet: "휴대폰 지갑 앱",
    phoneWalletDesc: "QR 을 찍어 연결해요 · WalletConnect",
    subDesktopNone: "휴대폰에 있는 지갑 앱으로 QR 을 찍으면 연결돼요.",
    scanQr: "휴대폰으로 QR 찍기",
    noWalletQ: "지갑이 없나요?",
    installMetaMask: "MetaMask 설치하기",
    installMetaMaskDesc: "브라우저 확장 · 설치 후 이 페이지로 돌아오세요",
    steps: ["지갑 앱이 열려요", "앱에서 연결 · 서명을 승인해요", "이 화면으로 돌아오면 끝나요"],
    openMetaMask: "MetaMask 앱으로 열기",
    otherApps: "다른 지갑 앱 고르기",
    howToMake: "지갑 만드는 법 보기",
    waitingTitle: "지갑 앱에서 승인해 주세요",
    waitingSub: "승인하면 자동으로 다음으로 넘어가요.",
    reopen: "지갑 앱 다시 열기",
    restart: "처음부터 다시",
    iosNote: "iPhone 은 승인 뒤 자동으로 돌아오지 않을 수 있어요. 직접 이 화면으로 돌아오면 이어서 진행돼요.",
    noWalletTitle: "지갑은 보상을 받을 주소예요",
    noWalletSub: "무료로 1분이면 만들어요. 만든 뒤 이 링크로 돌아오면 이어서 할 수 있어요.",
    storeDesc: "App Store · Google Play",
    copyLink: "이 페이지 링크 복사",
    copied: "링크를 복사했어요",
    copyNote: "초대 링크로 들어왔다면 복사한 링크에 초대 정보가 그대로 들어 있어요.",
    back: "뒤로",
    close: "닫기",
    failed: "연결하지 못했어요. 다시 시도해 주세요.",
  },

  /* ── 버튼·상태 ── */
  action: {
    start: "시작하기",
    next: "다음 단계",
    prev: "이전 단계",
    cancel: "취소",
    close: "닫기",
    save: "저장",
    saved: "저장했습니다",
    remove: "삭제",
    signOut: "로그아웃",
    settings: "설정",
    retry: "다시 시도",
    copy: "복사",
    copied: "복사했습니다",
    viewAll: "전체 보기",
  },
  loading: "불러오는 중…",
  empty: "아직 없습니다",

  /* ── 캠페인 공개 범위 (lib/core/labels.ts) ── */
  access: {
    open: "전체 공개",
    reputation: "조건 타게팅",
    allowlist: "직접 지명",
  },

  /* ── 원고 규칙 종류 ── */
  rule: {
    must: "필수",
    forbid: "금지",
    tone: "톤",
    retain: "유지",
  },

  /* ── 규칙 판정 메모 (lib/core/brief.ts) ── */
  ruleNote: {
    found: (word: string) => `"${word}" 발견`,
    noCode: "코드·링크 미설정",
    outsideHead: "첫 3줄 밖에 있어요",
    manual: "광고주가 검수에서 판정",
    retention: "게시 30일 후 판정",
    afterPost: "올린 뒤 판정",
    unspecified: "판정 기준 미지정",
  },

  /* ── 지표의 출처 (components/ui.tsx) ── */
  trust: {
    top: "온체인 검증",
    high: "외부 API 검증",
    low: "참고 지표",
  },

  /* ── 평판 온도 (components/TempGauge.tsx) ── */
  temp: {
    great: "매우 좋음",
    good: "양호",
    base: "시작값",
    low: "주의",
    scaleBase: "기준 36.5",
    label: "평판 온도",
  },

  /* ── 참여 자격 (lib/core/eligibility.ts · lib/core/qualification.ts) ── */
  gate: {
    temp: "평판 온도",
    followers: "팔로워",
    followerCount: "팔로워 수",
    category: "분야",
    platform: "플랫폼 계정",
    atLeast: (value: string) => `${value} 이상`,
    tempValue: (mine: string, need: string) => `${mine}° / ${need}° 이상`,
    followersValue: (mine: string, need: string) => `${mine} / ${need} 이상`,
    tempShort: (gap: string) => `평판 온도 ${gap}° 부족`,
    followersShort: (gap: string) => `팔로워 ${gap}명 부족`,
    categoryMiss: (category: string) => `${category} 분야가 아님`,
  },

  /* ── 정산 수단 (lib/core/tokens.ts) ── */
  token: {
    KRWx: {name: "원화 스테이블코인", desc: "1원에 고정. 예치액과 지급액이 원화 그대로입니다."},
    USDT: {name: "테더", desc: ""},
    USDC: {name: "서클 USD", desc: ""},
    WBTC: {name: "비트코인 (래핑)", desc: "시세가 움직입니다. 예치한 수량이 고정되고 원화 가치는 변합니다."},
    WETH: {name: "이더리움 (래핑)", desc: "시세가 움직입니다. 예치한 수량이 고정되고 원화 가치는 변합니다."},
    project: {name: "프로젝트 토큰", desc: "광고주가 발행한 토큰입니다. 기준값은 광고주가 정합니다."},
  },

  /* ── 정산 조건 항목 (lib/core/presets.ts TERM_PRESETS) ──
   * `kind` 가 곧 뜻이다. 캠페인에 저장된 `label` 을 쓰지 않고 여기서 꺼낸다 —
   * 저장된 값은 만든 사람의 언어라, 영어 화면에 한국어가 그대로 실린다.
   */
  term: {
    post: {
      label: "콘텐츠 게시",
      desc: "브리프대로 올리면 정액 지급",
      unitLabel: "건",
      /*
       * ⚠️ 매체를 못 박지 않는다. 이 광고가 요구하는 매체를 알면 아래 `onPlatform`
       * 이 이름을 넣어 말한다 (`termSource`) — 커머스 광고는 네이버 블로그다.
       */
      source: "게시물 원문",
      onPlatform: (platform: string) => `${platform} 게시물`,
    },
    conversion: {
      label: "구매 전환",
      desc: "할인코드로 들어온 주문 1건당 지급",
      unitLabel: "건",
      source: "Shopify 주문 데이터",
    },
    retention: {
      label: "게시물 유지",
      desc: "정해진 기간 지우지 않으면 잔금 지급",
      unitLabel: "건",
      source: "공개 URL 정기 확인",
    },
    install: {label: "앱 설치", desc: "설치가 확인된 1건당 지급", unitLabel: "설치", source: "앱 어트리뷰션"},
    referral: {
      label: "신규 지갑 유입",
      desc: "새로 만든 뒤 일정 기간 남아 있는 지갑당 지급",
      unitLabel: "지갑",
      source: "온체인",
    },
    tvl: {label: "예치금 유치", desc: "레퍼럴로 들어온 예치액 기준", unitLabel: "천 USD", source: "온체인"},
    volume: {label: "거래량", desc: "데려온 사용자가 쌓은 누적 거래량", unitLabel: "천 USD", source: "온체인"},
    visitors: {
      label: "방문자 유입",
      desc: "링크를 타고 들어온 세션",
      unitLabel: "천 세션",
      source: "NARU 링크 서버",
    },
    follower: {
      label: "팔로워 증가",
      desc: "캠페인 기간에 늘고 유지된 팔로워당 지급",
      unitLabel: "명",
      source: "X 프로필 · 기간 대조",
    },
    engagement: {label: "도달·저장", desc: "게시물 도달과 저장 수", unitLabel: "천 도달", source: "X 게시물 지표"},
  },

  /* ── 단위 ── */
  unit: {
    people: (n: string) => `${n}명`,
    items: (n: string) => `${n}건`,
    days: (n: string) => `${n}일`,
    perItem: (amount: string) => `건당 ${amount}`,
    dday: (n: number) => (n > 0 ? `마감 D-${n}` : n === 0 ? "오늘 마감" : "마감됨"),
  },
};

/*
 * `as const` 를 붙이지 않는다.
 *
 * 붙이면 문자열이 리터럴 타입이 되고, 영어 사전이 `typeof ko` 를 만족하려면
 * 한국어와 **같은 글자**를 써야 한다. 여기서 원하는 건 모양(키·인자)만 같고
 * 내용은 다른 것이라, 문자열은 `string` 으로 넓어져야 한다.
 */

