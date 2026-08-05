import {checkBrief, computeBriefHash} from "./brief";
import type {
  AppState,
  BriefRule,
  Campaign,
  CampaignStatus,
  Eligibility,
  Goal,
  GoalSegment,
  Influencer,
  Participation,
  Payout,
  Submission,
  Term,
  TermKind,
  TermPreset,
  Withdrawal,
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
    source: "X 게시물",
    live: true,
    trust: "top",
    unitPrice: 150_000,
    maxUnits: 1,
    requirePreApproval: true,
    retentionDays: 0,
  },
  {
    kind: "conversion",
    label: "구매 전환",
    desc: "할인코드로 들어온 주문 1건당 지급",
    schema: "naru.conversion.v1",
    unitLabel: "건",
    source: "Shopify 주문 데이터",
    live: false,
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
    source: "공개 URL 정기 확인",
    live: false,
    trust: "top",
    unitPrice: 80_000,
    maxUnits: 1,
    requirePreApproval: false,
    retentionDays: 30,
  },
  {
    kind: "install",
    label: "앱 설치",
    desc: "설치가 확인된 1건당 지급",
    schema: "naru.install.v1",
    unitLabel: "설치",
    source: "앱 어트리뷰션",
    live: false,
    trust: "high",
    unitPrice: 3_000,
    maxUnits: 500,
    requirePreApproval: false,
    retentionDays: 0,
  },
  {
    kind: "referral",
    label: "신규 지갑 유입",
    desc: "새로 만든 뒤 일정 기간 남아 있는 지갑당 지급",
    schema: "naru.referral.v1",
    unitLabel: "지갑",
    source: "온체인",
    live: false,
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
    live: false,
    trust: "top",
    unitPrice: 20_000,
    maxUnits: 100,
    requirePreApproval: false,
    retentionDays: 14,
  },
  {
    kind: "volume",
    label: "거래량",
    desc: "데려온 사용자가 쌓은 누적 거래량",
    schema: "naru.volume.v1",
    unitLabel: "천 USD",
    source: "온체인",
    live: false,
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
    source: "NARU 링크 서버",
    live: false,
    trust: "low",
    unitPrice: 4_000,
    maxUnits: 50,
    requirePreApproval: false,
    retentionDays: 0,
  },
  {
    /**
     * 팔로워 증가.
     *
     * ⚠️ 이 제품이 공격하는 구조가 "가격 = 팔로워 수"다. 그래서 이 항목은
     * 조심해서 쓴다 — 유지 기간을 걸어 산 팔로워가 살아남지 못하게 하고,
     * 신뢰도를 낮게 잡아 광고주가 예산을 적게 걸도록 유도한다
     * (PLANNING.md §3.2 — 낮은 소스에 돈을 적게 건다).
     *
     * 캠페인 시작 시점 스냅샷과 대조해야 하므로 게시 확인보다 한 단계 더 든다.
     */
    kind: "follower",
    label: "팔로워 증가",
    desc: "캠페인 기간에 늘고 유지된 팔로워당 지급",
    schema: "naru.follower.v1",
    unitLabel: "명",
    source: "X 프로필 · 기간 대조",
    live: false,
    trust: "low",
    unitPrice: 90,
    maxUnits: 20_000,
    requirePreApproval: false,
    retentionDays: 14,
  },
  {
    kind: "engagement",
    label: "도달·저장",
    desc: "게시물 도달과 저장 수",
    schema: "naru.engagement.v1",
    unitLabel: "천 도달",
    source: "X 게시물 지표",
    live: false,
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

/**
 * 상한은 예산에서 파생한다.
 * 프리셋의 `maxUnits`는 1인당 기준이라 캠페인 상한으로 쓰면 예산과 어긋난다
 * (게시 예산 90만 원에 상한 1건이면 75만 원이 영원히 잠긴다).
 * 예산 ÷ 단가가 곧 최대 건수다.
 */
export function unitCap(budget: number, unitPrice: number) {
  return unitPrice > 0 ? Math.max(1, Math.floor(budget / unitPrice)) : 0;
}

export function presetToTerm(p: TermPreset, budget: number): Term {
  const {desc: _desc, ...rest} = p;
  void _desc;
  return {
    ...rest,
    id: `term_${p.kind}`,
    budget,
    spent: 0,
    /* 프리셋의 maxUnits는 1인당 기준이다. 캠페인 상한으로 덮기 전에 옮겨 둔다 */
    perPerson: p.maxUnits,
    maxUnits: unitCap(budget, p.unitPrice),
  };
}

/**
 * 캠페인 목표 — 생성 첫 화면.
 * 필드를 처음부터 채우게 하지 않는다. 목표를 고르면 나머지가 채워진다.
 */
/**
 * 캠페인 목표.
 *
 * 초기 고객은 Web3 마케팅과 KOL이다. 그래서 Web3 목표를 먼저 두고,
 * 커머스는 뒤에 붙인다. 목표마다 잠기는 KPI가 다르고, 검증 소스도 다르다 —
 * Web3 쪽은 전부 온체인에서 직접 읽으므로 신뢰도가 최상이다.
 */
/**
 * 참여 조건의 분야 선택지.
 * Web3 셋이 앞에 온다 — 초기 고객이 그쪽이다.
 */
/**
 * 활동 분야.
 *
 * ⚠️ **번역하지 않는다.** 이 값은 `Eligibility.category`로 온체인에 bytes32로
 * 들어가고, 크리에이터 프로필의 분야와 글자 그대로 대조된다. 화면 언어에 따라
 * 값이 바뀌면 이미 올라간 캠페인이 아무와도 안 맞는다.
 * 화면에 적는 이름은 사전에 있다 (`t.app.newCampaign.categoryName`).
 */
export const CATEGORIES = [
  "Web3",
  "디파이",
  "트레이딩",
  "뷰티",
  "스킨케어",
  "라이프스타일",
  "식품",
  "패션",
  "앱",
] as const;

export const GOALS: Goal[] = [
  {
    id: "token_launch",
    segment: "web3",
    popular: true,
    category: "Web3",
    termKinds: ["post", "follower", "referral", "retention"],
  },
  {
    id: "onchain_users",
    segment: "web3",
    category: "디파이",
    termKinds: ["referral", "tvl"],
  },
  {
    id: "trading_volume",
    segment: "web3",
    category: "트레이딩",
    termKinds: ["volume", "tvl"],
  },
  {
    id: "launch",
    segment: "commerce",
    category: "뷰티",
    termKinds: ["post", "conversion", "retention"],
  },
  {
    id: "sales",
    segment: "commerce",
    category: "뷰티",
    termKinds: ["conversion"],
  },
  {
    id: "install",
    segment: "commerce",
    category: "앱",
    termKinds: ["post", "install"],
  },
];

/*
 * 브리프 기본값의 **뼈대**.
 *
 * `check`가 판정 기준이다. id는 순서·해시용이라 캠페인마다 뜻이 다르다 (types.ts).
 *
 * ⚠️ 규칙 **본문은 여기 없다.** 그건 광고주가 쓰는 글이고, 예치할 때
 * `briefHash`로 고정돼 온체인 어테스테이션에 실린다 — 만드는 사람의 언어로
 * 적혀야 한다. 기본 문구는 사전에 있고(`t.app.newCampaign.defaultRules`),
 * `draftFromGoal`이 캠페인을 만들 때 한 번 채워 넣는다. 그 뒤로는 데이터다.
 */
const BASE_RULE_SHAPE: Omit<BriefRule, "text">[] = [
  {id: "r1", kind: "must", check: "vegan_mention"},
  {id: "r2", kind: "must", check: "code_in_head"},
  {id: "r3", kind: "must", check: "ad_disclosure"},
  {id: "r4", kind: "forbid", check: "no_competitor_brand"},
  {id: "r5", kind: "forbid", check: "no_medical_claim"},
  {id: "r6", kind: "tone", check: "manual"},
  {id: "r7", kind: "retain", check: "retention"},
];

/**
 * 목표를 고르면 채워지는 기본 예산.
 * 단가의 배수로 맞춰 뒀다 — 나눠떨어지지 않으면 끝자리가 영원히 안 쓰이는 돈이 된다.
 * launch 목표 합계는 300만 원 (게시 6건 · 전환 135건 · 유지 6건).
 */
const GOAL_BUDGET: Record<TermKind, number> = {
  post: 900_000,
  conversion: 1_620_000,
  retention: 480_000,
  install: 900_000,
  referral: 750_000,
  tvl: 1_000_000,
  volume: 800_000,
  visitors: 200_000,
  engagement: 500_000,
  follower: 450_000,
};

/**
 * Web3 캠페인 브리프.
 * 할인코드·비건 같은 커머스 규칙이 들어갈 자리가 아니다.
 * 미등록 증권 표현과 수익 보장은 규제 위험이라 금지 항목으로 못박는다.
 */
const WEB3_RULE_SHAPE: Omit<BriefRule, "text">[] = [
  {id: "r1", kind: "must", check: "code_in_head"},
  /* 컨트랙트 주소는 캠페인마다 달라서 대조할 기준값이 없다. 광고주가 검수에서 본다 */
  {id: "r2", kind: "must", check: "manual"},
  {id: "r3", kind: "must", check: "ad_disclosure"},
  {id: "r4", kind: "forbid", check: "no_return_promise"},
  /* 비방은 낱말로 못 가른다 */
  {id: "r5", kind: "forbid", check: "manual"},
  {id: "r6", kind: "tone", check: "manual"},
  {id: "r7", kind: "retain", check: "retention"},
];

/**
 * 표본 캠페인이 쓰는 커머스 기본 규칙.
 *
 * 위저드 기본값(`BASE_RULE_SHAPE` + 사전)과 달리 문구가 여기 박혀 있다 —
 * 표본은 만들어진 캠페인이라 이미 확정된 데이터고, 화면 언어를 따라 바뀌면 안 된다.
 */
const SEED_BASE_RULES: BriefRule[] = [
  {id: "r1", kind: "must", text: '"비건 인증" 문구를 본문에 포함', check: "vegan_mention"},
  {id: "r2", kind: "must", text: "할인코드를 캡션 첫 3줄 안에 노출", check: "code_in_head"},
  {id: "r3", kind: "must", text: "광고 표기(#ad 또는 #광고) 필수", check: "ad_disclosure"},
  {id: "r4", kind: "forbid", text: "경쟁 브랜드 언급 금지", check: "no_competitor_brand"},
  {id: "r5", kind: "forbid", text: "의학적 효능 표현(치료·완치) 금지", check: "no_medical_claim"},
  {id: "r6", kind: "tone", text: "실사용 후기 톤. 광고 카피체 지양", check: "manual"},
  {id: "r7", kind: "retain", text: "게시 후 30일간 삭제·비공개 전환 금지", check: "retention"},
];

/** 뼈대에 사전의 문구를 붙여 실제 규칙으로 만든다 */
function rulesFor(segment: GoalSegment, text: Record<string, string>): BriefRule[] {
  const shape = segment === "web3" ? WEB3_RULE_SHAPE : BASE_RULE_SHAPE;
  return shape.map((r) => ({...r, text: text[r.id] ?? ""}));
}

export function draftFromGoal(
  goal: Goal,
  brandName: string,
  ruleText: Record<string, string>,
): Campaign {
  const rules = rulesFor(goal.segment, ruleText);
  return {
    id: `cmp_${Date.now().toString(36)}`,
    goalId: goal.id,
    brand: brandName,
    title: "",
    product: "",
    token: "KRWx",
    tokenRate: 1,
    seats: 20,
    deadlineDays: 30,
    claimGraceDays: 14,
    disputeWindowDays: 3,
    access: "reputation",
    /* Web3 KOL은 X(트위터)가 주 무대다. 목표에 따라 기본 조건이 갈린다 */
    eligibility: {
      minTemp: 38,
      minFollowers: 10_000,
      category: goal.category,
      platform: goal.segment === "web3" ? "X" : "Instagram",
    },
    allowlist: [],
    terms: goal.termKinds.map((k) => presetToTerm(preset(k), GOAL_BUDGET[k])),
    rules,
    /* 지어낸 값이 아니다. 규칙에서 계산한다 — 규칙이 바뀌면 해시도 바뀐다 */
    briefHash: computeBriefHash(rules),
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
    categories: ["뷰티", "스킨케어", "라이프스타일"],
    completed: 7,
    retentionRate: 100,
    hue: 168,
    email: "ana.luiza@example.com",
    payout: {bank: "Nubank", last4: "4417", holder: "ANA LUIZA SOUZA"},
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
    categories: ["뷰티", "라이프스타일", "앱"],
    completed: 12,
    retentionRate: 100,
    hue: 36,
    email: "mei@example.com",
  },
  {
    id: "inf_priya",
    handle: "@priya.glowup",
    name: "Priya Raman",
    country: "인도",
    countryFlag: "🇮🇳",
    city: "뭄바이",
    followers: 61_200,
    temp: 42.9,
    categories: ["뷰티", "라이프스타일", "앱"],
    completed: 15,
    retentionRate: 93,
    hue: 12,
    email: "priya@example.com",
  },
  {
    id: "inf_linh",
    handle: "@linh.skinlog",
    name: "Linh Nguyen",
    country: "베트남",
    countryFlag: "🇻🇳",
    city: "호치민",
    followers: 33_600,
    temp: 39.8,
    categories: ["뷰티", "스킨케어"],
    completed: 9,
    retentionRate: 100,
    hue: 200,
    email: "linh@example.com",
  },
  {
    id: "inf_dewi",
    handle: "@dewi.rutin",
    name: "Dewi Anggraini",
    country: "인도네시아",
    countryFlag: "🇮🇩",
    city: "자카르타",
    followers: 17_400,
    temp: 38.4,
    categories: ["스킨케어"],
    completed: 4,
    retentionRate: 100,
    hue: 268,
    email: "dewi@example.com",
  },
  /* ── Web3 KOL ── 초기 고객이 Web3라 이쪽이 실제 공급이다.
     팔로워는 커머스보다 작지만 지갑을 실제로 움직이는 층이다 */
  {
    id: "inf_kaito",
    handle: "@kaito_onchain",
    name: "Kaito",
    country: "싱가포르",
    countryFlag: "🇸🇬",
    city: "싱가포르",
    followers: 38_400,
    temp: 45.1,
    categories: ["Web3", "디파이", "트레이딩"],
    completed: 18,
    retentionRate: 100,
    hue: 210,
    email: "kaito@example.com",
  },
  {
    id: "inf_zeta",
    handle: "@zeta.eth",
    name: "Zeta",
    country: "미국",
    countryFlag: "🇺🇸",
    city: "뉴욕",
    followers: 72_500,
    temp: 43.4,
    categories: ["Web3", "디파이"],
    completed: 21,
    retentionRate: 95,
    hue: 280,
    email: "zeta@example.com",
  },
  {
    id: "inf_minjun",
    handle: "@minjun_defi",
    name: "김민준",
    country: "대한민국",
    countryFlag: "🇰🇷",
    city: "서울",
    followers: 21_700,
    temp: 40.6,
    categories: ["Web3", "트레이딩"],
    completed: 11,
    retentionRate: 100,
    hue: 150,
    email: "minjun@example.com",
  },
  {
    id: "inf_degen",
    handle: "@degen_maxi",
    name: "0xDegen",
    country: "포르투갈",
    countryFlag: "🇵🇹",
    city: "리스본",
    followers: 14_200,
    temp: 37.8,
    categories: ["트레이딩"],
    completed: 5,
    retentionRate: 60,
    hue: 24,
    email: "degen@example.com",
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
    email: "sofia@example.com",
  },
];

/**
 * 모집 중인 광고를 채우는 사람들.
 *
 * 자리 진행바가 늘 "0명 참여"면 아무도 안 오는 곳처럼 보인다. 그렇다고 같은
 * 사람을 한 광고에 두 번 넣으면 그 사람 목록에 같은 광고가 두 번 뜬다.
 * 그래서 머릿수만큼 실제 사람을 만들어 둔다. 이들은 로그인하지 않는다.
 */
const CROWD_NAMES = [
  ["Nadia Rahman", "@nadia.daily", "🇲🇾", "조호바루"],
  ["Thao Pham", "@thao.review", "🇻🇳", "다낭"],
  ["Cari Mendes", "@cari.rotina", "🇧🇷", "히우"],
  ["Ines Duarte", "@ines.edit", "🇵🇹", "리스본"],
  ["Yuki Mori", "@yuki.note", "🇯🇵", "오사카"],
  ["Aya Karim", "@aya.pick", "🇦🇪", "두바이"],
  ["Lena Fischer", "@lena.plan", "🇩🇪", "베를린"],
  ["Rina Putri", "@rina.hari", "🇮🇩", "반둥"],
  ["Mia Torres", "@mia.dia", "🇲🇽", "몬테레이"],
  ["Sara Yildiz", "@sara.gunluk", "🇹🇷", "이스탄불"],
  ["Joy Adeyemi", "@joy.styles", "🇳🇬", "라고스"],
  ["Elif Kaya", "@elif.log", "🇹🇷", "이즈미르"],
  ["Hana Kim", "@hana.rec", "🇰🇷", "서울"],
  ["Bea Santos", "@bea.vida", "🇵🇭", "세부"],
];

export const CROWD_INFLUENCERS: Influencer[] = CROWD_NAMES.map(
  ([name, handle, countryFlag, city], i): Influencer => ({
    id: `inf_c${i}`,
    handle,
    name,
    country: city,
    countryFlag,
    city,
    followers: 6_000 + ((i * 7_300) % 52_000),
    temp: +(37.4 + ((i * 13) % 9)).toFixed(1),
    categories: [CATEGORIES[i % CATEGORIES.length]],
    completed: 1 + (i % 9),
    retentionRate: 100 - (i % 3) * 7,
    hue: (i * 47) % 360,
    email: `${handle.slice(1)}@example.com`,
  }),
);

export const HERO_INFLUENCER_ID = "inf_ana";

/** 둘러보기로 들어올 때 쓰는 계정 */
export const SAMPLE_INFLUENCER_EMAIL = "ana.luiza@example.com";

/**
 * 이메일로 들어온 사람을 찾는다.
 * 모르는 주소면 Ana로 붙인다 — 텔레그램에서 처음 들어온 사람이 빈 화면을 보면 안 된다.
 */
export function influencerByEmail(email: string): string {
  const hit = SEED_INFLUENCERS.find((i) => i.email.toLowerCase() === email.trim().toLowerCase());
  return hit?.id ?? HERO_INFLUENCER_ID;
}

export function initialState(): AppState {
  return {
    brand: null,
    campaigns: [],
    influencers: [...SEED_INFLUENCERS, ...CROWD_INFLUENCERS].map((i) => ({...i})),
    session: null,
    sessionEmail: null,
    participations: [],
    submissions: [],
    payouts: [],
    withdrawals: [],
    conversions: {},
    balances: {},
    draft: null,
    lastCreatedId: null,
  };
}

/* ─────────────────────────── 표본 시드 ───────────────────────────
 * UX.md §3.4: "빈 화면에서 시작하면 90초를 다 못 쓴다."
 *
 * 광고주(물결)는 캠페인 3일차에서 시작한다 — 예치는 끝났고, 4명이 참여했고,
 * 2명은 이미 올려서 정산까지 받았고, 1명은 수정 요청을 받아 다시 쓰는 중이다.
 * 딱 하나만 비워 둔다: Ana의 검토 대기 초안. 광고주가 승인 → 지급을 누르면
 * Ana의 대금이 실제로 오른다.
 *
 * 크리에이터(Ana)는 광고 5건을 들고 시작한다. 한 건만 있으면 목록 화면이
 * 성립하지 않고, 무엇보다 "여기 오면 일이 있다"가 안 보인다.
 *   진행 중 3건 — 물결(검수 결과 대기) · BitBake(게시할 차례) · 들녘(고칠 차례)
 *   끝난 것 2건 — 한아름 · SEOUL LOOP. 여기서 나온 대금이 잔액의 근거다.
 * ──────────────────────────────────────────────────────────────── */

const DAY = 86_400_000;

/** 다른 브랜드 캠페인을 한 줄로 조립한다. 예산·상태·지출을 직접 준다 */
function makeCampaign(o: {
  id: string;
  brand: string;
  title: string;
  product: string;
  goalId: string;
  seats: number;
  discountCode: string;
  budgets: Partial<Record<TermKind, number>>;
  rules: BriefRule[];
  eligibility: Eligibility;
  status: CampaignStatus;
  createdAt: number;
  deadlineDays: number;
  /** termId → 이미 나간 금액 */
  spent: Record<string, number>;
}): Campaign {
  const terms = (Object.keys(o.budgets) as TermKind[]).map((kind) => {
    const t = presetToTerm(preset(kind), o.budgets[kind] ?? 0);
    return {...t, spent: o.spent[t.id] ?? 0};
  });
  const funded = terms.reduce((s, t) => s + t.budget, 0);
  return {
    id: o.id,
    goalId: o.goalId,
    brand: o.brand,
    title: o.title,
    product: o.product,
    token: "KRWx",
    tokenRate: 1,
    seats: o.seats,
    deadlineDays: o.deadlineDays,
    claimGraceDays: 14,
    disputeWindowDays: 3,
    access: "reputation",
    eligibility: o.eligibility,
    allowlist: [],
    terms,
    rules: o.rules,
    briefHash: computeBriefHash(o.rules),
    discountCode: o.discountCode,
    status: o.status,
    funded,
    released: terms.reduce((s, t) => s + t.spent, 0),
    createdAt: o.createdAt,
  };
}

const MEI_POST = `MULGYEOL15 코드로 15% 할인받으실 수 있어요 :)

딥오션 세럼 30ml 한 달 기록입니다. 비건 인증 제품이라
피부 예민한 편인 저도 매일 밤 부담 없이 썼어요.

건조한 볼 위주로 3방울씩. 자극은 한 번도 없었습니다. #광고`;

const PRIYA_POST = `Use MULGYEOL15 for 15% off — 딥오션 세럼 30ml

비건 인증 확인하고 시작한 4주 루틴. 밤에만, 3방울.
결이 정리되는 느낌이 확실히 있었어요. #ad`;

/** 일부러 광고 표기를 빼 뒀다. 광고주가 왜 반려했는지 화면에서 읽혀야 한다 */
const LINH_DRAFT = `MULGYEOL15 15% off!

딥오션 세럼 30ml 써봤어요. 비건 인증 제품이고
저녁 루틴에 넣기 좋았습니다.`;

/** 체크를 전부 통과한다 — 광고주가 바로 승인을 누를 수 있어야 한다 */
const ANA_DRAFT = `Cupom MULGYEOL15 · 15% 할인

딥오션 세럼 30ml, 한 달 써본 후기예요. 비건 인증 받은 제품이라
민감성인 저도 매일 밤 부담 없이 썼습니다.

밤에 3방울씩 건조한 부위 위주로 발랐어요. #광고`;

/* ── Ana가 들고 있는 다른 광고들 ──────────────────────────────── */

const SNACK_RULES: BriefRule[] = [
  {id: "r1", kind: "must", text: '"비건 인증" 문구를 본문에 포함'},
  {id: "r2", kind: "must", text: "할인코드를 캡션 첫 3줄 안에 노출"},
  {id: "r3", kind: "must", text: "광고 표기(#ad 또는 #광고) 필수"},
  {id: "r6", kind: "tone", text: "실사용 후기 톤. 광고 카피체 지양"},
];

const BAKE_RULES: BriefRule[] = [
  {id: "r2", kind: "must", text: "초대코드를 캡션 첫 3줄 안에 노출"},
  {id: "r3", kind: "must", text: "광고 표기(#ad 또는 #광고) 필수"},
  {id: "r4", kind: "forbid", text: "경쟁 앱 언급 금지"},
  {id: "r6", kind: "tone", text: "실사용 후기 톤. 광고 카피체 지양"},
  {id: "r7", kind: "retain", text: "게시 후 30일간 삭제·비공개 전환 금지"},
];

/** 아직 참여하지 않은 광고들에 붙는 기본 요청사항 */
const OPEN_RULES: BriefRule[] = [
  {id: "r2", kind: "must", text: "받으신 코드를 캡션 첫 3줄 안에 노출"},
  {id: "r3", kind: "must", text: "광고 표기(#ad 또는 #광고) 필수"},
  {id: "r4", kind: "forbid", text: "경쟁 서비스 언급 금지"},
  {id: "r6", kind: "tone", text: "실사용 후기 톤. 광고 카피체 지양"},
  {id: "r7", kind: "retain", text: "게시 후 30일간 삭제·비공개 전환 금지"},
];

const LOOK_RULES: BriefRule[] = [
  {id: "r3", kind: "must", text: "광고 표기(#ad 또는 #광고) 필수"},
  {id: "r4", kind: "forbid", text: "경쟁 브랜드 언급 금지"},
  {id: "r6", kind: "tone", text: "실착 후기 톤"},
  {id: "r7", kind: "retain", text: "게시 후 30일간 삭제·비공개 전환 금지"},
];

/** 광고 표기가 빠졌다. Ana가 고쳐서 다시 보내야 하는 초안 */
const ANA_SNACK_DRAFT = `DEULNYEOK10 코드로 10% 할인받으실 수 있어요

들녘 비건 스낵 2주 먹어본 기록이에요. 비건 인증 받은 제품이라
성분 안 따져도 돼서 간식 고르기가 편했습니다.

오후에 하나씩, 커피랑 같이 먹었어요.`;

/** 검수를 통과한 초안. Ana는 이걸 올리고 주소만 넣으면 된다 */
const ANA_BAKE_DRAFT = `초대코드 BAKEANA 넣으면 첫 리워드를 두 배로 받아요

BitBake 3주째 쓰는 중입니다. 출석만 눌러도 포인트가 쌓여서
아침 커피값 정도는 나옵니다.

알림을 꺼 둬도 자동으로 적립돼요. #광고`;

const ANA_HANAREUM_POST = `HANAREUM20 · 20% 할인

두 번째로 주문한 앰플이에요. 처음 쓴 게 좋아서 다시 샀습니다.
아침에만 두 방울씩 넉 달째 쓰는 중이에요. #광고`;

const ANA_LOOP_POST = `SEOUL LOOP SS 룩북 · 실착 컷

168cm에 M 사이즈 입었어요. 어깨가 넉넉해서 안에 니트 껴입어도
당기지 않습니다. 세탁 두 번 했는데 아직 늘어난 데는 없어요. #광고`;

export function seededState(): AppState {
  const now = Date.now();
  /**
   * 히어로 캠페인은 커머스 런칭이다. GOALS의 순서가 바뀌어도 따라가면 안 된다 —
   * 실제로 Web3 목표를 앞으로 옮겼을 때 화장품 캠페인에 "신규 지갑 유입" KPI가
   * 붙어버린 적이 있다. id로 명시해 고정한다.
   */
  const goal = GOALS.find((g) => g.id === "launch") ?? GOALS[0];

  /* 표본이라 규칙 문구를 여기서 그대로 준다 — 사전을 끌어오면 시드가 화면에 묶인다 */
  const base = draftFromGoal(
    goal,
    "물결 MULGYEOL",
    Object.fromEntries(SEED_BASE_RULES.map((r) => [r.id, r.text])),
  );

  const spent: Record<string, number> = {
    term_post: 300_000, // 2명 × 150,000
    term_conversion: 348_000, // 29건 × 12,000
    term_retention: 0, // 30일이 아직 안 지났다
  };

  const campaign: Campaign = {
    ...base,
    id: "cmp_seed",
    title: "딥오션 세럼 글로벌 런칭",
    product: "딥오션 세럼 30ml",
    about: "민감성 피부용 스킨케어를 만들어요. 2019년부터 국내에서만 팔았고 이번에 처음 해외로 나가요.",
    /* 표본 데이터다. 남의 실제 도메인을 적지 않으려고 예약된 example.com 을 쓴다 */
    site: "mulgyeol.example.com",
    /*
     * 배경 두 칸 — 표본에도 채워 둔다. 비워 두면 `/tour` 를 걷는 사람이 이 칸의
     * 존재를 모르고, 광고주가 왜 적어야 하는지도 알 수 없다.
     *
     * ⚠️ 마지막 줄이 규칙(`비건 표기`)을 대신하지 않게 적는다. 판정은 `rules` 로만 한다.
     */
    why: "국내에서는 입소문으로 컸는데 해외에는 브랜드를 아는 분이 없어요.\n광고 문구로 설명하기보다, 민감성 피부에도 쓸 수 있다는 걸 실제로 써 본 분의 후기로 알리고 싶어요.",
    wanted: "피부가 예민해서 성분을 따져 보시는 분이면 좋겠어요.\n하루 써 보고 쓴 후기보다 2주쯤 써 보고 느낀 그대로 적어 주시는 걸 원해요.",
    discountCode: "MULGYEOL15",
    status: "active",
    funded: base.terms.reduce((s, t) => s + t.budget, 0),
    released: Object.values(spent).reduce((s, n) => s + n, 0),
    createdAt: now - 3 * DAY,
    terms: base.terms.map((t) => ({...t, spent: spent[t.id] ?? 0})),
  };

  /* ── Ana가 들고 있는 나머지 4건 ───────────────────────────── */

  const beauty: Eligibility = {
    minTemp: 38,
    minFollowers: 10_000,
    category: "뷰티",
    platform: "Instagram",
  };

  const snack = makeCampaign({
    id: "cmp_snack",
    brand: "들녘 비건",
    title: "비건 스낵 신제품 리뷰",
    product: "들녘 곡물바 6종",
    goalId: "launch",
    seats: 18,
    discountCode: "DEULNYEOK10",
    budgets: {post: 600_000, conversion: 1_000_000},
    rules: SNACK_RULES,
    eligibility: {...beauty, minFollowers: 5_000, category: "식품"},
    status: "active",
    createdAt: now - 6 * DAY,
    deadlineDays: 30,
    spent: {term_post: 150_000},
  });

  const bake = makeCampaign({
    id: "cmp_bake",
    brand: "BitBake",
    title: "리워드 앱 설치",
    product: "BitBake 앱",
    goalId: "install",
    seats: 30,
    discountCode: "BAKEANA",
    budgets: {post: 900_000, install: 1_500_000},
    rules: BAKE_RULES,
    eligibility: {...beauty, minFollowers: 3_000, category: "앱", platform: "TikTok"},
    status: "active",
    createdAt: now - 9 * DAY,
    deadlineDays: 30,
    spent: {term_post: 150_000, term_install: 360_000},
  });

  const hanareum = makeCampaign({
    id: "cmp_hanareum",
    brand: "한아름 코스메틱",
    title: "재구매 시즌 프로모션",
    product: "수분 앰플 50ml",
    goalId: "sales",
    seats: 25,
    discountCode: "HANAREUM20",
    budgets: {conversion: 1_200_000},
    rules: [SNACK_RULES[1], SNACK_RULES[2], SNACK_RULES[3]],
    eligibility: {...beauty, minFollowers: 3_000},
    status: "closed",
    createdAt: now - 62 * DAY,
    deadlineDays: 30,
    spent: {term_conversion: 1_008_000},
  });

  const loop = makeCampaign({
    id: "cmp_loop",
    brand: "SEOUL LOOP",
    title: "SS 컬렉션 룩북",
    product: "SS26 오버셔츠",
    goalId: "launch",
    seats: 14,
    discountCode: "",
    budgets: {post: 900_000, engagement: 1_100_000},
    rules: LOOK_RULES,
    eligibility: {...beauty, minFollowers: 15_000, category: "패션"},
    status: "closed",
    createdAt: now - 96 * DAY,
    deadlineDays: 30,
    spent: {term_post: 450_000, term_engagement: 410_000},
  });

  /* ── 아직 아무 데도 안 묶인, 참여할 수 있는 광고들 ─────────────
   * 여기가 비면 "광고 찾기"가 빈 화면이 된다. 크리에이터가 계속 오는 이유는
   * 결국 받을 광고가 있느냐다. 랜딩에 걸어 둔 목록과 브랜드·예산을 맞춰 둔다.
   * ─────────────────────────────────────────────────────────── */

  const open = [
    makeCampaign({
      id: "cmp_giwa",
      brand: "GIWA 생태계 프로젝트",
      title: "지갑 유입 · 예치금 유치",
      product: "GIWA 네트워크",
      goalId: "web3",
      seats: 15,
      discountCode: "GIWA-NARU",
      budgets: {referral: 750_000, tvl: 1_000_000},
      rules: OPEN_RULES,
      eligibility: {minTemp: 36.5, minFollowers: 5_000, category: "Web3", platform: "X"},
      status: "active",
      createdAt: now - 21 * DAY,
      deadlineDays: 30,
      spent: {},
    }),
    makeCampaign({
      id: "cmp_dex",
      brand: "온체인 거래소",
      title: "거래량 유치 캠페인",
      product: "스텔스 런칭",
      goalId: "web3",
      seats: 12,
      discountCode: "DEX-NARU",
      budgets: {referral: 400_000, volume: 800_000},
      rules: OPEN_RULES,
      eligibility: {minTemp: 38, minFollowers: 8_000, category: "Web3", platform: "X"},
      status: "active",
      createdAt: now - 27 * DAY,
      deadlineDays: 30,
      spent: {term_referral: 120_000},
    }),
    makeCampaign({
      id: "cmp_cafe",
      brand: "연남 로스터리",
      title: "원두 정기구독 전환",
      product: "싱글오리진 250g",
      goalId: "sales",
      seats: 10,
      discountCode: "YEONNAM15",
      budgets: {conversion: 400_000, retention: 300_000},
      rules: OPEN_RULES,
      eligibility: {
        minTemp: 36.5,
        minFollowers: 2_000,
        category: "라이프스타일",
        platform: "Instagram",
      },
      status: "active",
      createdAt: now - 16 * DAY,
      deadlineDays: 30,
      spent: {term_conversion: 96_000},
    }),
    makeCampaign({
      id: "cmp_ledger",
      brand: "가계부 앱",
      title: "설치 후 7일 잔존",
      product: "가계부 앱 파일럿",
      goalId: "install",
      seats: 20,
      discountCode: "LEDGER7",
      budgets: {install: 900_000},
      rules: OPEN_RULES,
      eligibility: {
        minTemp: 36.5,
        minFollowers: 1_000,
        category: "라이프스타일",
        platform: "TikTok",
      },
      status: "active",
      createdAt: now - 9 * DAY,
      deadlineDays: 30,
      spent: {term_install: 210_000},
    }),

    /* ── Ana 분야에 맞는 것들 ── */
    makeCampaign({
      id: "cmp_derma",
      brand: "루민 더마",
      title: "저자극 선크림 신제품 리뷰",
      product: "데일리 톤업 선크림 50ml",
      goalId: "launch",
      seats: 12,
      discountCode: "LUMIN15",
      budgets: {post: 750_000, conversion: 960_000, retention: 400_000},
      rules: SEED_BASE_RULES,
      eligibility: {minTemp: 40, minFollowers: 20_000, category: "스킨케어", platform: "Instagram"},
      status: "active",
      createdAt: now - 4 * DAY,
      deadlineDays: 30,
      spent: {term_post: 300_000, term_conversion: 264_000},
    }),
    makeCampaign({
      id: "cmp_hair",
      brand: "결담",
      title: "두피 앰플 런칭",
      product: "두피 진정 앰플 80ml",
      goalId: "launch",
      seats: 8,
      discountCode: "GYULDAM10",
      budgets: {post: 600_000, conversion: 600_000},
      rules: SNACK_RULES,
      /* Web3 KOL은 X(트위터)가 주 무대다. 목표에 따라 기본 조건이 갈린다 */
    eligibility: {
      minTemp: 38,
      minFollowers: 10_000,
      category: goal.category,
      platform: goal.segment === "web3" ? "X" : "Instagram",
    },
      status: "active",
      createdAt: now - 24 * DAY,
      deadlineDays: 30,
      spent: {term_post: 450_000, term_conversion: 336_000},
    }),
    makeCampaign({
      id: "cmp_meal",
      brand: "한끼밀",
      title: "저당 도시락 정기구독",
      product: "저당 도시락 주 5회",
      goalId: "sales",
      seats: 16,
      discountCode: "HANKKI20",
      budgets: {conversion: 720_000, retention: 320_000},
      rules: OPEN_RULES,
      eligibility: {
        minTemp: 36.5,
        minFollowers: 5_000,
        category: "라이프스타일",
        platform: "Instagram",
      },
      status: "active",
      createdAt: now - 11 * DAY,
      deadlineDays: 30,
      spent: {term_conversion: 168_000},
    }),
    makeCampaign({
      id: "cmp_pilates",
      brand: "코어스팟",
      title: "홈 필라테스 앱 설치",
      product: "코어스팟 앱",
      goalId: "install",
      seats: 10,
      discountCode: "CORE7",
      budgets: {post: 450_000, install: 600_000},
      rules: OPEN_RULES,
      eligibility: {minTemp: 38, minFollowers: 20_000, category: "라이프스타일", platform: "TikTok"},
      status: "active",
      createdAt: now - 2 * DAY,
      deadlineDays: 30,
      spent: {},
    }),

    /* ── 아직 Ana 조건에 안 맞는 것들. 숨기지 않고 무엇이 모자란지 보여준다 ── */
    makeCampaign({
      id: "cmp_street2",
      brand: "SEOUL LOOP",
      title: "FW 프리오더 룩북",
      product: "FW26 코트",
      goalId: "launch",
      seats: 12,
      discountCode: "",
      budgets: {post: 900_000, engagement: 750_000},
      rules: LOOK_RULES,
      eligibility: {minTemp: 40, minFollowers: 15_000, category: "패션", platform: "Instagram"},
      status: "active",
      createdAt: now - 13 * DAY,
      deadlineDays: 30,
      spent: {term_post: 300_000, term_engagement: 175_000},
    }),
    makeCampaign({
      id: "cmp_game",
      brand: "픽셀레인",
      title: "방치형 RPG 사전예약",
      product: "픽셀레인 모바일",
      goalId: "install",
      seats: 25,
      discountCode: "PIXEL2X",
      budgets: {post: 600_000, install: 900_000},
      rules: OPEN_RULES,
      eligibility: {minTemp: 38, minFollowers: 30_000, category: "게임", platform: "YouTube"},
      status: "active",
      createdAt: now - 6 * DAY,
      deadlineDays: 30,
      spent: {term_install: 267_000},
    }),
    makeCampaign({
      id: "cmp_money",
      brand: "머니플랜",
      title: "적금 비교 서비스 유입",
      product: "머니플랜 웹",
      goalId: "sales",
      seats: 20,
      discountCode: "MPLAN",
      budgets: {conversion: 1_200_000, visitors: 200_000},
      rules: OPEN_RULES,
      eligibility: {minTemp: 45, minFollowers: 10_000, category: "금융", platform: "YouTube"},
      status: "active",
      createdAt: now - 18 * DAY,
      deadlineDays: 30,
      spent: {term_conversion: 396_000, term_visitors: 40_000},
    }),
    makeCampaign({
      id: "cmp_pet",
      brand: "포포펫",
      title: "반려견 화식 사료 리뷰",
      product: "화식 사료 1kg",
      goalId: "launch",
      seats: 14,
      discountCode: "POPO15",
      budgets: {post: 450_000, conversion: 480_000},
      rules: OPEN_RULES,
      eligibility: {
        minTemp: 36.5,
        minFollowers: 3_000,
        category: "반려동물",
        platform: "Instagram",
      },
      status: "active",
      createdAt: now - 20 * DAY,
      deadlineDays: 30,
      spent: {term_post: 150_000, term_conversion: 108_000},
    }),
  ];

  /**
   * 모집 중인 광고에 이미 들어간 사람들.
   * 자리 진행바가 늘 "0명 참여"면 아무도 안 오는 곳처럼 보인다.
   * 참여만 시키고 초안·지급은 만들지 않는다 — 그건 저 사람들 사정이다.
   */
  const openJoins: Participation[] = [
    ["cmp_giwa", 4],
    ["cmp_dex", 9],
    ["cmp_cafe", 3],
    ["cmp_ledger", 2],
    ["cmp_derma", 7],
    ["cmp_hair", 6],
    ["cmp_meal", 5],
    ["cmp_pilates", 1],
    ["cmp_street2", 8],
    ["cmp_game", 11],
    ["cmp_money", 13],
    ["cmp_pet", 4],
  ].flatMap(([id, n]) =>
    /* 한 광고에 같은 사람이 두 번 들어가지 않도록 앞에서부터 잘라 쓴다 */
    CROWD_INFLUENCERS.slice(0, n as number).map((inf, i) => ({
      campaignId: id as string,
      influencerId: inf.id,
      joinedAt: now - (i + 1) * 6 * 3_600_000,
    })),
  );

  const joinedIds = ["inf_mei", "inf_priya", "inf_linh", HERO_INFLUENCER_ID];
  const participations: Participation[] = [
    ...joinedIds.map((id, i) => ({
      campaignId: campaign.id,
      influencerId: id,
      joinedAt: now - (3 * DAY - i * 5 * 3_600_000),
    })),
    {campaignId: snack.id, influencerId: HERO_INFLUENCER_ID, joinedAt: now - 5 * DAY},
    {campaignId: snack.id, influencerId: "inf_dewi", joinedAt: now - 6 * DAY},
    {campaignId: bake.id, influencerId: HERO_INFLUENCER_ID, joinedAt: now - 7 * DAY},
    {campaignId: bake.id, influencerId: "inf_linh", joinedAt: now - 9 * DAY},
    ...["inf_mei", "inf_priya", HERO_INFLUENCER_ID].map((id, i) => ({
      campaignId: hanareum.id,
      influencerId: id,
      joinedAt: now - (60 * DAY - i * DAY),
    })),
    ...["inf_mei", "inf_priya", HERO_INFLUENCER_ID].map((id, i) => ({
      campaignId: loop.id,
      influencerId: id,
      joinedAt: now - (94 * DAY - i * DAY),
    })),
    ...openJoins,
  ];

  const checks = (body: string) => checkBrief(body, campaign);

  const submissions: Submission[] = [
    {
      id: "sub_mei",
      campaignId: campaign.id,
      influencerId: "inf_mei",
      body: MEI_POST,
      status: "posted",
      checks: checks(MEI_POST),
      postUrl: "https://instagram.com/p/C8mei-deepocean",
    },
    {
      id: "sub_priya",
      campaignId: campaign.id,
      influencerId: "inf_priya",
      body: PRIYA_POST,
      status: "posted",
      checks: checks(PRIYA_POST),
      postUrl: "https://instagram.com/p/C8priya-deepocean",
    },
    {
      id: "sub_linh",
      campaignId: campaign.id,
      influencerId: "inf_linh",
      body: LINH_DRAFT,
      status: "draft_rejected",
      checks: checks(LINH_DRAFT),
      rejectReason: "필수 광고 표기 누락 — 본문에 #광고 또는 #ad 를 넣어서 다시 보내주세요.",
    },
    {
      id: "sub_ana",
      campaignId: campaign.id,
      influencerId: HERO_INFLUENCER_ID,
      body: ANA_DRAFT,
      status: "draft_pending",
      checks: checks(ANA_DRAFT),
    },

    /* 들녘 — Ana 차례. 광고 표기가 빠져서 되돌아왔다 */
    {
      id: "sub_ana_snack",
      campaignId: snack.id,
      influencerId: HERO_INFLUENCER_ID,
      body: ANA_SNACK_DRAFT,
      status: "draft_rejected",
      checks: checkBrief(ANA_SNACK_DRAFT, snack),
      rejectReason: "필수 광고 표기 누락 — 본문에 #광고 또는 #ad 를 넣어서 다시 보내주세요.",
    },
    {
      id: "sub_dewi_snack",
      campaignId: snack.id,
      influencerId: "inf_dewi",
      body: ANA_SNACK_DRAFT,
      status: "posted",
      checks: checkBrief(ANA_SNACK_DRAFT, snack),
      postUrl: "https://instagram.com/p/C8dewi-deulnyeok",
      postedAt: now - 4 * DAY,
    },

    /* BitBake — Ana 차례. 검수는 통과했고 올리기만 하면 된다 */
    {
      id: "sub_ana_bake",
      campaignId: bake.id,
      influencerId: HERO_INFLUENCER_ID,
      body: ANA_BAKE_DRAFT,
      status: "draft_approved",
      checks: checkBrief(ANA_BAKE_DRAFT, bake),
    },
    {
      id: "sub_linh_bake",
      campaignId: bake.id,
      influencerId: "inf_linh",
      body: ANA_BAKE_DRAFT,
      status: "posted",
      checks: checkBrief(ANA_BAKE_DRAFT, bake),
      postUrl: "https://tiktok.com/@linh.skinlog/video/7412bitbake",
      postedAt: now - 8 * DAY,
    },

    /* 끝난 두 건 */
    ...["inf_mei", "inf_priya", HERO_INFLUENCER_ID].map(
      (id): Submission => ({
        id: `sub_${id}_hanareum`,
        campaignId: hanareum.id,
        influencerId: id,
        body: ANA_HANAREUM_POST,
        status: "posted",
        checks: checkBrief(ANA_HANAREUM_POST, hanareum),
        postUrl: `https://instagram.com/p/C7${id.slice(4)}-hanareum`,
        postedAt: now - 58 * DAY,
      }),
    ),
    ...["inf_mei", "inf_priya", HERO_INFLUENCER_ID].map(
      (id): Submission => ({
        id: `sub_${id}_loop`,
        campaignId: loop.id,
        influencerId: id,
        body: ANA_LOOP_POST,
        status: "posted",
        checks: checkBrief(ANA_LOOP_POST, loop),
        postUrl: `https://instagram.com/p/C6${id.slice(4)}-seoulloop`,
        postedAt: now - 92 * DAY,
      }),
    ),
  ];

  const pay = (
    n: number,
    campaignId: string,
    influencerId: string,
    kind: TermKind,
    units: number,
    at: number,
  ): Payout => ({
    id: `pay_${n}`,
    campaignId,
    influencerId,
    termId: `term_${kind}`,
    termLabel: preset(kind).label,
    units,
    amount: units * preset(kind).unitPrice,
    at,
  });

  const payouts: Payout[] = [
    /* 물결 — 진행 중 */
    pay(1, campaign.id, "inf_mei", "post", 1, now - 2 * DAY),
    pay(2, campaign.id, "inf_priya", "post", 1, now - 2 * DAY + 4 * 3_600_000),
    pay(3, campaign.id, "inf_mei", "conversion", 18, now - DAY),
    pay(4, campaign.id, "inf_priya", "conversion", 11, now - DAY + 2 * 3_600_000),

    /* 들녘 · BitBake — Ana는 아직 못 받았다 */
    pay(5, snack.id, "inf_dewi", "post", 1, now - 4 * DAY),
    pay(6, bake.id, "inf_linh", "post", 1, now - 8 * DAY),
    pay(7, bake.id, "inf_linh", "install", 120, now - 3 * DAY),

    /* 한아름 — 끝났다. Ana 몫 ₩408,000 */
    pay(8, hanareum.id, "inf_mei", "conversion", 29, now - 40 * DAY),
    pay(9, hanareum.id, "inf_priya", "conversion", 21, now - 39 * DAY),
    pay(10, hanareum.id, HERO_INFLUENCER_ID, "conversion", 34, now - 38 * DAY),

    /* SEOUL LOOP — 끝났다. Ana 몫 ₩270,000 */
    pay(11, loop.id, "inf_mei", "post", 1, now - 90 * DAY),
    pay(12, loop.id, "inf_priya", "post", 1, now - 90 * DAY),
    pay(13, loop.id, HERO_INFLUENCER_ID, "post", 1, now - 90 * DAY),
    pay(14, loop.id, "inf_mei", "engagement", 55, now - 84 * DAY),
    pay(15, loop.id, "inf_priya", "engagement", 61, now - 84 * DAY),
    pay(16, loop.id, HERO_INFLUENCER_ID, "engagement", 48, now - 84 * DAY),
  ];

  const withdrawals: Withdrawal[] = [
    {
      id: "wd_1",
      influencerId: HERO_INFLUENCER_ID,
      amount: 400_000,
      account: SEED_INFLUENCERS[0].payout!,
      at: now - 22 * DAY,
      status: "sent",
    },
  ];

  /* 잔액 = 받은 대금 − 이미 빼 간 돈 */
  const balances: Record<string, number> = {};
  for (const p of payouts) balances[p.influencerId] = (balances[p.influencerId] ?? 0) + p.amount;
  for (const w of withdrawals) balances[w.influencerId] = (balances[w.influencerId] ?? 0) - w.amount;

  return {
    ...initialState(),
    brand: {
      email: "hello@mulgyeol.kr",
      brandName: "물결 MULGYEOL",
      authMethod: "email",
      category: "뷰티",
      country: "대한민국",
      website: "mulgyeol.kr",
      storeConnected: true,
      storeDomain: "mulgyeol.myshopify.com",
      payoutReady: true,
      onboarded: true,
    },
    campaigns: [campaign, bake, snack, hanareum, loop, ...open],
    participations,
    submissions,
    payouts,
    withdrawals,
    balances,
    // 47건 들어왔고 29건 정산됨 → 미정산 18건이 광고주 화면에 뜬다
    conversions: {
      [`${campaign.id}:inf_mei`]: 26, // 18건 정산 · 8건 대기
      [`${campaign.id}:inf_priya`]: 21, // 11건 정산 · 10건 대기
      [`${hanareum.id}:inf_mei`]: 29,
      [`${hanareum.id}:inf_priya`]: 21,
      [`${hanareum.id}:${HERO_INFLUENCER_ID}`]: 34,
    },
  };
}
