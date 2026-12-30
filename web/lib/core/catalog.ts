import {delegatesOk, missionAccessProblem, missionProblem, missionTermsProblem, STREAK_DAYS, TITLE_MAX, TOPIC_MAX, isAdLine, type ConnectPartner} from "./mission";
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

export type MissionDraft = MissionDraftBody & DraftWindow;

/**
 * 공개 기간 (선택 · unix 초). 주간 미션을 미리 붙여 두고 그 주에만 연다 (MISSIONS.md §개편).
 * 체인에 고정된다 — 미션 params 로 들어가 `missionHash` 에 묶인다
 */
export interface DraftWindow {
  opensAt?: number;
  closesAt?: number;
}

export type MissionDraftBody =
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
      /**
       * 이 링크(`vorda.io/token/`) 중 하나를 넣거나 사진 · 영상을 붙여야 한다(`link_or_media`). 비우면 안 건다.
       * 태그만 단 글 말고 실제로 한 것을 보여 달라는 미션용 (Vorda 12/1)
       */
      proof?: string[];
      /** 사진을 꼭 붙여야 한다(`has_photo`) — 링크 · 영상만으로는 안 된다 */
      photo?: boolean;
      /** X 계정이 체인에 묶인 뒤에만 준다(`params.xOnchain`) — 발급이 밀린 동안 쿠키로 통과시키지 않는다 */
      xOnchain?: boolean;
      /** 이번 주 주제 — 모달에 보인다. 판정에 안 쓰고 번역하지 않는다 */
      topic?: string;
      /** 카드 이름 (`TITLE_MAX`) — X 글 미션이 둘 이상일 때 가른다. 판정에는 안 쓴다 */
      title?: string;
      /** 본문 후보 1~3개 — 작성 창에 미리 채운다 (`DRAFT_TEXTS`) */
      texts?: string[];
      /** 이 X 글을 인용해야 한다 — 글 주소나 id. 비우면 안 건다 */
      quote?: string;
      /**
       * 이 계정의 **기간 안 글**을 인용 · 답글해야 한다 (`engages_author`). 글 id 를 몰라도 미리 붙일 수 있다 —
       * 예약해 둔 공지 글용. 기간(opensAt · closesAt)이 꼭 있어야 한다. 기본값은 프로젝트 공식 X (`xAuthorId`)
       */
      engage?: {authorId: string; handle: string; kinds: Array<"quote" | "reply">};
    }
  | {template: "join"; reward: number; slots: number}
  /**
   * 초대. `perPerson` 은 한 사람이 받을 수 있는 초대 수 — 0 은 제한 없음 (MISSIONS.md M5 의 원래 모양).
   * 부계정으로 초대를 털어 가는 것을 막으려고 운영자가 정한다 (MISSION-GAPS.md D1 · 새 캠페인 기본 20).
   * `source` 가 트윗 미션이면 친구 글이 지급될 때, 게시 유지 미션이면 친구 글이 그 기간을 버텼을 때 준다.
   * 체인에 고정된다 — 예치하면 못 바꾼다
   */
  | {template: "referral"; reward: number; slots: number; source: number; perPerson?: number}
  | {template: "keep_post"; reward: number; slots: number; days: number; source: number}
  /**
   * `botAdmin` 은 화면만 쓴다(해시 · 메타에 안 실린다) — 고른 그룹에서 NARU 봇이 관리자인가. 관리자가 아니면 들어오는 순간
   * 적립(가입 이벤트)이 조용히 안 된다 (MISSION-GAPS.md C7). 그룹 고르기가 채운다
   */
  | {template: "telegram_join"; reward: number; slots: number; chat: string; url?: string; botAdmin?: boolean}
  /** `since` 는 미션을 만든 시각(초) — 그 전 tx 로는 못 받는다 */
  | {
      template: "onchain_tx";
      reward: number;
      slots: number;
      perPerson: number;
      to: string;
      since: number;
      chain: number;
      /** 대상이 남겨야 할 이벤트 서명 (선택) — `Swap(address,uint256,uint256)` */
      event?: string;
      /** 참여자가 이 토큰을 `spendRaw`(최소 단위) 이상 보냈어야 한다 (선택) */
      spendToken?: string;
      spendRaw?: string;
      /** 화면에 보일 양 — "100 USDT". 판정에는 안 쓴다 */
      spendLabel?: string;
      /** 참여자를 대상의 view 함수로 찾는다 (선택 · `"curve(address):1:0"` — `lib/server/txMission.ts`). 이벤트에 사람이 없는 일용 */
      actorCall?: string;
      /** 일의 단위를 tx 대신 이벤트의 indexed 인자 하나로 센다 (선택 · 1~3 · `event` 가 있어야 한다 — `eventEvidence`) */
      distinctTopic?: number;
      /** `distinctTopic` 와 함께 — 세는 로그에서 참여자가 들어 있는 indexed 칸 (1~3, 값 칸과 다른 번호). 그 칸이 청구자인 로그만 센다 (`distinctUnit`) */
      distinctActor?: number;
      /** 이벤트를 남긴 주소가 참여자다 (선택 · `delegates` 와 같이, `to` 는 비운다 — `lib/server/txMission.ts`). 7702 위임 계정용 */
      actorEmitter?: boolean;
      /** 참여자 계정 코드가 `0xef0100` + 이 중 하나여야 한다 (소문자 주소) — `actorEmitter` 와 같이 */
      delegates?: string[];
      /** 카드 이름 (`TITLE_MAX`) — tx 미션이 둘 이상일 때 가른다. 판정에는 안 쓴다 */
      title?: string;
      /** 무엇을 하라는 안내 (`TOPIC_MAX`) — 모달에 보인다. 판정에는 안 쓴다 */
      topic?: string;
    }
  /** `minRaw` 는 최소 단위 정수 문자열 — 화면이 소수 자릿수를 읽어 바꿔 넣는다 */
  | {template: "hold"; reward: number; slots: number; chain: number; token: string; minRaw: string; label?: string}
  /** 참여자 지갑의 계정 코드가 `0xef0100` + `delegates` 중 하나(EIP-7702 위임)면 준다 — 1인 1회 */
  | {template: "delegated_account"; reward: number; slots: number; chain: number; delegates: string[]; label?: string; title?: string; topic?: string}
  /** 파트너 서버가 이 지갑의 연결을 확인하면 준다 — 1인 1회. `partner` 는 `CONNECT_PARTNERS` 중 하나 */
  | {template: "partner_connect"; reward: number; slots: number; partner: ConnectPartner; title?: string; topic?: string}
  /** `answerHash` 는 서버가 잠근 값 (`/api/mission/quiz-lock`). 답 자체는 저장하지 않는다 */
  | {template: "quiz"; reward: number; slots: number; questions: string[]; answerHash?: string; title?: string}
  /** 대상은 화면이 미리 풀어 둔다 (`/api/mission/fc-target`) — 사람이 적은 이름 · 주소는 `label` 로만 남는다 */
  | {template: "farcaster"; reward: number; slots: number; action: "follow" | "recast" | "reply"; fid?: number; cast?: string; label?: string}
  | {template: "discord_join"; reward: number; slots: number; guild: string; url?: string}
  | {template: "manual"; reward: number; slots: number; perPerson: number; task: string}
  /**
   * 매일 체크인. `days` 는 1인 상한(= 캠페인 일수, 체인이 지킨다). `dailyCap` 은 하루 최대 인원(0 = 제한 없음) —
   * **서버가** 지킨다. 체인은 총 건수(`slots`)와 1인 상한만 안다
   */
  | {template: "daily_checkin"; reward: number; slots: number; days: number; dailyCap: number}
  /**
   * 연속 출석 보너스. `source` 는 기준 체크인 항목, `days` 는 연속 일수(7 이면 7일째 · 14일째 … 받는다).
   * `perPerson` 은 한 사람이 받을 수 있는 보너스 수 — 체크인 일수 ÷ 연속 일수면 마감까지 다 받는다
   */
  | {template: "daily_streak"; reward: number; slots: number; days: number; source: number; perPerson: number};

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
  /** `engages_author` 규칙 문장 — 체인 메타에 실린다 */
  engage: (handle: string, kinds: Array<"quote" | "reply">) => string;
  /** `link_or_media` 규칙 문장. 없으면 영어 기본 문장 */
  proof?: (links: string[]) => string;
  /** `has_photo` 규칙 문장. 없으면 영어 기본 문장 */
  photo?: string;
  /** 코드가 보상 표시 문장(`isAdLine`)일 때의 규칙 문장. 없으면 `code` */
  adLine?: (line: string) => string;
}

