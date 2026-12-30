import {keccak256, toHex} from "viem";
import type {BriefRule, Campaign, RuleCheck} from "./types";
import {isRetiredTerm} from "../chain";
import {enforcedRules, firstPostTermId, isMissionCampaign} from "./mission";

/**
 * 브리프 검사기 — **돈이 나가는 판정이 여기서 난다.**
 *
 * ⚠️ 예전 머리말은 이걸 "프로덕션에서는 어테스터가 판정하고 여기서는 클라이언트에서
 * 흉내 낸 것" 이라고 적어 두었다. 지금은 아니다 (2026-08-07 정정). `/api/payout` 이
 * 게시본을 다시 관측한 뒤 **이 함수로 판정하고**, 통과해야 어테스테이션을 발급해
 * `pay()` 를 부른다. 여기를 느슨하게 고치면 규칙을 어긴 글에 돈이 나간다.
 *
 * 화면(초안 검수)과 서버(지급)가 같은 함수를 쓰는 것이 요점이다. 갈라 두면
 * "사전엔 통과였는데 사후엔 실패" 가 생긴다.
 */

const COMPETITORS = ["설화수", "이니스프리", "라네즈", "sulwhasoo", "innisfree", "laneige"];
/** GIWA 생태계 프로젝트 계정 — 명단은 흩어져 있어 다시 모을 때 소모전이 된다 (memory: gasok-phase3-roster) */
const GIWA_PROJECTS = [
  "@baro_quest",
  "@giwadoteco",
  "@giwaecosystem",
  "@giwa_cn",
  "@layerggofficial",
  "@giwa_by_upbit",
  "@giwaterfinance",
  "@ammorahq",
  "@quadrixfinance",
  "@kachidotxyz",
  "@joseonfun",
  "@mapaegiwa",
  "@shortchall",
  "@thebingofi",
  "@boutletio",
  "@flizyapp",
  "@vitlane_",
  "@naru_giwa",
  "@hanok_io",
  "@umul_giwa",
  "@kaachi_io",
];
const MEDICAL = ["치료", "완치", "의학적", "cure", "heals"];
/** 수익 보장은 국내에서 표시광고법·자본시장법 문제가 되고, 해외도 대체로 금지된다 */
const RETURN_PROMISE = [
  "수익 보장",
  "수익보장",
  "원금 보장",
  "확정 수익",
  "떡상",
  "무조건 오",
  "guaranteed return",
  "guaranteed profit",
  "risk-free",
  "to the moon",
];

/**
 * ⚠️ 판정 기준은 `rule.check`다. `rule.id`로 분기하면 안 된다 — 캠페인 종류마다
 * 같은 id가 다른 규칙을 가리킨다 (types.ts §RuleCheckKind).
 *
 * 부르는 곳은 셋이다: 초안 검수 화면 · 게시본 재판정 · `/api/payout`.
 */
export function checkBrief(body: string, campaign: Campaign, termId?: number, post?: PostContext): RuleCheck[] {
  /*
   * 미션 항목은 규칙이 항목에 있다 (PROJECT-PAGES.md §3.2). 캠페인 규칙으로 판정하면
   * 소개 트윗을 다른 미션의 규칙으로 떨어뜨린다.
   */
  /*
   * 항목 번호 없이 부르는 곳(초안 검수 · 구 화면)은 **첫 게시 항목**으로 청구한다
   * (`lib/flows/postSubmission.ts` 의 `postTermId`). 판정도 그 항목으로 맞춘다 —
   * 캠페인 규칙(미션 캠페인에선 빈 배열)으로 보면 화면은 다 통과시키고 서버가 떨어뜨린다.
   */
  const retired = (i: number) => campaign.onchainId !== undefined && isRetiredTerm(campaign.onchainId, i);
  const idx = termId ?? (isMissionCampaign(campaign.terms) ? firstPostTermId(campaign.terms, retired) : -1);
  const mission = idx >= 0 ? campaign.terms[idx]?.mission : undefined;
  if (mission) {
    const code = typeof mission.params.code === "string" ? mission.params.code : "";
    return checkRules(body, enforcedRules(mission), code, post);
  }
  return checkRules(body, campaign.rules, campaign.discountCode, post);
}

