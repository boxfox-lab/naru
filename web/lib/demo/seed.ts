import type {BriefRule, Campaign, DemoState, Influencer, Term, TermPreset} from "./types";

/**
 * Term 프리셋 — 캠페인 생성 위저드 Step 2에서 카드로 담는다.
 * 이 목록이 곧 "컨트랙트 재배포 없이 캠페인 유형 확장"의 UI 증명이다 (PLANNING.md §3.2).
 */
export const TERM_PRESETS: TermPreset[] = [
  {
    kind: "post",
    label: "콘텐츠 게시",
    desc: "정해진 브리프대로 게시하면 정액 지급",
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
    desc: "할인코드로 발생한 실제 주문당 지급",
    schema: "naru.conversion.v1",
    unitLabel: "건",
    source: "Shopify Order API",
    trust: "high",
    unitPrice: 12_000,
    maxUnits: 200,
    requirePreApproval: false,
    retentionDays: 0,
  },
  {
    kind: "retention",
    label: "N일 유지",
    desc: "게시물을 지정 기간 유지하면 잔금 지급",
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
    desc: "어트리뷰션된 설치당 지급",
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
    label: "레퍼럴 지갑",
    desc: "생성 후 N일 잔존한 검증 지갑당 지급",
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
    label: "TVL 증가",
    desc: "레퍼럴 태그별 실 유입 예치액 기준",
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
    label: "트레이딩 볼륨",
    desc: "레퍼럴 유입 계정의 누적 거래량",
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
    label: "방문자 증가",
    desc: "유입 세션 기준. 신뢰도가 낮아 큰 예산을 걸지 않는다",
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
    label: "인게이지먼트",
    desc: "도달·저장·공유 지표 기준",
    schema: "naru.engagement.v1",
    unitLabel: "천 도달",
    source: "IG / TikTok API",
    trust: "high",
    unitPrice: 2_500,
    maxUnits: 300,
    requirePreApproval: false,
    retentionDays: 0,
  },
];

export function presetToTerm(preset: TermPreset, budget: number): Term {
  const {desc: _desc, ...rest} = preset;
  void _desc;
  return {...rest, id: `term_${preset.kind}`, budget, spent: 0};
}

export const SEED_RULES: BriefRule[] = [
  {id: "r1", kind: "must", text: '"비건 인증" 문구를 본문에 포함'},
  {id: "r2", kind: "must", text: "제공된 할인코드를 캡션 첫 3줄 안에 노출"},
  {id: "r3", kind: "must", text: "광고 표기(#ad 또는 #paidpartnership) 필수"},
  {id: "r4", kind: "forbid", text: "경쟁 브랜드 언급 금지"},
  {id: "r5", kind: "forbid", text: "의학적 효능 표현(치료·완치) 금지"},
  {id: "r6", kind: "tone", text: "실사용 후기 톤. 광고 카피체 지양"},
  {id: "r7", kind: "retain", text: "게시물 30일 이상 유지"},
];

const SEED_TERMS: Term[] = [
  presetToTerm(TERM_PRESETS[0], 1_500_000),
  presetToTerm(TERM_PRESETS[1], 1_200_000),
  presetToTerm(TERM_PRESETS[2], 300_000),
];

export const SEED_CAMPAIGN: Campaign = {
  id: "cmp_1",
  brand: "물결 MULGYEOL",
  title: "딥오션 세럼 글로벌 런칭",
  token: "KRWx",
  deadlineDays: 30,
  claimGraceDays: 14,
  disputeWindowDays: 3,
  access: "reputation",
  eligibility: {minTemp: 38, minFollowers: 10_000, category: "뷰티", platform: "Instagram"},
  terms: SEED_TERMS,
  rules: SEED_RULES,
  briefHash: "0x7c1e0a…",
  funded: 0,
  released: 0,
};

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

export function initialState(): DemoState {
  return {
    step: "idle",
    campaign: {...SEED_CAMPAIGN, terms: SEED_CAMPAIGN.terms.map((t) => ({...t, spent: 0}))},
    influencers: SEED_INFLUENCERS.map((i) => ({...i})),
    session: null,
    sessionEmail: null,
    participations: [],
    submissions: [],
    payouts: [],
    conversions: 0,
    balances: {},
  };
}

/** 데모 대본의 주인공 */
export const HERO_INFLUENCER_ID = "inf_ana";
