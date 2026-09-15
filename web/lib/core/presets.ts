import {computeBriefHash} from "./brief";
import type {BriefRule, Campaign, Goal, GoalSegment, Term, TermKind, TermPreset} from "./types";

/*
 * 상품 설정 — 지급 항목 프리셋 · 목표 · 분야 · 원고 규칙 뼈대.
 *
 * 예전에는 `lib/core/seed.ts` 안에서 지어낸 표본 데이터(가짜 인플루언서 60명,
 * 진행 중인 것처럼 꾸민 캠페인 9건)와 한 파일에 살았다. 표본을 걷어내면서
 * (2026-08-05) 남는 건 여기뿐이다 — 이건 지어낸 데이터가 아니라 제품이
 * 실제로 쓰는 설정이고, 캠페인을 만들 때 초안의 재료가 된다.
 */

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
    /*
     * ⚠️ **매체를 못 박지 않는다.** `X 게시물` 이었는데, 커머스 목표는 기본 매체가
     * 네이버 블로그라 (`defaultPlatform`) 화면이 실제와 다른 증거 출처를 선언했다.
     * 매체 이름은 캠페인의 `eligibility.platform` 을 보고 화면이 붙인다
     * (`lib/i18n/format.ts` `termSource`).
     */
    source: "게시물 원문",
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

/** 뼈대에 사전의 문구를 붙여 실제 규칙으로 만든다 */
function rulesFor(segment: GoalSegment, text: Record<string, string>): BriefRule[] {
  const shape = segment === "web3" ? WEB3_RULE_SHAPE : BASE_RULE_SHAPE;
  return shape.map((r) => ({...r, text: text[r.id] ?? ""}));
}

/**
 * 이 목표가 기본으로 요구하는 매체 (온체인 표기).
 *
 * ⚠️ **한곳에서만 정한다.** 초안을 만드는 쪽과 그 초안을 설명하는 화면이 각자
 * 계산하면 갈리고, 갈리면 화면이 실제와 다른 매체를 안내한다 — 그런데
 * `eligibility` 는 예치 뒤에 못 고친다 (`CampaignEscrow.sol`, setter 없음).
 */
export function defaultPlatform(segment: GoalSegment): string {
  return segment === "web3" ? "X" : "NaverBlog";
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
    /*
     * Web3 KOL은 X(트위터)가 주 무대다. 목표에 따라 기본 조건이 갈린다.
     *
     * ⚠️ 커머스 기본값이 `Instagram` 이었다. 인스타그램은 관측기가 없어서, 그
     * 조건으로 예치된 캠페인은 참여해도 체인이 `PlatformMismatch` 로 되돌린다 —
     * 그리고 `eligibility` 는 예치 뒤에 못 고친다 (`CampaignEscrow.sol`, setter
     * 없음). 붙어 있는 매체만 기본값으로 쓴다 (`lib/observe/index.ts`).
     */
    eligibility: {
      minTemp: 38,
      minFollowers: 10_000,
      category: goal.category,
      platform: defaultPlatform(goal.segment),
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