/**
 * 본문 밖에서 판정하는 것 — 게시된 글을 관측해야 안다 (`Observation` 에서 꺼낸다).
 *
 * 초안 검수 화면은 이게 없다(`undefined`) — 답글 · 인용 규칙은 `later` 로 미룬다.
 * 지급(`/api/payout`)은 **항상 넘긴다.** 매체가 모르는 값(`undefined`)은 통과가 아니라 탈락이다.
 */
export interface PostContext {
  platform: string;
  replyTo?: string | null;
  quoted?: string | null;
  /** 글에 붙은 사진 · 영상 수. 못 아는 매체 · 관측 전이면 undefined — `link_or_media` 는 그때 사진으로 통과시키지 않는다 */
  media?: number;
  /** 그중 사진 수. 못 아는 매체 · 관측 전이면 undefined — `has_photo` 는 관측했는데 모르면 탈락이다 */
  photos?: number;
  /**
   * 인용 · 답글 **대상 글**의 작성자와 작성 시각 — `engages_author` 가 본다. 서버가 대상 글을 한 번 더 관측해서 채운다
   * (`lib/server/engage.ts`). 대상이 없으면 null, 관측을 안 했으면 undefined.
   */
  engage?: {quote?: EngageTarget | null; reply?: EngageTarget | null};
  /** 판정하는 미션의 기간(초). `engages_author` 의 대상 글이 이 안에 쓰였어야 한다 */
  window?: {opensAt?: number; closesAt?: number};
}

export interface EngageTarget {
  authorId: string;
  createdAt: number | null;
}

/** 작성자 기준 인용 · 답글. 대상 글이 그 계정 것이고 기간 안에 쓴 것이어야 한다 */
function judgeEngage(rule: BriefRule, post: PostContext | undefined): RuleCheck["state"] {
  const authorId = rule.params?.authorId ?? "";
  const kinds = rule.params?.kinds ?? [];
  if (!/^\d{1,25}$/.test(authorId) || kinds.length === 0) return "fail";
  if (!post) return "later";
  if (post.platform !== "x") return "fail";
  const opensAt = post.window?.opensAt;
  const closesAt = post.window?.closesAt;
  /* 기간을 모르면 옛 글로도 통과한다 — 통과시키지 않는다 */
  if (opensAt === undefined || closesAt === undefined) return "fail";
  return kinds.some((k) => {
    const t = k === "quote" ? post.engage?.quote : post.engage?.reply;
    return !!t && t.authorId === authorId && t.createdAt !== null && t.createdAt >= opensAt && t.createdAt <= closesAt;
  })
    ? "pass"
    : "fail";
}

/** 본문에 `x.com/…/status/<id>` 링크가 있는가. X 는 글 링크를 붙이면 인용 카드로 그린다 */
function linksPost(body: string, id: string): boolean {
  return new RegExp(`(?:x|twitter)\\.com/[A-Za-z0-9_]+/status(?:es)?/${id}(?![0-9])`, "i").test(body);
}

/**
 * 본문의 링크가 `prefixes` 중 하나로 시작하고 그 뒤에 무언가 더 있는가(`vorda.io/token/` 만 붙인 건 안 된다).
 * 앞부분이 도메인뿐이면(`mulle.io/`) 그 도메인의 아무 주소나 된다 — 첫 화면 · 짧은 경로도. 안내가 「그 사이트 링크」이기 때문이다
 * 스킴 · `www.` 는 떼고 소문자로 본다. X 는 t.co 를 펼친 본문(`restored`)을 넘긴다
 */
/**
 * 앞부분 뒤 첫 경로 조각 — 지갑 · 토큰 주소(`0x` + 40자) 이거나 영숫자 8자 이상이어야 한다.
 * 안내 문구의 `vorda.io/token/…` 를 그대로 붙이거나 `/x` 만 붙인 링크를 거른다 (리뷰 12/1)
 */
const LINK_TAIL = /^(?:0x[0-9a-f]{40}|(?!0x)[a-z0-9_-]{8,})(?:[/?#][^\s]*|[.,!?;:]+)?$/;

/** 경로 없이 도메인만 적은 앞부분 (`mulle.io/` · `mulle.io`) */
const HOST_ONLY = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/?$/;

/**
 * 도메인만 보는 규칙에서 그 도메인처럼 보이기만 하는 주소를 가른다 (리뷰 12/30) — `https://mulle.io@evil.com` · `mulle.io_evil.com` ·
 * `évmulle.io` 처럼 앞뒤에 글자가 이어지면 다른 곳으로 가는 링크다. 한글 조사(`mulle.io에서`)는 이어져도 된다
 */
const HOST_GLUED_BEFORE = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}0-9_@/=.-]/u;
const HOST_GLUED_AFTER = /^(?:[@%\\_\u3002\uFF0E\uFF61]|:\S)/;

