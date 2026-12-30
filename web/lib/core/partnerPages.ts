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
import {RETIRED_TERMS, termClosesAt} from "../chain";
import {campaignEnd} from "./seasonStats";
import type {Campaign} from "./types";

/** 화면 언어별 문장 */
export interface LocalText {
  ko: string;
  en: string;
}

/**
 * 미션 모달에 붙이는 파트너 안내 — 체인 메타(제목 · 안내문)는 이미 참여자가 있어 못 고치므로, 준비물 · 하러 가는 곳은 여기서 덧붙인다.
 * 판정과는 상관없다(보여 주기만 한다).
 */
export interface PartnerMissionGuide {
  /** 무엇을 하면 되는지 한 줄 */
  lead?: LocalText;
  /** 미리 갖춰야 하는 것 — 받는 곳 링크와 함께 */
  prereq?: {text: LocalText; link: {href: string; label: LocalText}};
  /** 미션을 하러 가는 페이지 — 모달 아래 버튼 */
  action?: {href: string; label: LocalText};
}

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
   * `guides` 는 항목 번호별 안내다(`PartnerMissionGuide`)
   */
  campaigns: readonly {id: number; terms?: readonly number[]; guides?: Readonly<Record<number, PartnerMissionGuide>>}[];
  /**
   * 링크 카드(og · twitter)의 설명 — 비우면 사이트 공통 문장("광고주가 예치…")이 나간다.
   * 보상을 누가 냈는지가 파트너마다 달라 공통 문장을 바꾸지 않고 여기서 덮는다. 카드는 영어로만 나간다(`_app.tsx`)
   */
  shareDescription?: string;
}

/** GiwaBets #1000031 — 항목 0 GBETS 보유 · 1 첫 베팅 · 2 새 라운드 베팅 (tools/partner/configs.mts `giwabets`) */
const GIWABETS_BET: PartnerMissionGuide = {
  action: {href: "https://giwabets.fun", label: {ko: "GiwaBets 에서 베팅하기", en: "Bet on GiwaBets"}},
};
const GIWABETS_GUIDES: Readonly<Record<number, PartnerMissionGuide>> = {
  0: {
    lead: {ko: "giwabets.fun 에서 GBETS 를 무료로 민팅한 뒤 여기서 잔고를 확인하세요.", en: "Mint GBETS for free on giwabets.fun, then check your balance here."},
    prereq: {
      text: {ko: "민팅하려면 지갑에 GIWA Sepolia ETH 가 0.01 있어야 해요.", en: "You need 0.01 GIWA Sepolia ETH in your wallet to mint."},
      link: {href: "https://faucet.lambda256.io/giwa-sepolia", label: {ko: "여기서 무료로 받기", en: "Get it free here"}},
    },
    action: {href: "https://giwabets.fun/mint", label: {ko: "GiwaBets 에서 무료 민팅", en: "Free mint on GiwaBets"}},
  },
  1: GIWABETS_BET,
  2: GIWABETS_BET,
};

/** Mulle — 항목 0 예치 요청 · 1 출금 요청 · 2·3 퀴즈 · 4 소개 글 (tools/partner/configs.mts `mulle`) */
const MULLE_APP = "https://mulle.io/en/sandbox/products/mulle-giwa-sandbox";
const MULLE_GUIDES: Readonly<Record<number, PartnerMissionGuide>> = {
  0: {
    lead: {
      ko: "NARU 에 연결한 지갑을 Mulle 에도 연결하세요. 소셜 로그인은 다른 지갑이 만들어져 인정되지 않아요. GIWA Dojang 인증을 마치고 테스트 USDC 를 받아 Senior 에 예치하면 돼요. 미션이 열리기 전이나 다른 서비스를 거친 예치는 인정되지 않아요.",
      en: "Connect the same wallet you use on NARU. Social login creates a different wallet and won't count. Verify with GIWA Dojang, claim test USDC, then deposit into Senior. Deposits made before the mission opened or through another service don't count.",
    },
    prereq: {
      text: {ko: "인증 수수료 0.001 ETH 와 네트워크 수수료로 쓸 GIWA Sepolia ETH 가 필요해요.", en: "You need GIWA Sepolia ETH for gas and the 0.001 ETH verification fee."},
      link: {href: "https://faucet.lambda256.io/giwa-sepolia", label: {ko: "여기서 무료로 받기", en: "Get it free here"}},
    },
    action: {href: MULLE_APP, label: {ko: "Mulle 에서 예치하기", en: "Deposit on Mulle"}},
  },
  1: {
    lead: {
      ko: "예치는 한 시간마다 정산돼요. 정산이 끝나면 같은 지갑으로 Mulle 에서 지분을 받은 뒤 Redeem 에서 출금을 요청하세요.",
      en: "Deposits settle every hour. Once yours settles, claim your shares on Mulle with the same wallet, then request a redeem in the Redeem tab.",
    },
    action: {href: MULLE_APP, label: {ko: "Mulle 에서 출금 요청하기", en: "Redeem on Mulle"}},
  },
};

