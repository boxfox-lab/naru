import {missionAccessProblem, missionTermsProblem} from "./mission";
import {PAY_TOKENS} from "./tokens";

const RESERVED_SYMBOLS = new Set(PAY_TOKENS.map((t) => t.symbol.toUpperCase()));
import type {BriefRule, Campaign, Mission, Term, TermKind} from "./types";

/**
 * 미션 카탈로그 — 프로젝트가 칸만 채우면 미션이 된다 (PROJECT-PAGES.md §3.4 · R-P5).
 *
 * 화면(`/app/p/[slug]`)은 이 모양의 입력만 모으고, 항목 · 규칙 · 메타는 여기서 만든다.
 * 규칙 문장도 입력에서 만든다 — 프로젝트가 문장을 따로 쓰면 문장과 판정 기준(`check` · `params`)이
 * 갈라진다. 문장은 만드는 사람의 언어로 체인에 실리고 번역하지 않는다 (`CLAUDE.md` §화면 문구).
 */

export type MissionDraft =
  | {
      template: "tweet";
      reward: number;
      /** 전체 몇 건까지 줄지 — 예산 = 보상 × 건수 */
      slots: number;
      /** 꼭 태그할 계정 (@ 포함) */
      tags: string[];
      /** 그중 몇 곳 이상 */
      minTags: number;
      /** 본문 앞 세 줄에 넣을 코드. 비우면 코드 규칙을 안 건다 */
      code: string;
      /** 광고 표기(#ad · #광고)를 요구하는가 */
      disclosure: boolean;
      /** 수익 · 가치 약속 금지 */
      noPromise: boolean;
      /** 이 X 글에 단 답글이어야 한다 — 글 주소나 id. 비우면 안 건다 */
      reply?: string;
      /** 이 X 글을 인용해야 한다 — 글 주소나 id. 비우면 안 건다 */
      quote?: string;
    }
  | {template: "join"; reward: number; slots: number}
  /** 1인 상한이 없다 — 초대할 수 있는 친구 수를 막지 않는다 (MISSIONS.md M5). 총량은 `slots` 가 막는다 */
  | {template: "referral"; reward: number; slots: number; source: number}
  | {template: "keep_post"; reward: number; slots: number; days: number; source: number}
  | {template: "telegram_join"; reward: number; slots: number; chat: string; url?: string}
  /** `since` 는 미션을 만든 시각(초) — 그 전 tx 로는 못 받는다 */
  | {template: "onchain_tx"; reward: number; slots: number; perPerson: number; to: string; since: number}
  | {template: "manual"; reward: number; slots: number; perPerson: number; task: string};

/** X 글 주소(`x.com/…/status/123`)나 id 에서 id 를 꺼낸다. 아니면 빈 문자열 */
export function xPostId(input: string | undefined): string {
  const v = (input ?? "").trim();
  if (/^\d{1,25}$/.test(v)) return v;
  return v.match(/(?:x|twitter)\.com\/[A-Za-z0-9_]+\/status(?:es)?\/(\d{1,25})/i)?.[1] ?? "";
}

/** 규칙 문장. 사전(`t.app.project.rule`)에서 온다 — 만드는 사람의 언어로 */
export interface RuleCopy {
  tags: (handles: string[], min: number) => string;
  code: (code: string) => string;
  disclosure: string;
  noPromise: string;
  reply: (postId: string) => string;
  quote: (postId: string) => string;
}

const KIND: Record<MissionDraft["template"], TermKind> = {
  tweet: "post",
  join: "post",
  referral: "referral",
  keep_post: "post",
  telegram_join: "post",
  onchain_tx: "post",
  manual: "post",
};

export function draftMission(d: MissionDraft, copy: RuleCopy): Mission {
  switch (d.template) {
    case "tweet": {
      const rules: BriefRule[] = [];
      const handles = d.tags.map((h) => `@${h.trim().replace(/^@/, "")}`).filter((h) => h.length > 1);
      if (handles.length > 0) {
        const min = Math.min(Math.max(1, d.minTags), handles.length);
        rules.push({id: "t1", kind: "must", text: copy.tags(handles, min), check: "mentions_any", params: {handles, min}});
      }
      if (d.code.trim()) rules.push({id: "t2", kind: "must", text: copy.code(d.code.trim()), check: "code_in_head"});
      if (d.disclosure) rules.push({id: "t3", kind: "must", text: copy.disclosure, check: "ad_disclosure"});
      if (d.noPromise) rules.push({id: "t4", kind: "forbid", text: copy.noPromise, check: "no_return_promise"});
      const reply = xPostId(d.reply);
      if (reply) rules.push({id: "t5", kind: "must", text: copy.reply(reply), check: "replies_to", params: {post: reply}});
      const quote = xPostId(d.quote);
      if (quote) rules.push({id: "t6", kind: "must", text: copy.quote(quote), check: "quotes", params: {post: quote}});
      return {template: "tweet", params: d.code.trim() ? {code: d.code.trim()} : {}, rules};
    }
    case "join":
      return {template: "join", params: {}, rules: []};
    case "referral":
      return {template: "referral", params: {source: d.source}, rules: []};
    case "keep_post":
      return {template: "keep_post", params: {source: d.source, days: d.days}, rules: []};
    case "telegram_join":
      return {template: "telegram_join", params: d.url ? {chat: d.chat, url: d.url} : {chat: d.chat}, rules: []};
    case "onchain_tx":
      return {template: "onchain_tx", params: {to: d.to.trim().toLowerCase(), since: d.since}, rules: []};
    case "manual":
      return {template: "manual", params: {task: d.task.trim()}, rules: []};
  }
}

