/**
 * Vorda × NARU 파트너 공동 미션 — 설정만 둔다 (예치는 `tools/newVordaMission.mts`, 검사는 `test/mission.mts`).
 *
 * Vorda(vorda.io)는 GIWA 의 본딩 커브 런치패드다. 런치패드 컨트랙트가 발행에 `TokenCreated`, 사고팔기에 `Trade` 를 남긴다
 * (익스플로러 verify 소스 · 실제 로그 topic0 로 대조함 2026-11-30). tx 를 보낸 주소(`from`)가 거래자 · 발행자 본인 EOA 다.
 *
 * 기간: 2026-12-07 0시 ~ 12-20 23:59:59 KST. 미션마다 `opensAt` · `closesAt` 을 걸어 시작 전에 예치해도 화면엔 안 보이고
 * (`missionRefs` · `visibleMissionCampaigns`) 서버가 지급을 막는다(`windowUnpayable`). 기간은 미션 해시에 묶여 체인에 고정된다 —
 * 단 컨트랙트가 직접 시각을 보지는 않는다(판정은 우리 어테스터). 주간 미션과 같은 방식이다.
 *
 * ⚠️ 판정은 이벤트가 있었나만 본다. Vorda 의 어뷰징 규칙(자전 거래 · 자기 토큰 사고팔기)은 거르지 않는다 — 파일럿이라 받아들였다 (2026-11-30).
 * ⚠️ 발행 tx 에는 첫 매수 `Trade` 도 같이 남는다. 한 tx 는 한 캠페인에서 한 번만 쓰인다(`tx:<해시>`)라
 *    발행 tx 를 「첫 거래」에 내면 「토큰 발행」에 못 쓴다 — 안내문(`topic`)에 따로 하라고 적었다. 판정으로 막지는 않는다.
 */
import type {MissionDraft} from "../../lib/core/catalog";

/** `YYYY-MM-DD` → 그날 0시 KST (unix 초) */
export function kstMidnight(day: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`날짜 형식: ${day}`);
  const [y, m, d] = day.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d, -9, 0, 0) / 1000);
}

export const VORDA = {
  name: "Vorda",
  handle: "@VordaLaunch",
  site: "https://vorda.io",
  chainId: 91342,
  launchpad: "0xb36ee0aceae9685c3fce5e6cb9e05d385f7bd5fb",
  /* 익스플로러 ABI 의 정확한 모양 — 공백 없이. topic0 는 0xd5bfddbe72… · 0x062b450ec4… */
  tradeEvent: "Trade(address,address,bool,uint256,uint256,uint256,uint256,uint256,uint256,uint256)",
  createdEvent: "TokenCreated(address,address,string,string,string,uint16,uint256,uint256)",
} as const;

export const OPENS_AT = kstMidnight("2026-12-07");
/** 12-20 23:59:59 KST */
export const CLOSES_AT = kstMidnight("2026-12-20") + 86_400 - 1;
/** 미션당 건수 (2026-11-30 사용자 결정). 모자라면 topUp */
export const SLOTS = 300;

/*
 * 트윗 후보 — 유저가 자기 계정에 올리는 글이라 유저 목소리로 짧게. 영어(Vorda 커뮤니티 · X 문맥). 줄표 · 과장 없이.
 * 태그(@narupay_com @VordaLaunch)와 초대 링크는 초안이 붙인다. 코드는 요구하지 않는다 — 두 계정 태그가 이 캠페인의 표시다
 * (HodlerStation 에서 코드를 뺀 이유와 같다 · `CODE_NOT_ASKED`).
 */
export const TWEETS = [
  "Made my first trade on Vorda today. Bonding curve launchpad on GIWA testnet, took a minute 👇",
  "Launching a token on Vorda is way simpler than I expected. Trying it on GIWA testnet with the NARU missions 👇",
  "Doing the Vorda x NARU missions on GIWA testnet. Trade or launch a token on Vorda, then claim NPT on NARU 👇",
];

export const TRADE_NOTE =
  "Buy or sell any token on vorda.io from the wallet you use on NARU, then paste that tx hash. Use a separate trade, not your launch tx. One tx counts for one mission only.";
export const LAUNCH_NOTE =
  "Launch a token on vorda.io from the wallet you use on NARU, then paste the launch tx hash. A launch tx can only be used here, not for the first trade mission.";

const WINDOW = {opensAt: OPENS_AT, closesAt: CLOSES_AT};

export function vordaDrafts(): MissionDraft[] {
  const tx = {reward: 0, slots: SLOTS, perPerson: 1, to: VORDA.launchpad, since: OPENS_AT, chain: VORDA.chainId, ...WINDOW};
  return [
    /* 0 첫 거래 — Trade 이벤트 */ {...tx, template: "onchain_tx", reward: 500, event: VORDA.tradeEvent, title: "First trade on Vorda", topic: TRADE_NOTE},
    /* 1 토큰 발행 — TokenCreated 이벤트 */ {...tx, template: "onchain_tx", reward: 1_000, event: VORDA.createdEvent, title: "Launch a token on Vorda", topic: LAUNCH_NOTE},
    /* 2 Vorda 소개 글 — 두 계정 모두 태그 */ {
      template: "tweet",
      reward: 1_500,
      slots: SLOTS,
      tags: ["@narupay_com", VORDA.handle],
      minTags: 2,
      code: "",
      disclosure: false,
      noPromise: false,
      texts: TWEETS,
      ...WINDOW,
    },
  ];
}

export const BRAND_INFO = {
  brand: "NARU",
  title: `${VORDA.name} × NARU`,
  about: "Ads that pay out of escrow only for verified results",
  site: "https://narupay.com",
  why: "Vorda and NARU run this joint mission together. Rewards are deposited up front and every payout is recorded on chain.",
};
