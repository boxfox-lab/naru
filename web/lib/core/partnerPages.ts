/**
 * 파트너 페이지 — `narupay.com/vorda` 처럼 파트너마다 따로 여는 대시보드 (2026-12-03 사용자 결정).
 *
 * 파트너 캠페인은 NARU 지갑이 예치해서 체인에서는 전부 NARU 캠페인이다(광고주 = NARU). 그래서 체인의 프로젝트
 * 레코드(EAS)로는 파트너 페이지가 안 생기고 `/naru` 한 곳에 모였다. 이미 참여자가 있는 캠페인 · 항목은 체인에서
 * 옮길 수 없으니 **체인은 그대로 두고 보여 주는 자리만** 여기서 나눈다:
 *
 * - 여기 적은 캠페인(또는 그 안의 항목)은 그 파트너 페이지에 서고, `/naru` 의 미션 목록에서는 빠진다
 * - `/naru` 의 순위표는 그대로 NARU 가 낸 NPT 전부로 센다 — 이미 쌓인 순위 · 참여 번호를 흔들지 않는다
 * - 파트너 페이지의 순위표는 그 페이지 항목의 적립만 센다
 *
 * 여기 slug 는 예약어라(`RESERVED_SLUGS`) API 로는 같은 slug 레코드가 안 생긴다. 파트너에게 페이지를 넘길 때는 레코드를
 * 운영 도구로 발급하고 여기 항목을 지운다(그 전까지는 이 정의가 이긴다).
 * 이 파일은 브라우저와 서버가 같이 쓴다.
 */
export interface PartnerPageSpec {
  slug: string;
  name: string;
  about: {ko: string; en: string};
  xHandle: string;
  /** `public/partners/` 의 로고 */
  logo: string;
  site?: string;
  telegram?: string;
  /**
   * 이 페이지에 세울 체인 캠페인. `terms` 가 있으면 그 항목만(없으면 캠페인 전체).
   * ⚠️ 서로 기대는 항목(출석 ↔ 연속 출석, 글 ↔ 초대 · 게시 유지 — `params.source`)을 두 페이지로 가르지 말 것.
   * 가려진 항목은 미션이 비어(`maskTerms`) 연속 출석 모달 · 초대 묶음이 깨진다
   */
  campaigns: readonly {id: number; terms?: readonly number[]}[];
}

export const PARTNER_PAGES: readonly PartnerPageSpec[] = [
  {
    slug: "giwabets",
    name: "GiwaBets",
    about: {ko: "GIWA 블록에서 나오는 다음 숫자를 맞히는 무료 게임", en: "Guess the next number from GIWA blocks, for free"},
    xHandle: "Giwabets",
    logo: "/partners/giwabets.png",
    site: "https://giwabets.fun",
    /* 2027-01-04 18:00 ~ 01-17 23:59:59 KST (tools/partner/configs.mts) — 예치 전이다. 예치하면 {id: <번호>} 를 넣는다(그 전엔 미션 없는 빈 페이지) */
    campaigns: [],
  },
  {
    slug: "flizy",
    name: "Flizy",
    about: {ko: "채팅에서 바로 송금하는 GIWA 소셜 결제", en: "Social payments on GIWA, right inside your chat"},
    xHandle: "Flizyapp",
    logo: "/partners/flizy.png",
    site: "https://flizy.app",
    /* 12-28 18:00 ~ 2027-01-11 23:59:59 KST (tools/partner/configs.mts) — 항목 4(가입 · 첫 결제)는 Flizy 리포트로 사람이 승인한다 */
    campaigns: [{id: 1_000_030}],
  },
  {
    slug: "numen",
    name: "Numen Cash",
    about: {ko: "GIWA 코인 런치패드 — 코인에 마인드(AI)를 붙여 발행", en: "Coin launchpad on GIWA, where coins can have a mind"},
    xHandle: "numencash",
    logo: "/partners/numen.png",
    site: "https://testnet.numen.cash",
    /* 12-14 18:00 ~ 12-27 23:59:59 KST (tools/numen/campaign.mts) */
    campaigns: [{id: 1_000_029}],
  },
  {
    slug: "vorda",
    name: "Vorda",
    about: {ko: "GIWA 본딩커브 런치패드", en: "Bonding-curve launchpad on GIWA"},
    xHandle: "VordaLaunch",
    logo: "/partners/vorda.png",
    site: "https://vorda.io",
    campaigns: [{id: 1_000_028}],
  },
  {
    slug: "hodlerstation",
    name: "HodlerStation",
    about: {ko: "크립토 커뮤니티 HodlerStation × NARU 공동 미션", en: "Joint missions with the HodlerStation crypto community"},
    xHandle: "HodlerStation",
    logo: "/partners/hodlerstation.png",
    campaigns: [{id: 1_000_026}],
  },
  {
    slug: "mergit",
    name: "Mergit",
    about: {ko: "GIWA 의 GitHub 이슈 바운티", en: "GitHub issue bounties on GIWA"},
    xHandle: "MergitonGIWA",
    logo: "/partners/mergit.png",
    /* 「NARU 데일리」(#1000025) 안의 항목이다. 3 은 내렸고(RETIRED_TERMS) 4 가 지금 것 */
    campaigns: [{id: 1_000_025, terms: [3, 4]}],
  },
];