export function linksTo(body: string, prefixes: string[]): boolean {
  const want = prefixes.map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (want.length === 0) return false;
  for (const m of body.matchAll(/(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#][^\s)<>"']*)?)/gi)) {
    const url = m[1].toLowerCase();
    /* 앞이 글자면 다른 도메인의 꼬리다 (`notvorda.io/…`). 골뱅이면 메일 주소다 */
    const before = body[m.index! - 1] ?? "";
    if (!m[0].includes("://") && /[a-z0-9.@-]/i.test(before)) continue;
    const host = url.split(/[/?#]/)[0];
    const clean = !HOST_GLUED_BEFORE.test(before) && !HOST_GLUED_AFTER.test(body.slice(m.index! + m[0].length));
    if (want.some((p) => (HOST_ONLY.test(p) ? clean && host === p.replace(/\/$/, "") : url.startsWith(p) && LINK_TAIL.test(url.slice(p.length))))) return true;
  }
  return false;
}

function judgeLinkOrMedia(rule: BriefRule, body: string, post: PostContext | undefined): RuleCheck["state"] {
  const links = rule.params?.links ?? [];
  /* 명단이 비어 있으면 무엇을 봐야 할지 모른다. 통과시키지 않는다 */
  if (links.length === 0) return "fail";
  if (linksTo(body, links)) return "pass";
  if (!post) return "later";
  return (post.media ?? 0) > 0 ? "pass" : "fail";
}

function judgePost(rule: BriefRule, body: string, post: PostContext | undefined): RuleCheck["state"] {
  const target = rule.params?.post ?? "";
  if (!/^\d{1,25}$/.test(target)) return "fail";
  if (!post) return "later";
  if (post.platform !== "x") return "fail";
  if (rule.check === "replies_to") return post.replyTo === target ? "pass" : "fail";
  return post.quoted === target || linksPost(body, target) ? "pass" : "fail";
}

/**
 * 본문에 태그된 핸들 — `@` 포함 소문자. X 핸들 문자만 이어 읽는다.
 * `@` 앞에 글자가 붙어 있으면 태그가 아니다 — `me@flizyapp.com` 이 `@flizyapp` 으로 잡혔다.
 */
export function taggedHandles(body: string): Set<string> {
  return new Set(
    /*
     * 뒤를 보는 단언(`(?<!…)`)을 쓰지 않는다. Safari 16.4 미만은 그 정규식을 **파싱하다
     * 죽고**, 이 파일은 리듀서가 들여오므로 화면 전체가 같이 죽는다.
     */
    [...body.matchAll(/(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/g)].map((m) => `@${m[2].toLowerCase()}`),
  );
}

/** 명단 중 본문에 태그된 서로 다른 곳 수 */
function countTagged(tagged: Set<string>, handles: string[]): number {
  return new Set(handles.map((h) => `@${h.replace(/^@/, "").toLowerCase()}`).filter((h) => tagged.has(h))).size;
}

function checkRules(body: string, rules: BriefRule[], discountCode: string, post?: PostContext): RuleCheck[] {
  const lower = body.toLowerCase();
  const head = body.split("\n").slice(0, 3).join("\n").toLowerCase();
  const code = discountCode.toLowerCase();
  /*
   * 태그는 **핸들 단위로 정확히** 맞춘다. 부분 문자열로 보면 `@giwa_cn` 이
   * `@giwa_cnxyz` 안에서 걸린다 (USECASES.md §5 R-C1).
   */
  const tagged = taggedHandles(body);

  const forbid = (base: {ruleId: string; text: string}, words: string[]): RuleCheck => {
    const hit = words.find((w) => lower.includes(w.toLowerCase()));
    return {...base, state: hit ? "fail" : "pass", note: hit ? {code: "found", word: hit} : undefined};
  };

  return rules.map((rule): RuleCheck => {
    const base = {ruleId: rule.id, text: rule.text};
    switch (rule.check) {
      case "vegan_mention":
        return {...base, state: /비건|vegan/i.test(body) ? "pass" : "fail"};
      case "code_in_head": {
        if (!code) return {...base, state: "later", note: {code: "noCode"}};
        /* 보상 표시 문장은 글의 맨 앞이어야 한다 — 긴 첫 줄 뒤에 숨기거나 "Not an Ad: …" 처럼 뒤집지 못하게 */
        if (/^ad:\s/.test(code)) return {...base, state: body.trimStart().toLowerCase().startsWith(code) ? "pass" : "fail"};
        if (head.includes(code)) return {...base, state: "pass"};
        return {
          ...base,
          state: "fail",
          note: lower.includes(code) ? {code: "outsideHead"} : undefined,
        };
      }
      case "ad_disclosure":
        return {...base, state: /#ad\b|#paidpartnership|#광고/i.test(body) ? "pass" : "fail"};
      case "no_competitor_brand":
        return forbid(base, COMPETITORS);
      case "no_medical_claim":
        return forbid(base, MEDICAL);
      case "no_return_promise":
        return forbid(base, RETURN_PROMISE);
      case "mentions_giwa_project":
        return {...base, state: countTagged(tagged, GIWA_PROJECTS) >= 1 ? "pass" : "fail"};
      case "mentions_any": {
        const handles = rule.params?.handles ?? [];
        /* 명단이 비어 있으면 무엇을 봐야 할지 모른다. 통과시키지 않는다 */
        if (handles.length === 0) return {...base, state: "fail"};
        const min = Math.max(1, rule.params?.min ?? 1);
        return {...base, state: countTagged(tagged, handles) >= min ? "pass" : "fail"};
      }
      case "replies_to":
      case "quotes": {
        const state = judgePost(rule, body, post);
        return {...base, state, note: state === "later" ? {code: "afterPost"} : undefined};
      }
      case "link_or_media": {
        const state = judgeLinkOrMedia(rule, body, post);
        return {...base, state, note: state === "later" ? {code: "afterPost"} : undefined};
      }
      case "has_photo": {
        const state = !post ? "later" : (post.photos ?? 0) > 0 ? "pass" : "fail";
        return {...base, state, note: state === "later" ? {code: "afterPost"} : undefined};
      }
      case "engages_author": {
        const state = judgeEngage(rule, post);
        return {...base, state, note: state === "later" ? {code: "afterPost"} : undefined};
      }
      /* 톤·비방은 기계가 못 본다. 광고주가 초안 검수에서 판정하고, 승인하면 거기서 끝난다 */
      case "manual":
        return {...base, state: "later", note: {code: "manual"}};
      case "retention":
        return {...base, state: "later", note: {code: "retention"}};
      default:
        /* 기준이 안 적힌 규칙. 추측해서 거부하지 않는다 */
        return {...base, state: "later", note: {code: "unspecified"}};
    }
  });
}


/* ─────────────────────────── briefHash ───────────────────────────
 * 요청사항을 잠그는 값이다. 예치할 때 이 해시가 컨트랙트에 들어가고,
 * 사전승인 어테스테이션의 첫 워드도 이 값이어야 한다 (PROTOCOL.md §5.4).
 *
 * 그래서 지어낼 수 없다. 규칙이 한 글자만 달라도 해시가 달라져야
 * "나중에 조건을 바꿔 지급을 거부할 수 없다"는 말이 성립한다.
 *
 * 직렬화 방식은 어테스터와 한 글자도 다르면 안 된다. 바꾸면 기존
 * 캠페인의 사전승인이 전부 깨진다.
 *   `${kind}:${text}` 를 id 오름차순으로 줄바꿈으로 잇는다.
 * ───────────────────────────────────────────────────────────────── */

export function canonicalBrief(rules: BriefRule[]) {
  return rules
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((r) => `${r.kind}:${r.text}`)
    .join("\n");
}

/** 0x + 64자리. 그대로 bytes32로 쓴다 */
export function computeBriefHash(rules: BriefRule[]) {
  return keccak256(toHex(canonicalBrief(rules)));
}

/** 화면에 줄여서 보여줄 때 */
export function shortBrief(hash: string) {
  return hash.length > 14 ? `${hash.slice(0, 10)}…${hash.slice(-6)}` : hash;
}
