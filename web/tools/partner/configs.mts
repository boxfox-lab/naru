/**
 * 파트너 공동 미션 설정 — 지금은 Flizy 하나다(#1000030). 새 파트너는 아래 `PARTNER_CONFIGS` 에 설정을 더한 뒤 쓴다.
 * 선례: `tools/vorda/campaign.mts` · `tools/numen/campaign.mts`. 예치는 `tools/newPartnerMission.mts`.
 *
 * 규모는 참여자 1,000명 · 100,000 NPT · 1인 100 NPT — 미션마다 1,000건, 1인이 다 하면 100 NPT.
 * 정확한 합계는 `newPartnerMission.mts` 의 DRY 출력이 낸다.
 *
 * ⚠️ 퀴즈 답은 파일에 두지 않는다 — 예치 때 환경 변수로 넣어 서버 비밀로 잠근다.
 */
import type {MissionDraft} from "../../lib/core/catalog";
import {kstMidnight} from "../vorda/campaign.mjs";

export const GIWA = 91342;
/** 항목마다 건수 = 참여자 수 */
export const SLOTS = 1_000;

/** `2026-12-28T18:00` (KST) → unix 초 */
export function kstAt(s: string): number {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(s);
  if (!m) throw new Error(`시각 형식: ${s}`);
  return kstMidnight(m[1]) + Number(m[2] ?? 0) * 3_600 + Number(m[3] ?? 0) * 60;
}
/** 그날 23:59:59 KST */
export const kstEnd = (day: string) => kstMidnight(day) + 86_400 - 1;

export interface Window {
  opensAt: number;
  closesAt: number;
}

export interface PartnerConfig {
  slug: string;
  name: string;
  xHandle: string;
  site: string;
  /** 이미 예치한 캠페인 번호 — 있으면 예치 도구는 이 번호의 `RESUME`(메타 · 마감 이어 하기)만 받는다 */
  campaignId?: number;
  brand: {title: string; about: string; why: string};
  /** 퀴즈 문항 묶음 — 예치 때 묶음마다 답을 잠근다(`QUIZ_<SLUG>_<번호>`, 쉼표) */
  quizzes: string[][];
  drafts: (w: Window, quizHashes: string[], env: Record<string, string | undefined>) => MissionDraft[];
  /** `MissionDraft` 에 없는 판정 칸을 항목 params 에 싣는다 — Mergit 도구와 같은 방식(Flizy 는 쓰지 않는다) */
  patch?: (index: number, params: Record<string, unknown>) => Record<string, unknown>;
}

const tweet = (w: Window, o: {tags: string[]; proof?: string[]; reward: number; texts: string[]; title: string; topic?: string}): MissionDraft => ({
  template: "tweet",
  reward: o.reward,
  slots: SLOTS,
  tags: o.tags,
  minTags: o.tags.length,
  code: "",
  disclosure: false,
  noPromise: false,
  proof: o.proof,
  texts: o.texts,
  title: o.title,
  topic: o.topic,
  ...w,
});
const quiz = (w: Window, o: {reward: number; questions: string[]; hash: string; title: string}): MissionDraft => ({
  template: "quiz",
  reward: o.reward,
  slots: SLOTS,
  questions: o.questions,
  answerHash: o.hash,
  title: o.title,
  ...w,
});

/* ───────────────────────────── Flizy ───────────────────────────── */

export const FLIZY = {
  referral: "https://flizy.app/i/naru",
  /** 예치한 기간 — 체인과 같다(`tools/readCampaigns.mts`). 승인 도구가 「공개 전에 낸 제출」을 거를 때 쓴다 */
  opensKst: "2026-12-28T18:00",
  closesKst: "2027-01-11",
};