/**
 * Cashback Bake × NARU 캠페인 번호. 예치 전에는 비워 둔다 — 예치한 뒤 이 한 줄만 채우면 페이지 · 카드 · 예치 도구가 같이 바뀐다.
 * 비어 있는 동안은 파트너 페이지도 메인 로고도 없다(slug 는 예약해 둔다)
 */
export const CASHBACKBAKE_CAMPAIGN: number | undefined = undefined;

/** Cashback Bake — 항목 0 AI 에 연결 · 1 인증샷 · 2 소개 글 · 3 가게 고르기 글 · 4 · 5 퀴즈 · 6 연결 화면 · 7 질문 글 · 8 절약 팁 글 · 9 · 10 퀴즈 · 11 매일 체크인 (tools/partner/configs.mts `cashbackbake`) */
const CASHBACKBAKE_SITE = "https://cashback.bake-now.com/en";
const CASHBACKBAKE_QUIZ_GUIDE: PartnerMissionGuide = {
  lead: {ko: "답은 모두 캐시백베이크 사이트에 있어요.", en: "Every answer is on the Cashback Bake site."},
  action: {href: CASHBACKBAKE_SITE, label: {ko: "사이트 열기", en: "Open the site"}},
};
export const CASHBACKBAKE_GUIDES: Readonly<Record<number, PartnerMissionGuide>> = {
  4: CASHBACKBAKE_QUIZ_GUIDE,
  5: CASHBACKBAKE_QUIZ_GUIDE,
  9: CASHBACKBAKE_QUIZ_GUIDE,
  10: CASHBACKBAKE_QUIZ_GUIDE,
  0: {
    lead: {
      ko: "지갑 확장 프로그램이 있는 PC 브라우저에서 NARU 에 연결한 지갑으로 로그인해 주세요. WalletConnect 만 쓰는 휴대폰에서는 아직 할 수 없어요.",
      en: "Use a desktop browser with a wallet extension, and sign in with the wallet you connected to NARU. Phones that only have WalletConnect aren't supported yet.",
    },
    action: {href: CASHBACKBAKE_SITE, label: {ko: "연결 방법 보기", en: "How to connect"}},
  },
};

export const CASHBACKBAKE_PAGE: PartnerPageSpec = {
  slug: "cashbackbake",
  name: "Cashback Bake",
  about: {ko: "AI 안에서 캐시백 링크를 찾아 주는 서비스. NARU 와 같은 팀이 만들어요", en: "Cashback links inside the AI you already use. Built by the team behind NARU"},
  xHandle: "bitbake_cash",
  logo: "/partners/cashbackbake.png",
  site: CASHBACKBAKE_SITE,
  /* 2027-01-06 10:00 ~ 01-19 23:59:59 KST (tools/partner/configs.mts) */
  campaigns: CASHBACKBAKE_CAMPAIGN === undefined ? [] : [{id: CASHBACKBAKE_CAMPAIGN, guides: CASHBACKBAKE_GUIDES}],
  shareDescription: "Cashback Bake × NARU joint missions, from the same team. NARU funds the NPT rewards up front, and every payout is recorded on-chain.",
};