export const partnerPage = (slug: string) => PARTNER_PAGES.find((p) => p.slug === slug);

/** 이 캠페인 항목을 세우는 파트너 페이지. 없으면 `/naru` 것이다 */
export function partnerPageOf(campaignId: number, termId: number): PartnerPageSpec | undefined {
  return PARTNER_PAGES.find((p) => p.campaigns.some((c) => c.id === campaignId && (!c.terms || c.terms.includes(termId))));
}

/** 이 페이지가 이 캠페인 항목을 세우나 */
export function pageShowsTerm(spec: PartnerPageSpec, campaignId: number, termId: number): boolean {
  return spec.campaigns.some((c) => c.id === campaignId && (!c.terms || c.terms.includes(termId)));
}

/**
 * 체인에 한 언어로만 적힌 글의 다른 언어판. 메타는 고칠 수 없어서(이미 참여자가 있다) 화면에서 바꾼다.
 * 키는 체인 원문 그대로다 — 원문이 바뀌면 그냥 원문이 나온다.
 */
const CHAIN_TEXT: Record<string, {ko: string; en: string}> = {
  "Mergit 바운티": {ko: "Mergit 바운티", en: "Mergit bounty"},
  "NaruPay × HodlerStation 공동 미션": {ko: "NaruPay × HodlerStation 공동 미션", en: "NaruPay × HodlerStation joint missions"},
  "성과만큼 에스크로에서 나가는 광고": {ko: "성과만큼 에스크로에서 나가는 광고", en: "Ads paid out of escrow, only for results"},
  "Solve a GitHub issue bounty on Mergit, get paid, then paste the payout tx hash. Mergit 에서 GitHub 이슈 바운티를 해결해 지급받은 뒤 그 지급 tx 해시를 넣으세요.": {
    ko: "Mergit 에서 GitHub 이슈 바운티를 해결해 지급받은 뒤 그 지급 tx 해시를 넣으세요.",
    en: "Solve a GitHub issue bounty on Mergit, get paid, then paste the payout tx hash.",
  },
};

export function chainText(text: string, locale: string): string {
  const hit = CHAIN_TEXT[text.trim()];
  return hit ? (locale === "ko" ? hit.ko : hit.en) : text;
}

/** 프로젝트 한 줄 소개 — 파트너 페이지는 언어별, 체인 레코드는 `chainText` 로 */
export function projectAbout(slug: string, about: string, locale: string): string {
  const spec = partnerPage(slug);
  if (spec) return locale === "ko" ? spec.about.ko : spec.about.en;
  return chainText(about, locale);
}