/** 초안 길이만 잴 때 쓰는 빈 문장 — 규칙 문장은 초안에 안 들어간다 (`tweetDraft`) */
const NO_COPY: RuleCopy = {tags: () => "-", code: () => "-", disclosure: "-", noPromise: "-", reply: () => "-", quote: () => "-", engage: () => "-"};

const KIND: Record<MissionDraft["template"], TermKind> = {
  tweet: "post",
  join: "post",
  referral: "referral",
  keep_post: "post",
  telegram_join: "post",
  onchain_tx: "post",
  manual: "post",
  hold: "post",
  delegated_account: "post",
  partner_connect: "post",
  quiz: "post",
  farcaster: "post",
  discord_join: "post",
  daily_checkin: "post",
  daily_streak: "post",
};

export function draftMission(d: MissionDraft, copy: RuleCopy): Mission {
  const base = baseMission(d, copy);
  const extra: Mission["params"] = {};
  if (d.opensAt) extra.opensAt = d.opensAt;
  if (d.closesAt) extra.closesAt = d.closesAt;
  if ((d.template === "tweet" || d.template === "onchain_tx" || d.template === "delegated_account" || d.template === "partner_connect") && d.topic?.trim()) extra.topic = d.topic.trim();
  if ((d.template === "onchain_tx" || d.template === "tweet" || d.template === "quiz" || d.template === "delegated_account" || d.template === "partner_connect") && d.title?.trim()) extra.title = d.title.trim();
  if (d.template === "tweet") {
    const texts = (d.texts ?? []).map((x) => x.trim()).filter(Boolean);
    if (texts.length > 0) extra.texts = texts;
  }
  return Object.keys(extra).length > 0 ? {...base, params: {...base.params, ...extra}} : base;
}