/** Flizy 가 보낸 8문항. 미션당 5문항 한도라 4+4 두 묶음으로 나눴다. 정답 글자는 저장소에 두지 않는다(예치 때 환경 변수로) */
export const FLIZY_QUIZZES: string[][] = [
  [
    "What is Flizy? A) A social payment platform: sending money is as simple as sending a message B) A cryptocurrency exchange C) A traditional banking app",
    "Which blockchain does Flizy currently operate on? A) Ethereum Mainnet B) GIWA Chain (GIWA Sepolia testnet) C) Solana",
    "Which messaging platforms can users connect to Flizy? A) WhatsApp, Telegram and Discord B) Instagram and Facebook C) Snapchat and TikTok",
    "How can users send payments on Flizy? A) Only with a wallet address B) With a Flizy username, phone number, email or supported social identity C) Only through a bank account",
  ],
  [
    "Can someone receive a Flizy payment without an account beforehand? A) Yes, they create an account and claim the payment B) No, both people need accounts C) Only with an exchange account",
    "What is the Flizy Pay API designed for? A) Creating social media campaigns B) Helping platforms add payment collection, payouts and claim-based payments C) Mining cryptocurrency",
    "What can users do on Flizy besides sending and receiving payments? A) Swap supported tokens B) Trade stocks C) Apply for bank loans",
    "Are the assets on Flizy testnet real money? A) Yes, withdrawable as local currency B) No, they are test assets with no real-world value C) Yes, but only for registered merchants",
  ],
];

export const flizy: PartnerConfig = {
  slug: "flizy",
  name: "Flizy",
  xHandle: "Flizyapp",
  site: "https://flizy.app",
  /** 2026-12-23 확인: 프로젝트 지갑 예치 · 항목 5개(퀴즈 2 · 글 2 · 리포트 승인 1) · 12-28 18:00 ~ 2027-01-11 23:59:59 KST */
  campaignId: 1_000_030,
  brand: {
    title: "Flizy × NARU",
    about: "Ads that pay out of escrow only for verified results",
    why: "Flizy and NARU run this joint mission together. Rewards are deposited up front; the Flizy activity mission is paid after Flizy's verification report.",
  },
  quizzes: FLIZY_QUIZZES,
  drafts(w, hashes) {
    const proof = ["flizy.app/"];
    return [
      quiz(w, {reward: 10, questions: FLIZY_QUIZZES[0], hash: hashes[0], title: "Flizy quiz 1"}),
      quiz(w, {reward: 10, questions: FLIZY_QUIZZES[1], hash: hashes[1], title: "Flizy quiz 2"}),
      tweet(w, {tags: ["@narupay_com", "@Flizyapp"], proof, reward: 20, title: "Post about Flizy x NARU", texts: [
        "Trying Flizy on GIWA testnet with the NARU missions. Sending money as easily as sending a message 👇",
        "Set up my Flizy account today. Payments by username, no wallet address needed 👇",
        "Doing the Flizy x NARU missions on GIWA testnet. Register, pay, claim NPT 👇",
      ], topic: "Post about Flizy x NARU in your own words. Add a flizy.app link or a screenshot. Tag-only posts don't count."}),
      tweet(w, {tags: ["@narupay_com", "@Flizyapp"], proof, reward: 15, title: "Show your Flizy activity", texts: [
        "Sent my first payment on Flizy (GIWA testnet). Here's how it looked 👇",
        "Swapped on Flizy today, all inside a chat-style app 👇",
        "My Flizy account is live. Payment sent, NPT on the way 👇",
      ], topic: "Show what you did on Flizy: a screenshot of your payment or swap, or your flizy.app link. Use a different post from your first one."}),
      /* 리포트 기반 — 사람이 Flizy 3일 리포트로 승인한다(`manual`). 마감(closesAt)을 걸지 않는다: 지급(`/api/mission/grant`)이 미션 기간이 끝나면 막힌다 */
      {
        template: "manual",
        reward: 45,
        slots: SLOTS,
        perPerson: 1,
        task:
          "Sign up on Flizy via https://flizy.app/i/naru and make a first payment or swap. Then submit: link = https://flizy.app/i/naru, note = your Flizy username. NARU pays after Flizy's verification report (every 3 days). One reward per Flizy username.",
        opensAt: w.opensAt,
      },
    ];
  },
};

export const PARTNER_CONFIGS: Record<string, PartnerConfig> = {flizy};
