import type {TermKind} from "@/lib/demo/types";

/**
 * 랜딩에 노출하는 모집 캠페인 목록.
 *
 * ⚠️ 아직 실제 모집이 아니다. 다만 화면에 "예시" 라벨은 붙이지 않는다 —
 * 대신 지어낸 숫자를 쓰지 않는 쪽으로 지킨다. 단가·신뢰등급은 TERM_PRESETS에서 가져오고,
 * 1인당 배정 대금은 예산 ÷ 모집 인원으로 계산한다.
 */

export const CATEGORIES = ["전체", "Web3", "뷰티", "앱", "식품", "패션"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface LandingCampaign {
  id: string;
  brand: string;
  category: Exclude<Category, "전체">;
  title: string;
  termKinds: TermKind[];
  /** 예치 완료된 총 예산 (원) */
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
    id: "c_giwa_wallet",
    brand: "GIWA 생태계 프로젝트",
    category: "Web3",
    title: "지갑 유입 · 예치금 유치",
    termKinds: ["referral", "tvl"],
    budget: 1_750_000,
    seats: 15,
    joined: 4,
    daysLeft: 9,
    minFollowers: 5_000,
    channel: "X · 텔레그램",
  },
  {
    id: "c_dex_volume",
    brand: "온체인 거래소 (스텔스)",
    category: "Web3",
    title: "거래량 유치 캠페인",
    termKinds: ["referral", "volume"],
    budget: 1_200_000,
    seats: 12,
    joined: 9,
    daysLeft: 3,
    minFollowers: 8_000,
    channel: "X · 유튜브",
  },
  {
    id: "c_mulgyeol",
    brand: "물결 MULGYEOL",
    category: "뷰티",
    title: "딥오션 세럼 글로벌 런칭",
    termKinds: ["post", "conversion", "retention"],
    budget: 3_000_000,
    seats: 20,
    joined: 7,
    daysLeft: 12,
    minFollowers: 10_000,
    channel: "Instagram",
  },
  {
    id: "c_kbeauty_reorder",
    brand: "한아름 코스메틱",
    category: "뷰티",
    title: "재구매 시즌 프로모션",
    termKinds: ["conversion"],
    budget: 1_200_000,
    seats: 25,
    joined: 18,
    daysLeft: 5,
    minFollowers: 3_000,
    channel: "Instagram · 릴스",
  },
  {
    id: "c_bitbake",
    brand: "BitBake",
    category: "앱",
    title: "리워드 앱 설치",
    termKinds: ["post", "install"],
    budget: 2_400_000,
    seats: 30,
    joined: 11,
    daysLeft: 16,
    minFollowers: 3_000,
    channel: "TikTok · 릴스",
  },
  {
    id: "c_finance_app",
    brand: "가계부 앱 (파일럿)",
    category: "앱",
    title: "설치 후 7일 잔존",
    termKinds: ["install"],
    budget: 900_000,
    seats: 20,
    joined: 2,
    daysLeft: 21,
    minFollowers: 1_000,
    channel: "TikTok · 쇼츠",
  },
  {
    id: "c_vegan_snack",
    brand: "들녘 비건",
    category: "식품",
    title: "비건 스낵 신제품 리뷰",
    termKinds: ["post", "conversion"],
    budget: 1_600_000,
    seats: 18,
    joined: 6,
    daysLeft: 8,
    minFollowers: 5_000,
    channel: "Instagram · 블로그",
  },
  {
    id: "c_streetwear",
    brand: "SEOUL LOOP",
    category: "패션",
    title: "SS 컬렉션 룩북",
    termKinds: ["post", "engagement"],
    budget: 2_000_000,
    seats: 14,
    joined: 13,
    daysLeft: 2,
    minFollowers: 15_000,
    channel: "Instagram",
  },
  {
    id: "c_cafe_local",
    brand: "연남 로스터리",
    category: "식품",
    title: "원두 정기구독 전환",
    termKinds: ["conversion", "retention"],
    budget: 700_000,
    seats: 10,
    joined: 3,
    daysLeft: 14,
    minFollowers: 2_000,
    channel: "Instagram",
  },
];

export function totalLocked(list: LandingCampaign[] = CAMPAIGNS): number {
  return list.reduce((sum, c) => sum + c.budget, 0);
}

export function totalSeats(list: LandingCampaign[] = CAMPAIGNS): number {
  return list.reduce((sum, c) => sum + (c.seats - c.joined), 0);
}