/** 초안의 위임 컨트랙트 목록 → 소문자 주소들. 배열이 아니면 null · 문자열이 아닌 칸은 빈 문자열(검사에서 걸린다) */
const draftDelegates = (v: unknown): string[] | null => (Array.isArray(v) ? v.map((a) => (typeof a === "string" ? a.trim().toLowerCase() : "")) : null);

function baseMission(d: MissionDraft, copy: RuleCopy): Mission {
  switch (d.template) {
    case "tweet": {
      const rules: BriefRule[] = [];
      const handles = d.tags.map((h) => `@${h.trim().replace(/^@/, "")}`).filter((h) => h.length > 1);
      if (handles.length > 0) {
        const min = Math.min(Math.max(1, d.minTags), handles.length);
        rules.push({id: "t1", kind: "must", text: copy.tags(handles, min), check: "mentions_any", params: {handles, min}});
      }
      if (d.code.trim()) rules.push({id: "t2", kind: "must", text: isAdLine(d.code.trim()) && copy.adLine ? copy.adLine(d.code.trim()) : copy.code(d.code.trim()), check: "code_in_head"});
      if (d.disclosure) rules.push({id: "t3", kind: "must", text: copy.disclosure, check: "ad_disclosure"});
      if (d.noPromise) rules.push({id: "t4", kind: "forbid", text: copy.noPromise, check: "no_return_promise"});
      const reply = xPostId(d.reply);
      if (reply) rules.push({id: "t5", kind: "must", text: copy.reply(reply), check: "replies_to", params: {post: reply}});
      const quote = xPostId(d.quote);
      if (quote) rules.push({id: "t6", kind: "must", text: copy.quote(quote), check: "quotes", params: {post: quote}});
      if (d.engage?.authorId) {
        const handle = `@${d.engage.handle.trim().replace(/^@/, "")}`;
        const kinds = (["quote", "reply"] as const).filter((k) => d.engage!.kinds.includes(k));
        rules.push({id: "t7", kind: "must", text: copy.engage(handle, kinds), check: "engages_author", params: {authorId: d.engage.authorId.trim(), handle, kinds}});
      }
      const links = (d.proof ?? []).map((l) => l.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "")).filter(Boolean);
      if (links.length > 0) {
        const text = copy.proof?.(links) ?? `Include a link to ${links.map((l) => `${l}…`).join(" or ")}, or attach a screenshot`;
        rules.push({id: "t8", kind: "must", text, check: "link_or_media", params: {links}});
      }
      if (d.photo) rules.push({id: "t9", kind: "must", text: copy.photo ?? "Attach a photo", check: "has_photo"});
      return {template: "tweet", params: {...(d.code.trim() ? {code: d.code.trim()} : {}), ...(d.xOnchain ? {xOnchain: true} : {})}, rules};
    }
    case "join":
      return {template: "join", params: {}, rules: []};
    case "referral":
      return {template: "referral", params: {source: d.source}, rules: []};
    case "keep_post":
      return {template: "keep_post", params: {source: d.source, days: d.days}, rules: []};
    case "telegram_join":
      return {template: "telegram_join", params: d.url ? {chat: d.chat, url: d.url} : {chat: d.chat}, rules: []};
    case "onchain_tx": {
      /* 이벤트를 남긴 주소가 참여자인 미션은 `to` 가 없다 — 사람마다 다른 주소다 */
      const params: Mission["params"] = d.actorEmitter ? {since: d.since, chain: d.chain} : {to: d.to.trim().toLowerCase(), since: d.since, chain: d.chain};
      if (d.event?.trim()) params.event = d.event.replace(/\s+/g, "");
      if (d.spendToken?.trim() && d.spendRaw) {
        params.spendToken = d.spendToken.trim().toLowerCase();
        params.spendRaw = d.spendRaw;
        if (d.spendLabel) params.spendLabel = d.spendLabel.slice(0, 60);
      }
      if (d.actorCall?.trim()) params.actorCall = d.actorCall.trim();
      if (d.distinctTopic !== undefined) params.distinctTopic = d.distinctTopic;
      if (d.distinctActor !== undefined) params.distinctActor = d.distinctActor;
      if (d.actorEmitter) params.actorEmitter = true;
      if (d.delegates !== undefined) params.delegates = draftDelegates(d.delegates) ?? [];
      return {template: "onchain_tx", params, rules: []};
    }
    case "hold":
      return {
        template: "hold",
        params: {chain: d.chain, token: d.token.trim().toLowerCase(), minRaw: d.minRaw, ...(d.label ? {label: d.label.slice(0, 60)} : {})},
        rules: [],
      };
    case "delegated_account":
      return {template: "delegated_account", params: {chain: d.chain, delegates: draftDelegates(d.delegates) ?? [], ...(d.label ? {label: d.label.slice(0, 60)} : {})}, rules: []};
    case "partner_connect":
      return {template: "partner_connect", params: {partner: d.partner}, rules: []};
    case "discord_join":
      return {template: "discord_join", params: d.url ? {guild: d.guild.trim(), url: d.url.trim()} : {guild: d.guild.trim()}, rules: []};
    case "farcaster":
      return {
        template: "farcaster",
        params: {
          action: d.action,
          fid: d.fid ?? 0,
          ...(d.action !== "follow" && d.cast ? {cast: d.cast} : {}),
          ...(d.label ? {label: d.label.slice(0, 120)} : {}),
        },
        rules: [],
      };
    case "quiz":
      return {template: "quiz", params: {questions: d.questions.map((q) => q.trim()), answerHash: d.answerHash ?? ""}, rules: []};
    case "manual":
      return {template: "manual", params: {task: d.task.trim()}, rules: []};
    case "daily_checkin":
      return {template: "daily_checkin", params: d.dailyCap > 0 ? {dailyCap: d.dailyCap} : {}, rules: []};
    case "daily_streak":
      return {template: "daily_streak", params: {source: d.source, days: d.days}, rules: []};
  }
}

