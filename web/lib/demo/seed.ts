import type {
  AppState,
  BriefRule,
  Campaign,
  Goal,
  Influencer,
  Term,
  TermKind,
  TermPreset,
} from "./types";

/**
 * Term 프리셋 — 지급 항목의 원본.
 * 유형을 늘리는 데 컨트랙트 재배포가 필요 없다. EAS 스키마만 등록하면 된다.
 */
export const TERM_PRESETS: TermPreset[] = [
  {
    kind: "post",
    label: "콘텐츠 게시",
    desc: "브리프대로 올리면 정액 지급",
    schema: "naru.post.v1",
    unitLabel: "건",
    source: "공개 URL",
    trust: "top",
    unitPrice: 150_000,
    maxUnits: 1,
    requirePreApproval: true,
    retentionDays: 0,
  },
  {
    kind: "conversion",
    label: "구매 전환",
    desc: "할인코드로 발생한 주문당 지급",
    schema: "naru.conversion.v1",
    unitLabel: "건",
    source: "Shopify 주문 데이터",
    trust: "high",
    unitPrice: 12_000,
    maxUnits: 200,
    requirePreApproval: false,
    retentionDays: 0,
  },
  {
    kind: "retention",
    label: "게시물 유지",
    desc: "정해진 기간 지우지 않으면 잔금 지급",
    schema: "naru.retention.v1",
    unitLabel: "건",
    source: "공개 URL 주기 확인",
    trust: "top",
    unitPrice: 80_000,
    maxUnits: 1,
    requirePreApproval: false,
    retentionDays: 30,
  },
  {
    kind: "install",
    label: "앱 설치",
    desc: "추적된 설치 1건당 지급",
    schema: "naru.install.v1",
    unitLabel: "설치",
    source: "앱 어트리뷰션",
    trust: "high",
    unitPrice: 3_000,
    maxUnits: 500,
    requirePreApproval: false,
    retentionDays: 0,
  },
  {
    kind: "referral",
    label: "신규 지갑 유입",
    desc: "만들고 일정 기간 남아있는 지갑당 지급",
    schema: "naru.referral.v1",
    unitLabel: "지갑",
    source: "온체인",
    trust: "top",
    unitPrice: 5_000,
    maxUnits: 300,
    requirePreApproval: false,
    retentionDays: 7,
  },
  {
    kind: "tvl",
    label: "예치금 유치",
    desc: "레퍼럴로 들어온 예치액 기준",
    schema: "naru.tvl.v1",
    unitLabel: "천 USD",
    source: "온체인",
    trust: "top",
    unitPrice: 20_000,
    maxUnits: 100,
    requirePreApproval: false,
    retentionDays: 14,
  },
  {
    kind: "volume",
    label: "거래량",
    desc: "유입된 사용자의 누적 거래량",
    schema: "naru.volume.v1",
    unitLabel: "천 USD",
    source: "온체인",
    trust: "top",
    unitPrice: 8_000,
    maxUnits: 200,
    requirePreApproval: false,
    retentionDays: 0,
  },
  {
    kind: "visitors",
    label: "방문자 유입",
    desc: "링크를 타고 들어온 세션",
    schema: "naru.visitors.v1",
    unitLabel: "천 세션",
    source: "Naru 링크 서버",
    trust: "low",
    unitPrice: 4_000,
    maxUnits: 50,
    requirePreApproval: false,
    retentionDays: 0,
  },
  {
    kind: "engagement",
    label: "도달·저장",
    desc: "게시물 도달과 저장 수",
    schema: "naru.engagement.v1",
    unitLabel: "천 도달",
    source: "인스타그램 · 틱톡",
    trust: "high",
    unitPrice: 2_500,
    maxUnits: 300,
    requirePreApproval: false,
    retentionDays: 0,
  },
];

export function preset(kind: TermKind) {
  const found = TERM_PRESETS.find((p) => p.kind === kind);
  if (!found) throw new Error(`알 수 없는 지급 항목: ${kind}`);
  return found;
}

export function presetToTerm(p: TermPreset, budget: number): Term {
  const {desc: _desc, ...rest} = p;
  void _desc;
  return {...rest, id: `term_${p.kind}`, budget, spent: 0};
}

/**
 * 캠페인 목표 — 생성 첫 화면.
 * 필드를 처음부터 채우게 하지 않는다. 목표를 고르면 나머지가 채워진다.
 */
