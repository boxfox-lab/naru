import type {TermKind} from "@/lib/core/types";

/**
 * 랜딩에 노출하는 모집 광고 목록.
 *
 * ⚠️ 이 목록은 **`lib/core/seed.ts`의 모집 중 캠페인(`open`)을 그대로 옮긴 것**이다.
 * 랜딩에서 "물결 7명 참여"를 보고 들어갔는데 앱에서 "4명"이면 같은 서비스로 안 보인다.
 * seed.ts를 고치면 여기도 같이 고쳐야 한다.
 *
 * (원래는 seed.ts에서 파생시키는 게 맞다. 다만 `seededState()`가 `Date.now()`로
 *  캠페인을 조립해서 서버·클라이언트 렌더 값이 갈린다. 정적 목록으로 두는 이유다.)
 *
 * ⚠️ 아직 실제 모집이 아니다. 그래서 화면 문구는 "예치돼 있다"가 아니라
 * "모집 중인 광고 예산"으로 쓴다 — 컨트랙트 배포 전에는 실제로 잠긴 돈이 없다.
 */

export const CATEGORIES = [
  "전체",
  "Web3",
  "뷰티",
  "스킨케어",
  "라이프스타일",
  "패션",
  "게임",
  "금융",
  "반려동물",
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface LandingCampaign {
  id: string;
  brand: string;
  category: Exclude<Category, "전체">;
  title: string;
  termKinds: TermKind[];
  /** 이 광고에 걸린 예산 (원) */
  budget: number;
  seats: number;
  joined: number;
  /** 마감까지 남은 일수 */
  daysLeft: number;
  minFollowers: number;
  channel: string;
}

export const CAMPAIGNS: LandingCampaign[] = [
  {
    id: "cmp_giwa",
    brand: "GIWA 생태계 프로젝트",
    category: "Web3",
    title: "지갑 유입 · 예치금 유치",
    termKinds: ["referral", "tvl"],
    budget: 1_750_000,
    seats: 15,
    joined: 4,
    daysLeft: 9,
    minFollowers: 5_000,
    channel: "X",
  },
  {
    id: "cmp_dex",
    brand: "온체인 거래소",
    category: "Web3",
    title: "거래량 유치 캠페인",
    termKinds: ["referral", "volume"],
    budget: 1_200_000,
    seats: 12,
    joined: 9,
    daysLeft: 3,
    minFollowers: 8_000,
    channel: "X",
  },
  {
    id: "cmp_derma",
    brand: "루민 더마",
    category: "스킨케어",
    title: "저자극 선크림 신제품 리뷰",
    termKinds: ["post", "conversion", "retention"],
    budget: 2_110_000,
    seats: 12,
    joined: 7,
    daysLeft: 26,
    minFollowers: 20_000,
    channel: "Instagram",
  },
  {
    id: "cmp_hair",
    brand: "결담",
    category: "뷰티",
    title: "두피 앰플 런칭",
    termKinds: ["post", "conversion"],
    budget: 1_200_000,
    seats: 8,
    joined: 6,
    daysLeft: 6,
    minFollowers: 10_000,
    channel: "Instagram",
  },
  {
    id: "cmp_meal",
    brand: "한끼밀",
    category: "라이프스타일",
    title: "저당 도시락 정기구독",
    termKinds: ["conversion", "retention"],
    budget: 1_040_000,
    seats: 16,
    joined: 5,
    daysLeft: 19,
    minFollowers: 5_000,
    channel: "Instagram",
  },
  {
    id: "cmp_pilates",
    brand: "코어스팟",
    category: "라이프스타일",
    title: "홈 필라테스 앱 설치",
    termKinds: ["post", "install"],
    budget: 1_050_000,
    seats: 10,
    joined: 1,
    daysLeft: 28,
    minFollowers: 20_000,
    channel: "TikTok",
  },
  {
    id: "cmp_cafe",
    brand: "연남 로스터리",
    category: "라이프스타일",
    title: "원두 정기구독 전환",
    termKinds: ["conversion", "retention"],
    budget: 700_000,
    seats: 10,
    joined: 3,
    daysLeft: 14,
    minFollowers: 2_000,
    channel: "Instagram",
  },
  {
    id: "cmp_ledger",
    brand: "가계부 앱",
    category: "라이프스타일",
    title: "설치 후 7일 잔존",
    termKinds: ["install"],
    budget: 900_000,
    seats: 20,
    joined: 2,
    daysLeft: 21,
    minFollowers: 1_000,
    channel: "TikTok",
  },
  {
    id: "cmp_street2",
    brand: "SEOUL LOOP",
    category: "패션",
    title: "FW 프리오더 룩북",
    termKinds: ["post", "engagement"],
    budget: 1_650_000,
    seats: 12,
    joined: 8,
    daysLeft: 17,
    minFollowers: 15_000,
    channel: "Instagram",
  },
  {
    id: "cmp_game",
    brand: "픽셀레인",
    category: "게임",
    title: "방치형 RPG 사전예약",
    termKinds: ["post", "install"],
    budget: 1_500_000,
    seats: 25,
    joined: 11,
    daysLeft: 24,
    minFollowers: 30_000,
    channel: "YouTube",
  },
  {
    id: "cmp_money",
    brand: "머니플랜",
    category: "금융",
    title: "적금 비교 서비스 유입",
    termKinds: ["conversion", "visitors"],
    budget: 1_400_000,
    seats: 20,
    joined: 13,
    daysLeft: 12,
    minFollowers: 10_000,
    channel: "YouTube",
  },
  {
    id: "cmp_pet",
    brand: "포포펫",
    category: "반려동물",
    title: "반려견 화식 사료 리뷰",
    termKinds: ["post", "conversion"],
    budget: 930_000,
    seats: 14,
    joined: 4,
    daysLeft: 10,
    minFollowers: 3_000,
    channel: "Instagram",
  },
];

/** 이 목록에 걸린 예산 합계. "잠겨 있는 돈"이 아니다 — 배포 전에는 잠긴 돈이 없다 */
export function totalLocked(list: LandingCampaign[] = CAMPAIGNS): number {
  return list.reduce((sum, c) => sum + c.budget, 0);
}

export function totalSeats(list: LandingCampaign[] = CAMPAIGNS): number {
  return list.reduce((sum, c) => sum + (c.seats - c.joined), 0);
}