export function draftToTerm(d: MissionDraft, index: number, copy: RuleCopy): Term {
  /* 초대는 0 = 무제한 (컨트랙트 `maxUnitsPerInfluencer`). 나머지는 1인 1회 */
  const perPerson =
    d.template === "referral"
      ? (d.perPerson ?? 0)
      : d.template === "onchain_tx" || d.template === "manual" || d.template === "daily_streak"
        ? d.perPerson
        : d.template === "daily_checkin"
          ? d.days
          : 1;
  return {
    id: `m${index}_${d.template}`,
    kind: KIND[d.template],
    /* 화면은 이름을 템플릿으로 꺼낸다 (`t.project.template`). 이 칸은 저장 모양을 맞추는 자리다 */
    label: d.template,
    unitLabel: "",
    schema: "naru.mission.v1",
    source: "",
    /* 우리 봇 · 프로젝트의 말이 근거인 것은 낮다. tx 는 누구나 체인에서 다시 확인한다 */
    trust:
      d.template === "telegram_join" || d.template === "discord_join" || d.template === "manual" || d.template === "quiz" || d.template === "partner_connect" || d.template === "daily_checkin" || d.template === "daily_streak"
        ? "low"
        : d.template === "join" || d.template === "onchain_tx" || d.template === "hold" || d.template === "delegated_account"
          ? "top"
          : "high",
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
/**
 * @param registered 그 심볼이 우리 목록에서 가리키는 주소 (`deployedTokenAddress`). 심볼이 등록된 것이어도
 *   주소가 바로 그 토큰이면 막을 이유가 없다 — 새 시즌 화면이 KRWx 를 고른 경우다.
 */
export function seasonProblem(c: Campaign, drafts: MissionDraft[], registered = ""): string | null {
  if (!c.title.trim()) return "title";
  if (!Number.isSafeInteger(c.deadlineDays) || c.deadlineDays < 7 || c.deadlineDays > 90) return "days";
  if (drafts.length === 0) return "no_missions";
  if (drafts.length > 32) return "too_many_missions";
  for (const d of drafts) {
    const p = draftProblem(d);
    if (p) return p;
  }
  if (!Number.isSafeInteger(c.eligibility.minFollowers) || c.eligibility.minFollowers < 0) return "min_followers";
  /* 등록된 심볼을 적으면 주소 대신 우리 토큰으로 예치된다 (`tokenTarget`) — 막는다 (M5 리뷰 M3) */
  const sameToken = !!registered && registered.toLowerCase() === (c.tokenAddress ?? "").toLowerCase();
  if (RESERVED_SYMBOLS.has(c.token.toUpperCase()) && !sameToken) return "token_symbol";
  if (!/^0x[0-9a-fA-F]{40}$/.test(c.tokenAddress ?? "")) return "token_address";
  return missionTermsProblem(c.terms) ?? missionAccessProblem(c.access, c.terms);
}

/**
 * 미션 초안 하나의 문제 — 새 캠페인(`seasonProblem`)과 진행 중 미션 추가(관리 화면)가 같이 쓴다.
 * 문장이 아니라 코드다 (화면이 `t.project.admin.problem` 으로 옮긴다).
 */
export function draftProblem(d: MissionDraft): string | null {
  /*
   * 보상은 **정수**다. 금액은 원화 경로(`toRaw` 가 반올림한다)를 지나서, 0.4 는 단가 0 이 되고
   * 컨트랙트는 단가 0 을 "units 가 곧 금액" 으로 읽는다 — 1 wei 씩 나간다 (M5 리뷰 M2).
   */
  if (!Number.isSafeInteger(d.reward) || d.reward < 1 || !Number.isSafeInteger(d.slots) || d.slots < 1) return "reward_slots";
  if ((d.template === "onchain_tx" || d.template === "manual") && (!Number.isSafeInteger(d.perPerson) || d.perPerson < 1 || d.perPerson > 100)) return "per_person";
  if (d.template === "onchain_tx" && !d.actorEmitter && !/^0x[0-9a-fA-F]{40}$/.test(d.to.trim())) return "tx_target";
  /* 위임 계정: 주소 목록이 없거나 모양이 틀리면 "delegates". 그 밖의 오류(체인 · 이름 길이 · 충돌하는 칸)는 아래 미션 검사가 말해 준다 */
  if (d.template === "delegated_account" && !delegatesOk(draftDelegates(d.delegates))) return "delegates";
  if (d.template === "onchain_tx" && (d.actorEmitter || d.delegates !== undefined)) {
    if (!d.actorEmitter || !delegatesOk(draftDelegates(d.delegates))) return "delegates";
    if (!d.event?.trim()) return "tx_event";
    /* 값 단위로 세는 설정과는 같이 못 쓴다 (`missionProblem`) — 던지지 않고 같은 문제 코드로 돌려준다 */
    if (d.distinctTopic !== undefined || d.distinctActor !== undefined) return "tx_distinct_topic";
  }
  if (d.template === "manual" && !d.task.trim()) return "manual_task";
  if (d.template === "referral" && d.perPerson !== undefined && (!Number.isSafeInteger(d.perPerson) || d.perPerson < 0 || d.perPerson > 10_000)) return "referral_cap";
  if (d.template === "daily_checkin" && (!Number.isSafeInteger(d.days) || d.days < 1 || d.days > 90)) return "daily_days";
  if (d.template === "daily_checkin" && (!Number.isSafeInteger(d.dailyCap) || d.dailyCap < 0)) return "daily_cap";
  if (d.template === "daily_streak" && (!Number.isSafeInteger(d.days) || d.days < STREAK_DAYS.min || d.days > STREAK_DAYS.max)) return "streak_days";
  if (d.template === "daily_streak" && (!Number.isSafeInteger(d.perPerson) || d.perPerson < 1 || d.perPerson > 90)) return "per_person";
  if (d.template === "onchain_tx" && d.event?.trim() && !/^[A-Za-z_][A-Za-z0-9_]*\([A-Za-z0-9_,\[\]() ]*\)$/.test(d.event.trim())) return "tx_event";
  if (d.template === "onchain_tx" && d.spendToken?.trim() && (!/^0x[0-9a-fA-F]{40}$/.test(d.spendToken.trim()) || !/^[1-9]\d*$/.test(d.spendRaw ?? ""))) return "tx_spend";
  /* 값 단위로 세는 tx 미션 — 값 칸 · 참여자 칸은 1~3 이고 서로 다르며, 이벤트가 있어야 하고, view 함수로 참여자를 찾는 미션과는 같이 못 쓴다 (`missionProblem`) */
  if (d.template === "onchain_tx" && (d.distinctTopic !== undefined || d.distinctActor !== undefined)) {
    const slot = (n: unknown) => n === 1 || n === 2 || n === 3;
    if (!slot(d.distinctTopic) || !slot(d.distinctActor) || d.distinctTopic === d.distinctActor || !d.event?.trim() || d.actorCall?.trim()) return "tx_distinct_topic";
  }
  if (d.template === "hold" && (!/^0x[0-9a-fA-F]{40}$/.test(d.token.trim()) || !/^[1-9]\d*$/.test(d.minRaw))) return "hold_token";
  /* 작성자 기준 인용 · 답글은 기간이 있어야 한다 — 없으면 그 계정의 옛 글로 계속 낸다 (`missionProblem`) */
  if (d.template === "tweet" && d.engage) {
    if (!/^\d{1,25}$/.test(d.engage.authorId.trim()) || !/^@?[A-Za-z0-9_]{1,15}$/.test(d.engage.handle.trim()) || d.engage.kinds.length === 0) return "engage_target";
    if (!d.opensAt || !d.closesAt) return "engage_window";
  }
  if (d.template === "quiz" && (d.questions.length === 0 || d.questions.some((q) => !q.trim()))) return "quiz_questions";
  if (d.template === "quiz" && !d.answerHash) return "quiz_unlocked";
  if (d.template === "farcaster" && (!d.fid || (d.action !== "follow" && !d.cast))) return "fc_target";
  if (d.template === "discord_join" && !/^\d{15,25}$/.test(d.guild.trim())) return "discord_guild";
  /* 권한 없는 봇은 초대 링크를 못 만든다 — 프로젝트가 안 주면 참여자가 들어갈 길이 없다 */
  if (d.template === "discord_join" && !/^https:\/\/(discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]+$/.test(d.url?.trim() ?? "")) return "discord_url";
  if (d.template === "tweet" && ((d.reply?.trim() && !xPostId(d.reply)) || (d.quote?.trim() && !xPostId(d.quote)))) return "post_link";
  if (d.opensAt !== undefined && d.closesAt !== undefined && d.opensAt >= d.closesAt) return "window";
  if ((d.template === "tweet" || d.template === "onchain_tx" || d.template === "delegated_account" || d.template === "partner_connect") && (d.topic?.length ?? 0) > TOPIC_MAX) return "topic";
  if ((d.template === "onchain_tx" || d.template === "tweet" || d.template === "quiz" || d.template === "delegated_account" || d.template === "partner_connect") && (d.title?.length ?? 0) > TITLE_MAX) return "tx_title";
  if (d.template === "tweet" && d.texts?.some((x) => x.trim()) && missionProblem(draftMission(d, NO_COPY))?.includes("text")) return "texts";
  if (d.template === "telegram_join" && !d.chat) return "tg_chat";
  /* 관리자가 아니면 들어오는 순간 적립이 조용히 실패한다 — 만들 때 막는다 (C7). 모르면(안 불러옴) 막는다 */
  if (d.template === "telegram_join" && d.botAdmin !== true) return "tg_not_admin";
  return null;
}