export const GOALS: Goal[] = [
  {
    id: "launch",
    emoji: "🚀",
    title: "신제품을 알리고 싶어요",
    desc: "게시 + 판매 전환 + 게시물 유지를 함께 겁니다",
    forWhom: "런칭·리뉴얼",
    termKinds: ["post", "conversion", "retention"],
  },
  {
    id: "sales",
    emoji: "🛒",
    title: "매출을 올리고 싶어요",
    desc: "실제 주문이 발생한 만큼만 지급합니다",
    forWhom: "재구매·시즌 프로모션",
    termKinds: ["conversion"],
  },
  {
    id: "install",
    emoji: "📱",
    title: "앱 설치를 늘리고 싶어요",
    desc: "설치가 추적된 만큼 지급합니다",
    forWhom: "앱 서비스",
    termKinds: ["post", "install"],
  },
  {
    id: "web3",
    emoji: "⛓️",
    title: "온체인 사용자를 모으고 싶어요",
    desc: "지갑 유입·예치금을 온체인으로 검증합니다",
    forWhom: "Web3 프로젝트",
    termKinds: ["referral", "tvl"],
  },
];

const BASE_RULES: BriefRule[] = [
  {id: "r1", kind: "must", text: '"비건 인증" 문구를 본문에 포함'},
  {id: "r2", kind: "must", text: "할인코드를 캡션 첫 3줄 안에 노출"},
  {id: "r3", kind: "must", text: "광고 표기(#ad 또는 #광고) 필수"},
  {id: "r4", kind: "forbid", text: "경쟁 브랜드 언급 금지"},
  {id: "r5", kind: "forbid", text: "의학적 효능 표현(치료·완치) 금지"},
  {id: "r6", kind: "tone", text: "실사용 후기 톤. 광고 카피체 지양"},
  {id: "r7", kind: "retain", text: "게시물 30일 이상 유지"},
];

const GOAL_BUDGET: Record<TermKind, number> = {
  post: 1_500_000,
  conversion: 1_200_000,
  retention: 300_000,
  install: 900_000,
  referral: 750_000,
  tvl: 1_000_000,
  volume: 800_000,
  visitors: 200_000,
  engagement: 500_000,
};

export function draftFromGoal(goal: Goal, brandName: string): Campaign {
  return {
    id: `cmp_${Date.now().toString(36)}`,
    goalId: goal.id,
    brand: brandName,
    title: "",
    product: "",
    token: "KRWx",
    deadlineDays: 30,
    claimGraceDays: 14,
    disputeWindowDays: 3,
    access: "reputation",
    eligibility: {minTemp: 38, minFollowers: 10_000, category: "뷰티", platform: "Instagram"},
    terms: goal.termKinds.map((k) => presetToTerm(preset(k), GOAL_BUDGET[k])),
    rules: BASE_RULES,
    briefHash: "0x7c1e0a…",
    discountCode: "",
    status: "draft",
    funded: 0,
    released: 0,
    createdAt: Date.now(),
  };
}

export const SEED_INFLUENCERS: Influencer[] = [
  {
    id: "inf_ana",
    handle: "@analuiza.skin",
    name: "Ana Luiza",
    country: "브라질",
    countryFlag: "🇧🇷",
    city: "상파울루",
    followers: 24_300,
    temp: 41.2,
    categories: ["뷰티", "스킨케어"],
    completed: 7,
    retentionRate: 100,
    hue: 168,
  },
  {
    id: "inf_mei",
    handle: "@mei.beautydiary",
    name: "Mei Tan",
    country: "말레이시아",
    countryFlag: "🇲🇾",
    city: "쿠알라룸푸르",
    followers: 41_800,
    temp: 44.6,
    categories: ["뷰티", "라이프스타일"],
    completed: 12,
    retentionRate: 100,
    hue: 36,
  },
  {
    id: "inf_sofia",
    handle: "@sofia.glow",
    name: "Sofía Martín",
    country: "멕시코",
    countryFlag: "🇲🇽",
    city: "과달라하라",
    followers: 8_900,
    temp: 37.1,
    categories: ["뷰티"],
    completed: 2,
    retentionRate: 50,
    hue: 300,
  },
];

export const HERO_INFLUENCER_ID = "inf_ana";

export function initialState(): AppState {
  return {
    brand: null,
    campaigns: [],
    influencers: SEED_INFLUENCERS.map((i) => ({...i})),
    session: null,
    sessionEmail: null,
    participations: [],
    submissions: [],
    payouts: [],
    conversions: {},
    balances: {},
  };
}

/** 심사위원용 지름길 — 가입·온보딩을 건너뛰고 운영 화면부터 본다 */
export function seededState(): AppState {
  const goal = GOALS[0];
  const campaign: Campaign = {
    ...draftFromGoal(goal, "물결 MULGYEOL"),
    id: "cmp_seed",
    title: "딥오션 세럼 글로벌 런칭",
    product: "딥오션 세럼 30ml",
    discountCode: "MULGYEOL15",
  };
  return {
    ...initialState(),
    brand: {
      email: "hello@mulgyeol.kr",
      brandName: "물결 MULGYEOL",
      category: "뷰티",
      country: "대한민국",
      website: "mulgyeol.kr",
      storeConnected: true,
      storeDomain: "mulgyeol.myshopify.com",
      payoutReady: true,
      onboarded: true,
    },
    campaigns: [campaign],
  };
}
