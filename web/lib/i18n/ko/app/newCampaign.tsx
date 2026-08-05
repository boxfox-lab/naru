/*
 * `React` 를 직접 들여온다.
 *
 * Next 는 자동 JSX 런타임이라 이 줄이 없어도 화면은 돈다. 그런데 `pnpm check`
 * 는 tsx 로 이 모듈을 그냥 require 하고, 거기서는 JSX 가 `React.createElement`
 * 로 풀려서 `React is not defined` 로 죽는다.
 */
import React from "react";

/** 캠페인 만들기 위저드 (`/app/new`) */
export const newCampaign = {
  title: "새 캠페인",
  backToList: "캠페인 목록",
  prev: "이전 단계",
  /* 왼쪽 단계 목록이 좁은 화면에서는 접힌다. 어디까지 왔는지 버튼에도 적는다 */
  next: (n: number, total: number, label: string) => `다음 단계 (${n}/${total} ${label})`,
  deposit: "예치하기",
  defaultBrandName: "광고주",

  steps: {
    goal: "목표",
    basics: "캠페인 정보",
    target: "타겟",
    pay: "정산 수단",
    kpi: "KPI",
    brief: "브리프",
    review: "검토",
  },

  /* ── 1. 목표 ── */
  goalStep: {
    title: "목표",
    guide: "목표만 고르시면 KPI가 자동으로 채워집니다. 단가와 예산은 다음 단계에서 정합니다.",
    popular: "많이 선택",
  },
  segment: {
    web3: "Web3 프로젝트",
    commerce: "커머스 · 앱",
  },
  goal: {
    token_launch: {
      title: "토큰 런칭 · TGE",
      desc: "KOL이 알리고, 실제로 들어온 지갑까지 셉니다",
      forWhom: "신규 토큰 · 메인넷 오픈",
    },
    onchain_users: {
      title: "온체인 사용자 유입",
      desc: "지갑 유입과 예치금을 온체인에서 직접 확인합니다",
      forWhom: "디파이 · 스테이킹 · 브릿지",
    },
    trading_volume: {
      title: "거래량 · 유동성",
      desc: "데려온 사용자가 실제로 거래한 양만큼 지급합니다",
      forWhom: "DEX · 퍼프 · 런치패드",
    },
    launch: {
      title: "신제품 런칭",
      desc: "게시부터 실제 주문까지 한 번에 묶습니다",
      forWhom: "신제품 · 리뉴얼",
    },
    sales: {
      title: "매출 확대",
      desc: "주문이 들어온 만큼만 지급합니다",
      forWhom: "재구매 · 시즌 프로모션",
    },
    install: {
      title: "앱 설치",
      desc: "설치가 확인된 수만큼 지급합니다",
      forWhom: "앱 서비스",
    },
  },

  /* ── 2. 캠페인 정보 ── */
  basics: {
    title: "캠페인 정보",
    guide:
      "크리에이터가 참여를 결정할 때 읽는 내용입니다. 자세히 적을수록 규칙만 보고 쓴 글보다 기획 의도에 맞는 원고가 올라옵니다.",
    /*
     * 광고주 소개와 캠페인 설명을 따로 받는다. 한 칸에 섞어 받으면 크리에이터
     * 화면에서도 섞여 나온다 — 회사가 뭐 하는 곳인지와 이번 광고로 뭘 하려는지는
     * 다른 이야기라, 따로 받아야 따로 보여줄 수 있다.
     */
    brandSection: "광고주 소개",
    brandSectionHint: "회사 소개입니다. 캠페인이 아니라 광고주 이야기로 따로 보입니다.",
    aboutLabel: "광고주 한 줄 소개",
    aboutHint: "크리에이터 목록에 대표 문구로 노출됩니다",
    aboutPlaceholder: "예: 민감성 피부용 스킨케어를 만드는 브랜드예요",
    siteLabel: "홈페이지 · 스토어",
    siteHint: "선택 · 크리에이터가 제품을 둘러볼 링크",
    sitePlaceholder: "naru.compounding.co.kr",

    campaignSection: "캠페인 상세",
    campaignSectionHint: "이번 광고에만 해당하는 내용입니다.",
    titleLabel: "캠페인 이름",
    titleHint: "크리에이터에게 노출",
    titleError: "필수 항목입니다. 캠페인 이름을 입력해주세요.",
    titlePlaceholder: "예: 딥오션 세럼 글로벌 런칭",
    productLabel: "홍보 제품 · 서비스명",
    productPlaceholder: "예: 딥오션 세럼 30ml",
    /*
     * ⚠️ 판정 기준이 아니라고 힌트에 밝힌다. 여기 적은 걸 지켜야 대금이 나가는
     * 것처럼 읽히면, 지킬 수 없는 것을 지키라는 광고가 된다.
     */
    whyLabel: "캠페인 목적 · 배경",
    whyHint: "선택 · 판정 기준이 아니라 배경 설명입니다",
    whyPlaceholder:
      "예: 이번에 처음 해외로 나가는 제품이에요. 판매보다 먼저,\n민감성 피부에도 쓸 수 있다는 걸 실제 후기로 알리고 싶어요.",
    wantedLabel: "선호하는 크리에이터 유형",
    wantedHint: "선택 · 자격 조건이 아니라 참고 사항입니다",
    wantedPlaceholder:
      "예: 화장품 리뷰를 꾸준히 올리시는 분이면 좋겠어요.\n짧은 광고 문구보다 2주쯤 써 보고 쓴 후기를 원해요.",
    codeLabel: "대표 할인코드",
    codeHint: "크리에이터별 코드가 자동 생성됩니다",
    deadlineLabel: "모집 기간",
    deadlineHint: "일",
    seatsLabel: "모집 인원",
    seatsHint: "명",
  },

  /* ── 3. 타겟 ── */
  target: {
    title: "타겟 크리에이터",
    guide: "참여할 수 있는 크리에이터의 자격 조건을 정합니다. 조건을 바꾸면 아래 대상자 목록이 바로 따라 바뀝니다.",
    /* `매칭`으로 쓰지 않는다. 우리가 짝지어 주는 게 아니라 조건을 통과한 사람 수다 */
    reach: (n: number) => `조건 충족 ${n}명`,
    access: {
      open: {label: "전체 공개", desc: "자격 조건 없이 모두에게 공개"},
      reputation: {label: "조건 타게팅", desc: "평판 온도 · 팔로워 · 분야로 필터"},
      /* `초대 발송`으로 쓰지 않는다. 알림을 보내는 게 아니라 목록에서 가리는 것이다 */
      allowlist: {label: "직접 지명", desc: "지정한 크리에이터에게만 노출"},
    },
    /* `기본 36.5°`가 무엇의 기본인지 없었다. 아무 기록 없는 사람의 출발점이다 */
    minTempLabel: "최소 평판 온도",
    minTempHint: "시작값 36.5°",
    minFollowersLabel: "최소 팔로워 수",
    categoryLabel: "활동 분야",
    /** 온체인 값(`CATEGORIES`)을 화면 이름으로. 값 자체는 번역하지 않는다 */
    categoryName: {
      Web3: "Web3",
      디파이: "디파이",
      트레이딩: "트레이딩",
      뷰티: "뷰티",
      스킨케어: "스킨케어",
      라이프스타일: "라이프스타일",
      식품: "식품",
      패션: "패션",
      앱: "앱",
    } as Record<string, string>,
    openReach: (all: React.ReactNode, seats: React.ReactNode) => (
      <>
        등록된 {all} 전원에게 보입니다. {seats} 선착순으로 마감됩니다.
      </>
    ),
    openReachAll: (n: number) => `${n}명`,
    openReachSeats: (n: number) => `${n}명`,
    noMatch: "조건에 맞는 사람이 없습니다. 온도나 팔로워 기준을 낮춰 보세요.",
    /*
     * `조건에 맞는 3명 중 20명 선착순`은 3명에서 20명을 뽑는다는 말이 된다.
     * 둘은 서로 다른 수다 — 지금 조건을 통과한 사람 수와, 이 캠페인이 받을 정원.
     */
    matchCount: (n: React.ReactNode) => <>조건 충족 {n}</>,
    matchCountValue: (n: number) => `${n}명`,
    seatsMid: " · 선착순 ",
    seatsValue: (n: number) => `${n}명`,
    seatsTail: " 모집",
    belowBar: (n: number) => ` · ${n}명은 조건 미달`,
    moreTargets: (n: number) => `외 ${n}명. 조건을 좁히면 줄어듭니다.`,
    searchPlaceholder: "핸들 · 이름 · 분야로 검색",
    noResults: "검색 결과가 없습니다.",
    moreResults: (n: number) => `외 ${n}명. 검색어를 좁혀 보세요.`,
    searchGuide: "부를 사람을 검색해서 고르세요. 고른 사람에게만 보입니다.",
    pickAtLeastOne: "한 명 이상 골라주세요.",
    rowMeta: (city: string, followers: string, categories: string) =>
      `${city} · 팔로워 ${followers} · ${categories}`,
  },

  /* ── 4. 정산 수단 ── */
  pay: {
    title: "정산 수단",
    guide: "예치와 지급에 쓰이는 토큰입니다. 예치하는 순간 이 토큰의 수량이 컨트랙트에 묶입니다.",
    projectToken: "자체 토큰",
    projectTokenHint: "직접 등록",
    symbolLabel: "심볼",
    addressLabel: "컨트랙트 주소",
    addressHint: "GIWA",
    rateLabel: "기준값",
    rateHint: "1 토큰 = ?원",
    volatileNote1: "예치하는 순간 ",
    volatileNoteStrong: "토큰 수량",
    volatileNote2: "이 묶입니다. 이후 시세가 내리면 원화로 환산한 지급액도 같이 내려갑니다.",
    feeOnTransfer: "전송할 때 수수료가 붙는 토큰은 예치가 거부됩니다. 컨트랙트가 입금 전후 잔액을 대조합니다.",
    /* 고른 토큰이 곧 예치되는 토큰이다. GIWA에 없으면 서명할 대상이 없다 */
    noAddress: "컨트랙트 주소를 넣어야 실제로 예치됩니다. 없으면 예치가 화면에서만 처리됩니다.",
    notDeployed: "이 토큰은 GIWA Sepolia에 배포돼 있지 않습니다. 예치가 화면에서만 처리됩니다.",
    needSymbol: "토큰 심볼을 적어주세요.",
    needRate: "1 토큰이 몇 원인지 적어주세요.",
  },

  /* ── 5. KPI ── */
  kpi: {
    title: "KPI 설정",
    guide: "확인된 성과에만 예산이 차감됩니다. 항목마다 단가와 예산 한도를 정하면, 그 한도의 합이 예치 금액이 됩니다.",
    plannedDeposit: "예치 예정",
    verifiedBy: (source: string) => `검증: ${source}`,
    retention: (days: number) => ` · ${days}일 유지 조건`,
    unitPriceLabel: (unit: string) => `${unit}당 단가`,
    budgetLabel: "예산 한도",
    budgetError: "단가를 먼저 채워야 몇 건까지 정산되는지 계산됩니다.",
    /*
     * 단가와 한도를 넣으면 몇 건까지 정산되는지가 이 화면의 결론이다.
     * 입력칸 오른쪽 위 작은 힌트로 두면 눈이 가는 자리와 답이 있는 자리가 어긋난다.
     */
    capBefore: "최대 ",
    capValue: (units: number, unit: string) => `${units}${unit}`,
    capAfter: "까지 정산됩니다. 한도에 닿으면 그 항목은 거기서 멈춥니다.",
    needOne: "KPI를 하나 이상 고르세요.",
    addTerm: "+ 정산 조건 항목 추가",
  },

  /* ── 6. 브리프 ── */
  brief: {
    title: "브리프 — 검수 기준",
    guide1: "여기 적은 것이 ",
    guideStrong: "자동 검수의 기준",
    guide2:
      "이 됩니다. 예치하면 해시로 고정돼서 나중에 조건을 바꿔 지급을 거부할 수 없습니다. 크리에이터는 올리기 전에 이 기준으로 검토받습니다.",
    /*
     * 규칙을 고치면 이 값이 즉시 바뀐다. 고정된다는 말의 근거다.
     * `온체인 고정`으로 쓰지 않는다 — 체인에 들어가는 건 예치하는 순간이다.
     */
    hashNote: "예치할 때 이 값이 컨트랙트에 들어갑니다",
    addRule: "+ 검수 기준 추가",
    /**
     * 목표를 고르면 채워지는 기본 규칙 문구.
     *
     * ⚠️ 여기 적힌 글이 그대로 캠페인 데이터가 되고 `briefHash` 로 고정된다.
     * 만든 뒤에는 이 사전을 고쳐도 이미 만들어진 캠페인은 안 바뀐다 — 그게 맞다.
     */
    defaultRules: {
      base: {
        r1: '"비건 인증" 문구를 본문에 포함',
        r2: "할인코드를 캡션 첫 3줄 안에 노출",
        r3: "광고 표기(#ad 또는 #광고) 필수",
        r4: "경쟁 브랜드 언급 금지",
        r5: "의학적 효능 표현(치료·완치) 금지",
        r6: "실사용 후기 톤. 광고 카피체 지양",
        r7: "게시 후 30일간 삭제·비공개 전환 금지",
      },
      web3: {
        r1: "레퍼럴 링크를 본문 첫 3줄 안에 노출",
        r2: "컨트랙트 주소 원문 그대로 표기",
        r3: "광고 표기(#ad 또는 #광고) 필수",
        r4: "수익률·가격 상승 보장 표현 금지",
        r5: "경쟁 프로토콜 비방 금지",
        r6: "직접 써 본 후기 톤. 시세 선동 지양",
        r7: "게시 후 30일간 삭제·비공개 전환 금지",
      },
    },
  },

  /* ── 7. 검토 ── */
  review: {
    title: "검토",
    guide: "예치하면 여기 적힌 조건이 컨트랙트에 그대로 들어갑니다. 지금이 고칠 수 있는 마지막입니다.",
    untitled: "제목 없음",
    accessLabel: "모집 방식",
    gatesLabel: "참여 조건",
    gatesReputation: (temp: number, followers: string, category: string) =>
      `${temp}° 이상 · 팔로워 ${followers}+ · ${category}`,
    gatesAllowlist: (n: number) => `지명 ${n}명`,
    gatesOpen: "조건 없음",
    recruitLabel: "모집",
    recruitValue: (days: number, seats: number) => `${days}일 · ${seats}명`,
    codeLabel: "할인코드",
    codeUnset: "미설정",
    briefLabel: "브리프",
    briefValue: (n: number) => `${n}개 · 확정`,
    tokenLabel: "정산 수단",
    tokenUnset: "미지정",
    tokenProject: " · 자체 토큰",
    termsTitle: "지급 항목",
    termLine: (price: string, unit: string, max: number, source: string) =>
      `${price} / ${unit} · 최대 ${max}${unit} · ${source}`,
    depositLabel: "예치 금액",

    /* 서명이 몇 번 일어나는지 미리 알린다. 지갑 팝업이 두 번 뜨면 놀란다 */
    signTitleOn: "다음 화면에서 서명 2회",
    signTitleOff: "다음 화면에서 예치",
    sign1: (symbol: string) => `${symbol} 사용 승인`,
    sign1Desc: "예치금을 에스크로로 옮길 수 있게 승인합니다",
    sign2: "캠페인 생성 · 예치",
    sign2Desc: "조건과 예산이 컨트랙트에 확정됩니다",
    signNoteOn: "서명하면 실제 트랜잭션이 실행됩니다. 예치금이 에스크로에 보관되고, 가스는 GIWA ETH로 냅니다.",
    signNoteNoToken: (symbol: string) =>
      `고른 정산 수단(${symbol})이 GIWA Sepolia에 배포돼 있지 않아 이번 예치는 화면에서만 처리됩니다.`,
    signNoteOff: "컨트랙트가 아직 배포되지 않아 이번 예치는 화면에서만 처리됩니다. 배포 후 실제 서명으로 바뀝니다.",
    footNote: "예치 전까지 비용이 들지 않고, 성과 미달분은 모집 기간이 끝나면 돌려받습니다.",
  },
};