export const PARTNER_PAGES: readonly PartnerPageSpec[] = [
  ...(CASHBACKBAKE_CAMPAIGN === undefined ? [] : [CASHBACKBAKE_PAGE]),
  {
    slug: "mulle",
    name: "Mulle",
    about: {ko: "실물자산 수익을 선순위와 후순위로 나누는 온체인 볼트", en: "Real-world asset income, split onchain into Senior and Junior"},
    xHandle: "MulleProtocol",
    logo: "/partners/mulle.png",
    site: "https://mulle.io",
    /* 2027-01-04 18:00 ~ 01-17 23:59:59 KST (tools/partner/configs.mts) */
    campaigns: [{id: 1_000_032, guides: MULLE_GUIDES}],
    shareDescription: "Mulle × NARU joint missions on GIWA testnet. NARU funds the NPT rewards up front, and every payout is recorded on-chain.",
  },
  {
    slug: "giwabets",
    name: "GiwaBets",
    about: {ko: "GIWA 블록에서 나오는 다음 숫자를 맞히는 무료 게임", en: "Guess the next number from GIWA blocks, for free"},
    xHandle: "Giwabets",
    logo: "/partners/giwabets.png",
    site: "https://giwabets.fun",
    /* 2027-01-04 18:00 ~ 01-17 23:59:59 KST (tools/partner/configs.mts) — 2026-12-28 예치 */
    campaigns: [{id: 1_000_031, guides: GIWABETS_GUIDES}],
    /* 보상 NPT 는 NARU 지갑이 예치했다 — GiwaBets 가 낸 돈은 없다 */
    shareDescription: "GiwaBets × NARU joint missions on GIWA. NARU funds the NPT rewards up front, and every mission is checked on-chain.",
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
 * 이 페이지에서 보는 캠페인의 마감(ms). 보통은 캠페인 마감 그대로다.
 * 이 페이지 항목이 전부 먼저 닫히면(`TERM_CLOSES_AT`) 그 시각이다 — 캠페인만 늘린 마감을 파트너 미션의 마감으로 보이지 않게
 */
export function partnerPageEnd(spec: PartnerPageSpec, c: Pick<Campaign, "onchainId" | "terms" | "createdAt" | "deadlineDays" | "deadlineAt">): number {
  const end = campaignEnd(c);
  const id = c.onchainId;
  if (id === undefined) return end;
  const closes = c.terms.flatMap((t, i) => (t.mission && pageShowsTerm(spec, id, i) && !RETIRED_TERMS[id]?.includes(i) ? [termClosesAt(id, i)] : []));
  if (closes.length === 0 || !closes.every((v): v is number => v !== null)) return end;
  return Math.min(end, Math.max(...closes) * 1000);
}

/** 이 캠페인 항목에 붙은 파트너 안내. 없으면 undefined */
export function missionGuide(campaignId: number, termId: number): PartnerMissionGuide | undefined {
  for (const p of PARTNER_PAGES) {
    const c = p.campaigns.find((x) => x.id === campaignId && (!x.terms || x.terms.includes(termId)));
    if (c?.guides?.[termId]) return c.guides[termId];
  }
  return undefined;
}

export const localText = (t: LocalText, locale: string) => (locale === "ko" ? t.ko : t.en);

/**
 * 체인에 한 언어로만 적힌 글의 다른 언어판. 메타는 고칠 수 없어서(이미 참여자가 있다) 화면에서 바꾼다.
 * 키는 체인 원문 그대로다 — 원문이 바뀌면 그냥 원문이 나온다.
 */
const both = (en: string, ko: string) => ({[en]: {ko, en}});
const CHAIN_TEXT: Record<string, {ko: string; en: string}> = {
  /* Cashback Bake (tools/partner/configs.mts) — 원문이 바뀌면 여기도 같이. `test/cashbackbake.mts` 가 대조한다 */
  ...both("Connect your AI", "캐시백베이크를 내 AI 에 연결하기"),
  ...both(
    "Add mcp.bake-now.com to Claude or ChatGPT, sign in with the same wallet you use on NARU, then use it once. Google, email or phone sign-in doesn't count. No purchase needed.",
    "Claude 나 ChatGPT 에 mcp.bake-now.com 을 추가하고, NARU 에서 쓰는 지갑으로 로그인한 뒤 한 번 써 보세요. 구글, 이메일, 휴대폰 번호 로그인은 인정되지 않아요. 물건을 살 필요는 없어요.",
  ),
  ...both("Post your screenshot on X", "캐시백베이크 사용 인증샷 올리기"),
  ...both(
    "Attach a screenshot of your Claude or ChatGPT chat using Cashback Bake, and tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. Hide personal details. No purchase needed.",
    "Claude 나 ChatGPT 에서 캐시백베이크를 쓴 대화 화면을 캡처해 붙이고, @bitbake_cash 와 @narupay_com 을 태그하세요. 맨 위의 Ad 문장은 지우지 마세요. 개인정보는 가리고 올리세요. 물건을 살 필요는 없어요.",
  ),
  ...both("Introduce Cashback Bake on X", "캐시백베이크 소개 글 올리기"),
  ...both(
    "Say what Cashback Bake does in your own words. Add the cashback.bake-now.com link or a screenshot. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top.",
    "캐시백베이크가 하는 일을 내 말로 쓰고, cashback.bake-now.com 링크나 화면 캡처를 넣으세요. @bitbake_cash 와 @narupay_com 을 태그하고, 맨 위의 Ad 문장은 지우지 마세요.",
  ),
  ...both("Name your cashback store", "캐시백 받고 싶은 가게 말하기"),
  ...both(
    "Post one store where you'd want cashback. Swap the store in the draft for yours. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. No purchase needed.",
    "캐시백을 받고 싶은 가게를 하나 골라 글로 올리세요. 초안에 적힌 가게를 내가 고른 곳으로 바꾸면 돼요. @bitbake_cash 와 @narupay_com 을 태그하고, 맨 위의 Ad 문장은 지우지 마세요. 물건을 살 필요는 없어요.",
  ),
  ...both("Cashback Bake quiz 1", "캐시백베이크 퀴즈 1"),
  ...both("Cashback Bake quiz 2", "캐시백베이크 퀴즈 2"),
  ...both("Cashback Bake quiz 3", "캐시백베이크 퀴즈 3"),
  ...both("Cashback Bake quiz 4", "캐시백베이크 퀴즈 4"),
  ...both("Show your setup", "연결된 화면 캡처해 올리기"),
  ...both(
    "Attach a screenshot showing Cashback Bake connected in your Claude or ChatGPT settings. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. Hide personal details.",
    "Claude 나 ChatGPT 설정에 캐시백베이크가 연결된 화면을 캡처해 X 글에 붙이세요. @bitbake_cash 와 @narupay_com 을 태그하고, 맨 위의 Ad 문장은 지우지 마세요. 개인정보는 가리고 올리세요.",
  ),
  ...both("Share a question for your AI", "AI 에게 물어볼 질문 올리기"),
  ...both(
    "Post one question you'd ask your AI before buying something. Swap the one in the draft for yours. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. No purchase needed.",
    "물건을 사기 전에 AI 에게 물어볼 질문을 하나 올리세요. 초안에 적힌 질문을 내 질문으로 바꾸면 돼요. @bitbake_cash 와 @narupay_com 을 태그하고, 맨 위의 Ad 문장은 지우지 마세요. 물건을 살 필요는 없어요.",
  ),
  ...both("Share a shopping tip", "쇼핑 절약 팁 올리기"),
  ...both(
    "Post one way you save when you shop online. Swap the tip in the draft for yours. Tag @bitbake_cash and @narupay_com. Keep the Ad line at the top. No purchase needed.",
    "온라인에서 살 때 아끼는 방법을 하나 올리세요. 초안에 적힌 방법을 내 방법으로 바꾸면 돼요. @bitbake_cash 와 @narupay_com 을 태그하고, 맨 위의 Ad 문장은 지우지 마세요. 물건을 살 필요는 없어요.",
  ),
  "NARU 시즌 1": {ko: "NARU 시즌 1", en: "NARU Season 1"},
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