export function draftToTerm(d: MissionDraft, index: number, copy: RuleCopy): Term {
  /* 초대는 0 = 무제한 (컨트랙트 `maxUnitsPerInfluencer`). 나머지는 1인 1회 */
  const perPerson = d.template === "referral" ? 0 : d.template === "onchain_tx" || d.template === "manual" ? d.perPerson : 1;
  return {
    id: `m${index}_${d.template}`,
    kind: KIND[d.template],
    /* 화면은 이름을 템플릿으로 꺼낸다 (`t.project.template`). 이 칸은 저장 모양을 맞추는 자리다 */
    label: d.template,
    unitLabel: "",
    schema: "naru.mission.v1",
    source: "",
    /* 우리 봇 · 프로젝트의 말이 근거인 것은 낮다. tx 는 누구나 체인에서 다시 확인한다 */
    trust: d.template === "telegram_join" || d.template === "manual" ? "low" : d.template === "join" || d.template === "onchain_tx" ? "top" : "high",
    live: true,
    unitPrice: d.reward,
    maxUnits: d.slots,
    requirePreApproval: false,
    retentionDays: 0,
    budget: d.reward * d.slots,
    spent: 0,
    perPerson,
    mission: draftMission(d, copy),
  };
}

export interface SeasonInput {
  /** 프로젝트 이름 — 캠페인 메타의 `brand` 로 들어간다 */
  brand: string;
  about?: string;
  site?: string;
  title: string;
  token: {symbol: string; address: string; decimals: number};
  days: number;
  minFollowers: number;
  drafts: MissionDraft[];
  copy: RuleCopy;
}

/** 예치할 캠페인. 미션 캠페인이라 규칙은 항목에 있다 — 캠페인 규칙은 비운다 */
export function seasonCampaign(s: SeasonInput): Campaign {
  const terms = s.drafts.map((d, i) => draftToTerm(d, i, s.copy));
  return {
    id: `cmp_season_${Date.now()}`,
    goalId: "launch",
    brand: s.brand,
    title: s.title,
    product: s.brand,
    about: s.about,
    site: s.site,
    token: s.token.symbol,
    tokenAddress: s.token.address,
    tokenDecimals: s.token.decimals,
    /* 1 이면 원화 병기를 하지 않는다 — 몇 원인지 정한 적이 없다 (`amountText`) */
    tokenRate: 1,
    seats: Math.max(...terms.map((t) => t.maxUnits), 1),
    deadlineDays: s.days,
    /* 게시 유지 기간(최대 30일)을 마감 직전 글도 받을 수 있게 */
    claimGraceDays: Math.max(14, ...s.drafts.map((d) => (d.template === "keep_post" ? d.days + 7 : 0))),
    disputeWindowDays: 3,
    /* 참여 · 초대 · 텔레그램 보상은 확인된 사람에게만 (`missionAccessProblem`) */
    access: "reputation",
    eligibility: {minTemp: 0, minFollowers: s.minFollowers, category: "", platform: "X"},
    allowlist: [],
    terms,
    rules: [],
    briefHash: "0x",
    discountCode: s.drafts.find((d): d is Extract<MissionDraft, {template: "tweet"}> => d.template === "tweet")?.code ?? "",
    status: "draft",
    funded: terms.reduce((sum, t) => sum + t.budget, 0),
    released: 0,
    createdAt: Date.now(),
  };
}

/** 예치 전에 막을 것 — 숫자 칸 + 미션 검사. 문장이 아니라 코드다 (화면이 옮긴다) */
export function seasonProblem(c: Campaign, drafts: MissionDraft[]): string | null {
  if (!c.title.trim()) return "title";
  if (!Number.isSafeInteger(c.deadlineDays) || c.deadlineDays < 7 || c.deadlineDays > 90) return "days";
  if (drafts.length === 0) return "no_missions";
  if (drafts.length > 32) return "too_many_missions";
  /*
   * 보상은 **정수**다. 금액은 원화 경로(`toRaw` 가 반올림한다)를 지나서, 0.4 는 단가 0 이 되고
   * 컨트랙트는 단가 0 을 "units 가 곧 금액" 으로 읽는다 — 1 wei 씩 나간다 (M5 리뷰 M2).
   */
  for (const d of drafts) {
    if (!Number.isSafeInteger(d.reward) || d.reward < 1 || !Number.isSafeInteger(d.slots) || d.slots < 1) return "reward_slots";
    if ((d.template === "onchain_tx" || d.template === "manual") && (!Number.isSafeInteger(d.perPerson) || d.perPerson < 1 || d.perPerson > 100)) return "per_person";
    if (d.template === "onchain_tx" && !/^0x[0-9a-fA-F]{40}$/.test(d.to.trim())) return "tx_target";
    if (d.template === "manual" && !d.task.trim()) return "manual_task";
    if (d.template === "tweet" && ((d.reply?.trim() && !xPostId(d.reply)) || (d.quote?.trim() && !xPostId(d.quote)))) return "post_link";
  }
  if (!Number.isSafeInteger(c.eligibility.minFollowers) || c.eligibility.minFollowers < 0) return "min_followers";
  /* 등록된 심볼을 적으면 주소 대신 우리 토큰으로 예치된다 (`tokenTarget`) — 막는다 (M5 리뷰 M3) */
  if (RESERVED_SYMBOLS.has(c.token.toUpperCase())) return "token_symbol";
  if (!/^0x[0-9a-fA-F]{40}$/.test(c.tokenAddress ?? "")) return "token_address";
  return missionTermsProblem(c.terms) ?? missionAccessProblem(c.access, c.terms);
}
