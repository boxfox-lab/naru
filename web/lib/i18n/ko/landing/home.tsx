/** 메인 랜딩(`/`) */
export const home = {
  /* 화면에는 안 보이지만 문서에는 남긴다 — h1 없는 페이지가 되지 않게 */
  srTitle: "NARU · 돈이 먼저 묶인 캠페인만 모았습니다",

  /* ── 미션 띠 — 미션 캠페인이 진행 중일 때 맨 위. 문구는 Gemini(ai-router)가 쓰고 걸렀다 (2026-11-01) ── */
  missions: {
    kicker: "진행 중",
    /* 파트너가 있으면 띠 머리에 로고와 같이 붙는다 (2026-12-03 Figma SECTION 12) */
    kickerPartners: (n: number) => `NARU + 파트너 ${n}곳`,
    /* 유저가 보는 건 "지금 할 게 몇 개인가" 다. 우리가 미션을 열었다는 사실이 아니다 (12-03 지적) */
    title: (n: number) => `지금 열린 미션\n${n}개`,
    titleNone: "NARU 미션",
    lead: "출석 · 퀴즈부터 GIWA 프로젝트 미션까지.\n보상은 선예치, 적립은 전부 온체인.",
    cta: "미션 참여하기",
    left: "남은 NPT",
    open: "지금 열린 미션",
    members: "참여 멤버",
  },

  /*
   * ── 파트너 캠페인 (2026-12-03 Figma SECTION 12) ──
   * 제목은 대표가 후보 4개 중 고른 것. 권유형(~해 보세요) · 설명형은 Web3 화면에 안 맞아 뺐다
   */
  partners: {
    kicker: "100% ON-CHAIN",
    title: "GIWA 생태계의 보상이\n모이는 곳.",
    lead: "GIWA 프로젝트들이 NARU 로 돌리는\n100% 온체인 캠페인.",
    all: "전체 캠페인 보기",
    live: "진행 중",
    /** 날짜는 `12월 7일` 꼴로 들어온다 */
    starts: (d: string) => `${d} 시작`,
    until: (d: string) => `${d} 까지`,
    seats: "자리",
    rewards: (token: string) => `${token} 보상`,
    missions: "미션",
    joined: "명 참여 중",
    foot: (n: number, rewards: string, token: string) => `미션 ${n}개 · ${rewards} ${token} 보상`,
    units: (n: string) => `${n}건`,
    perPerson: (n: number) => `1인 ${n}회`,
    /* 공개 전 캠페인 — /naru 에 아직 자리가 없어서 누를 곳 없이 여는 날만 적는다 */
    opens: (d: string) => `${d} 오픈`,
    open: "미션 보기",
    strip: "함께하는 팀",
    gasok: "GIWA GASOK 3차 선정",
    byKey: {
      giwabets: {
        title: "GiwaBets × NARU",
        desc: "GIWA 블록에서 나오는 다음 숫자를 맞히는 무료 게임. GBETS 민팅 · 첫 베팅 · 새 라운드 베팅마다 NPT 를 받아요.",
        chips: ["GBETS 민팅", "첫 베팅", "라운드 베팅"],
        cta: "",
      },
      mulle: {
        title: "Mulle × NARU",
        desc: "실물자산 수익을 선순위와 후순위로 나누는 온체인 볼트. 예치 · 출금 요청 · 퀴즈 · 소개 글마다 NPT 를 받아요.",
        chips: ["볼트 예치", "출금 요청", "퀴즈", "소개 글"],
        cta: "",
      },
      cashbackbake: {
        title: "Cashback Bake × NARU",
        desc: "AI 안에서 캐시백 링크를 찾아 주는 서비스. NARU 와 같은 팀이 만들어요. AI 에 연결하고, X 에 글을 올리고, 퀴즈를 풀면 NPT 를 받아요.",
        chips: ["AI 에 연결", "사용 인증샷", "소개 글", "퀴즈"],
        cta: "",
      },
      flizy: {
        title: "Flizy × NARU",
        desc: "채팅에서 이름 · 전화번호로 바로 송금하는 GIWA 결제 서비스. 퀴즈 · 글 · 첫 결제 미션마다 NPT 를 받아요.",
        chips: ["퀴즈", "소개 글", "활동 글", "가입 · 첫 결제"],
        cta: "",
      },
      numen: {
        title: "Numen Cash × NARU",
        desc: "GIWA 코인 런치패드. 발행 · 매수 · 졸업 · 마인드 코인까지 전부 온체인 검증.",
        chips: ["코인 발행", "첫 매수", "코인 졸업", "마인드 코인"],
        cta: "",
      },
      vorda: {
        title: "Vorda × NARU",
        desc: "GIWA 본딩커브 런치패드. 거래 · 발행 · 졸업까지 전부 온체인 검증.",
        chips: ["첫 거래", "토큰 발행", "토큰 졸업", "퀴즈"],
        cta: "",
      },
      hodlerstation: {
        title: "HodlerStation × NARU",
        desc: "가입 · 게시 · 퀴즈 → NPT. 크립토 커뮤니티 공동 캠페인.",
        chips: [] as string[],
        cta: "",
      },
      mergit: {
        title: "Mergit 바운티",
        desc: "GIWA 에서 지급된 GitHub 바운티 1건당",
        chips: [] as string[],
        cta: "바운티 찾기",
      },
      ammora: {title: "Ammora", desc: "", chips: [] as string[], cta: ""},
    },
  },

  stats: {
    budget: "모집 중인 광고 예산",
    openCount: "모집 중",
    openUnit: "건",
    seats: "남은 자리",
    seatsUnit: "명",
    /* 체인에 예치된 광고가 아직 없을 때. 없는 걸 목록으로 채우지 않는다 */
    empty: "지금 모집 중인 광고가 없습니다. 광고주가 대금을 예치하면 여기에 올라옵니다.",
  },

  /* ── 무엇을 하는 곳인가 ── */
  what: {
    /* 1행은 조사로 끝나는 명사구, 2행은 우리 행동을 동사로 종결한다 */
    title1: ", 돈과 콘텐츠가 오가는 곳을",
    title2: "안심할 수 있게",
    /*
     * 헤드라인이 "안심"을 주장했으므로 이 문단은 그 근거만 댄다.
     * 투명하게·정확하게 같은 부사를 쓰면 주장 밑에 주장이 또 붙는다.
     */
    lead: "미리 정한 기준으로 성과를 측정하고, 그만큼만 정산합니다. 성과 없이 나가는 돈도, 달성하고 못 받는 일도 없습니다.",
    vaultLabel: "모집 중인 광고 예산",
    /* 광고가 없을 때는 미션 보상이 금고에 있다 */
    vaultEscrow: "에스크로에 묶인 보상",
  },

  sides: {
    advertiser: {
      role: "광고주 · 파트너",
      line: "예산을 미리 맡기고, 확인된 성과만큼만 냅니다.",
      cta: "광고주 안내",
    },
    creator: {
      role: "크리에이터",
      line: "조건을 보고 수락하고, 달성한 만큼 받습니다.",
      cta: "크리에이터 안내",
    },
  },

  /* 원 안의 사진·마크 설명 — 화면에 글자로 뜨지 않고 스크린리더가 읽는다 */
  orbAlt: {
    krCreator: "국내 라이프스타일 크리에이터",
    web3Kol: "Web3 KOL",
    degen: "디젠 PFP",
    trader: "크립토 트레이더",
    punk: "CryptoPunk PFP",
  },

  steps: {
    title1: "광고주와 크리에이터 모두",
    title2: "편리하게",
  },

  start: {
    title: "어느 쪽이든 캠페인 한 건으로 시작합니다.",
    asBrand: "광고주로 캠페인 열기",
    asCreator: "크리에이터로 참여하기",
  },

  footer: {
    grant: "GIWA GASOK 3차 선정 · 2026-08",
  },
};
