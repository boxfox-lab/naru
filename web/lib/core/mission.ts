import {chainText} from "./partnerPages";
import {keccak256, toHex} from "viem";
import {evmChain} from "../chain/evmChains";
import type {Mission, MissionTemplateId, Term} from "./types";

/**
 * 미션 항목의 해시 — 항목마다 체인의 `Term.briefHash` 에 들어간다 (PROJECT-PAGES.md §3.2).
 *
 * 옛 `computeBriefHash` 는 `kind:text` 만 해시해서, 기계 판정 기준(`check`)과 입력값
 * (`params`)이 해시 밖에 있었다. 미션은 태그 명단 같은 입력값이 판정을 정하므로
 * **통째로** 넣는다 — 그래야 "명단을 나중에 바꿔 지급을 거부" 를 못 한다.
 *
 * ⚠️ 직렬화가 한 글자만 달라도 해시가 달라지고, 그 캠페인은 영영 판정되지 않는다.
 * 바꿀 거면 접두사(`naru.mission.v1`)를 올려 새 판으로 만든다.
 */
export function missionHash(mission: Mission): `0x${string}` {
  return keccak256(toHex(`naru.mission.v1\n${stableJson(mission)}`));
}

/**
 * 캠페인 단위 해시(`rulesHash`)에 넣을 값 — 예치 시점 항목들의 `missionHash` 를 이은 것.
 *
 * 나중에 `addTerm` 한 항목은 이 값에 못 들어간다 (컨트랙트가 `rulesHash` 를 못 바꾼다).
 * 그래서 판정은 항상 **항목 해시**로 한다. 이 값은 "예치할 때 무엇이 있었나" 의 기록이다.
 */
export function missionsRootHash(missions: Mission[]): `0x${string}` {
  return keccak256(toHex(`naru.missions.v1\n${missions.map(missionHash).join("\n")}`));
}

/**
 * 키를 정렬한 JSON. 객체의 `undefined` 는 빠진다 (JSON.stringify 와 같다).
 *
 * ⚠️ 예치 때(브라우저)와 지급 때(서버, EAS 에서 `JSON.parse` 한 값)가 같은 문자열을
 * 내야 한다. 그 왕복에서 모양이 바뀌는 값은 **받지 않는다** — 빈 칸 있는 배열,
 * `Date`, 함수, 유한하지 않은 수. 받으면 해시가 갈려 그 항목은 영영 판정되지 않는다.
 */
export function stableJson(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("stableJson: non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${Array.from(value, (v) => stableJson(v === undefined ? null : v)).join(",")}]`;
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  throw new Error(`stableJson: unsupported value (${typeof value})`);
}

/** 판정기가 있는 템플릿. 여기 없는 템플릿은 예치도 지급도 안 된다 */
export const MISSION_TEMPLATES: readonly MissionTemplateId[] = [
  "tweet",
  "join",
  "referral",
  "keep_post",
  "telegram_join",
  "onchain_tx",
  "manual",
  "hold",
  "delegated_account",
  "partner_connect",
  "quiz",
  "farcaster",
  "discord_join",
  "daily_checkin",
  "daily_streak",
];

/** 연결 여부를 물을 수 있는 파트너 — 서버의 조회 설정(`lib/server/partnerConnect.ts`)과 같은 이름표를 쓴다 */
export const CONNECT_PARTNERS = ["cashbackbake"] as const;
export type ConnectPartner = (typeof CONNECT_PARTNERS)[number];

/** 매일 체크인 1인 상한(= 일수)의 범위 — 캠페인 기간(7~90일)과 같다 */
export const DAILY_DAYS = {min: 1, max: 90};
/** 연속 출석 보너스의 연속 일수 범위 */
export const STREAK_DAYS = {min: 2, max: 30};
/** 하루 최대 인원의 상한. 0 은 제한 없음 */
export const DAILY_CAP_MAX = 1_000_000;

/** 매일 체크인의 하루 — 한국 시간 0시에 바뀐다 (`YYYYMMDD`). 근거 열쇠 · 하루 인원 셈 · 화면 달력이 같이 쓴다 */
export function dailyKey(ms: number): string {
  return new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10).replace(/-/g, "");
}

/** `dailyKey` 하루 앞 · 뒤로 — 하루를 86,400초로 친다 (한국 시간에는 서머타임이 없다) */
export function shiftDay(day: string, delta: number): string {
  const ms = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8)));
  return new Date(ms + delta * 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
}

/**
 * 연속 일수 — `last` 부터 거꾸로 체크인한 날이 몇 날 이어지나. `checked(day)` 는 그날 체크인했는가.
 * `max` 까지만 센다 (체인을 묻는 횟수를 묶는다)
 */
export async function streakLength(last: string, checked: (day: string) => Promise<boolean>, max: number): Promise<number> {
  let n = 0;
  while (n < max && (await checked(shiftDay(last, -n)))) n++;
  return n;
}

/**
 * 방금 적립한 오늘 체크인은 체인에 묻지 않고 "했다" 로 친다. 적립 직후 읽으면 노드가 한 블록 늦어 "안 했다" 가 나오고,
 * 그러면 연속이 0 이 된다 — 2026-11 내내 보너스가 거의 안 나간 원인이다
 */
export const trustToday =
  (today: string, checked: (day: string) => Promise<boolean>) =>
  (day: string): Promise<boolean> =>
    day === today ? Promise.resolve(true) : checked(day);

/**
 * 오늘 연속 보너스를 줄 차례인가. 오늘 포함 `days` 일을 다 체크인했고, 직전 `days - 1` 일 안에 보너스를 받은 적이 없어야 한다 —
 * 그래서 연속 `days` 일마다 한 번이다 (7일 연속이면 7일째 · 14일째 …)
 */
export async function streakDue(
  today: string,
  days: number,
  checked: (day: string) => Promise<boolean>,
  bonused: (day: string) => Promise<boolean>,
): Promise<boolean> {
  if ((await streakLength(today, checked, days)) < days) return false;
  for (let i = 1; i < days; i++) if (await bonused(shiftDay(today, -i))) return false;
  return true;
}

/**
 * 화면에 보일 진척 — 오늘 했으면 오늘까지, 아직이면 어제까지 이어진 연속. 보너스를 받은 뒤엔 다시 0 부터 센다.
 * `run` 은 이어진 날 수, `lastBonusAgo` 는 그 연속 안에서 마지막 보너스가 며칠 전이었나(없으면 null)
 */
export function streakProgress(run: number, lastBonusAgo: number | null, days: number): {count: number; left: number} {
  const since = lastBonusAgo === null ? run : Math.min(run, lastBonusAgo);
  const count = since % days;
  return {count, left: days - count};
}

/** 날짜 목록으로 낸 연속 진척 — 색인기가 준 체크인 · 보너스 날짜로 RPC 없이 센다 (`/api/mission/status`) */
export function streakFromDays(
  checkedDays: Iterable<string>,
  bonusDays: Iterable<string>,
  days: number,
  today: string,
): {run: number; count: number; left: number; checkedToday: boolean} {
  const checked = new Set(checkedDays);
  const bonus = new Set(bonusDays);
  const checkedToday = checked.has(today);
  const last = checkedToday ? today : shiftDay(today, -1);
  let run = 0;
  while (run < days && checked.has(shiftDay(last, -run))) run++;
  let lastBonusAgo: number | null = null;
  for (let i = 0; i < run; i++) {
    if (bonus.has(shiftDay(last, -i))) {
      lastBonusAgo = i;
      break;
    }
  }
  return {run, checkedToday, ...streakProgress(run, lastBonusAgo, days)};
}

export const FARCASTER_ACTIONS = ["follow", "recast", "reply"] as const;

/** 퀴즈 문항 수 · 문항 길이 상한 */
export const QUIZ_LIMITS = {questions: 5, length: 200};

const LOWER_ADDRESS = /^0x[0-9a-f]{40}$/;
const POSITIVE_INT = /^[1-9]\d{0,77}$/;
const EVENT_SIG = /^[A-Za-z_][A-Za-z0-9_]*\([A-Za-z0-9_,\[\]() ]*\)$/;
/** 위임 컨트랙트 목록(`delegates`) 길이 상한 — 지금 Leviosa 는 현재 하나 · 옛 둘이다 */
export const DELEGATES_MAX = 8;
const ZERO_ADDRESS = `0x${"0".repeat(40)}`;
/** 소문자 주소 1~`DELEGATES_MAX` 개, 겹침 없음. 0 주소는 위임 대상이 될 수 없어 거른다 */
export const delegatesOk = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length >= 1 &&
  v.length <= DELEGATES_MAX &&
  v.every((a) => typeof a === "string" && LOWER_ADDRESS.test(a) && a !== ZERO_ADDRESS) &&
  new Set(v).size === v.length;

/** 할 일 문장의 길이 상한 — 체인 메타에 실린다 */
export const MANUAL_TASK_MAX = 280;

/** 게시물을 근거로 판정하는 템플릿 — `/api/payout` 이 받는다 */
export const POST_TEMPLATES: readonly MissionTemplateId[] = ["tweet", "keep_post"];

/** 게시 유지 기간의 범위(일). 길면 시즌이 끝나 청구 기한(마감 + 유예)을 넘긴다 */
export const KEEP_DAYS = {min: 1, max: 30};

/* ─────────────────────── 공개 기간 (2026-10-29) ─────────────────────── */

/**
 * 미션의 공개 기간 — 모든 템플릿에 붙일 수 있는 선택 칸 `opensAt` · `closesAt`(unix 초).
 *
 * 주간 미션을 미리 한꺼번에 `addTerm` 으로 붙여 두고 그 주에만 열기 위한 것이다 (MISSIONS.md §개편 · 주간 새 미션).
 * params 라 `missionHash` 에 들어가 체인에 고정된다 — 나중에 기간을 바꿔 지급을 거부할 수 없다.
 * ⚠️ 체인 메타(EAS)는 공개라 문항 · 주제는 누구나 읽을 수 있다. 화면에서 숨기는 것이지 비밀이 아니다.
 */
export interface MissionWindow {
  opensAt: number | null;
  closesAt: number | null;
}

export function missionWindow(m: Pick<Mission, "params">): MissionWindow {
  const num = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
  return {opensAt: num(m.params?.opensAt), closesAt: num(m.params?.closesAt)};
}

export const hasWindow = (m: Pick<Mission, "params">) => {
  const w = missionWindow(m);
  return w.opensAt !== null || w.closesAt !== null;
};

/** 지금 이 미션은 — 공개 전(`scheduled`) · 열림 · 닫힘(`ended`). 화면과 서버가 같이 쓴다 */
export type MissionPhase = "scheduled" | "open" | "ended";

export function missionPhase(m: Pick<Mission, "params">, nowSec: number): MissionPhase {
  const {opensAt, closesAt} = missionWindow(m);
  if (opensAt !== null && nowSec < opensAt) return "scheduled";
  if (closesAt !== null && nowSec > closesAt) return "ended";
  return "open";
}

/** 지급을 막을 이유 — 공개 전이면 `not_open`, 닫혔으면 `mission_closed`. 열려 있으면 null */
export function windowUnpayable(m: Pick<Mission, "params">, nowSec: number): "not_open" | "mission_closed" | null {
  const phase = missionPhase(m, nowSec);
  return phase === "scheduled" ? "not_open" : phase === "ended" ? "mission_closed" : null;
}

/**
 * 게시물이 기간 안에 쓰였나 — 기간이 있는 트윗 미션은 **글 작성 시각**도 기간 안이어야 한다.
 * 지난주에 써 둔 글을 이번 주 미션에 내지 못하게. 작성 시각을 모르면(`null`) 기간이 있는 미션은 받지 않는다
 */
export function postInWindow(m: Pick<Mission, "params">, createdAtSec: number | null): "ok" | "too_early" | "too_late" | "unknown" {
  const {opensAt, closesAt} = missionWindow(m);
  if (opensAt === null && closesAt === null) return "ok";
  if (createdAtSec === null) return "unknown";
  if (opensAt !== null && createdAtSec < opensAt) return "too_early";
  if (closesAt !== null && createdAtSec > closesAt) return "too_late";
  return "ok";
}

/**
 * 우리 쪽 관측 장애로 트윗 지급이 전부 멈췄던 구간(unix 초). 이 사이에 닫힌 미션은 유저가 제때 청구할 길이 없었다.
 *
 * 2026-12-19 00:36 KST ~ 12-21 16:46 KST — X syndication 403 (예비 경로 배포 06c7321 로 복구). `payUntil` 은 늦은 지급을 받는 끝이다
 */
export const POST_OUTAGES: readonly {from: number; to: number; payUntil: number}[] = [
  {from: Date.UTC(2026, 11, 18, 15, 36) / 1000, to: Date.UTC(2026, 11, 21, 7, 46) / 1000, payUntil: Date.UTC(2027, 0, 3, 14, 59, 59) / 1000},
];

/**
 * 장애 때문에 못 받은 글을 마감 뒤에 줘도 되나 (`/api/mission/late-post`).
 * 장애 중에 닫힌 트윗 미션 · 장애 중에 쓰고 마감 전에 올린 글만 — 마감 뒤에 쓴 글이나 장애 전에 청구할 수 있던 글은 안 된다
 */
export function latePostAllowed(m: Pick<Mission, "template" | "params">, createdAtSec: number | null, nowSec: number): boolean {
  const {closesAt} = missionWindow(m);
  if (m.template !== "tweet" || closesAt === null || createdAtSec === null || nowSec <= closesAt) return false;
  if (postInWindow(m, createdAtSec) !== "ok") return false;
  return POST_OUTAGES.some((o) => closesAt >= o.from && closesAt <= o.to && createdAtSec >= o.from && nowSec <= o.payUntil);
}

/**
 * 미션 설명(`topic`) — 체인 메타에 실리고 번역하지 않는다. 판정에는 안 쓴다.
 * 트윗은 이번 주 주제, tx 미션은 "어디서 무엇을 하라" 는 안내다 (파트너 공동 미션 · Vorda 2026-12)
 */
export const TOPIC_MAX = 200;
export const TOPIC_TEMPLATES: readonly MissionTemplateId[] = ["tweet", "onchain_tx", "delegated_account", "partner_connect"];

/**
 * 미션의 이름(`title`). 한 캠페인에 tx 미션이 둘 이상이면 카드가 모두 「온체인에서 써 보기」로 같아 고를 수 없다 —
 * "Vorda 에서 첫 거래" · "Vorda 에서 토큰 발행" 처럼 이름을 붙인다. 체인 메타에 실리고 번역하지 않는다.
 * X 글 · 퀴즈도 한 캠페인에 둘이면 같은 이름이 된다 — Vorda 2회차(2026-11-30)의 소개 글 · 내 토큰 자랑 글
 */
export const TITLE_MAX = 40;
export const TITLE_TEMPLATES: readonly MissionTemplateId[] = ["tweet", "onchain_tx", "quiz", "delegated_account", "partner_connect"];

/** 미션이 스스로 단 이름. 없으면 null — 화면은 템플릿 이름(`t.project.template`)을 쓴다 */
/** `locale` 을 주면 체인에 한 언어로만 적힌 제목을 그 언어로 바꾼다 (`chainText`) */
export function missionTitle(m: Pick<Mission, "template" | "params">, locale?: string): string | null {
  const title = m.params?.title;
  if (!TITLE_TEMPLATES.includes(m.template) || typeof title !== "string" || !title.trim()) return null;
  return locale ? chainText(title.trim(), locale) : title.trim();
}

/**
 * 트윗 미션의 본문 후보 (`texts`) — 우리가 써 둔 문장을 작성 창에 미리 채운다. 참여자가 창작할 부담을 없앤다.
 * 후보를 여러 개 두는 이유: 같은 문장을 여러 명이 그대로 올리면 X 가 중복 · 스팸으로 볼 수 있다.
 * 사람마다 다른 후보가 먼저 나오게 고르고(`draftTextIndex`), 모달에서 다음 후보로 바꿀 수 있다
 */
export const DRAFT_TEXTS = {max: 3, length: 220};
/** X 한 글의 글자 수 상한. 초안(본문 + 코드 + 태그 + 초대자 + #ad + 인용 링크)이 이걸 넘으면 예치 전에 막는다 */
export const TWEET_MAX = 280;
/** 초안 길이를 잴 때 초대자 자리에 넣는 가장 긴 핸들 (X 핸들은 15자까지) */
const LONGEST_INVITER = "x".repeat(15);

/**
 * 본문 후보가 체인에 없는 트윗 미션의 기본 본문 — 소개 트윗(#1000024 항목 1)처럼 `texts` 기능 전에 예치된 미션.
 * 이게 없으면 작성 창에 코드 · 태그만 열려 유저가 본문을 지어내야 했다 (2026-10-29, Carrot 의 초대 트윗처럼 문장째 채운다).
 * 판정은 태그 · 코드만 보므로 본문은 판정 밖이다 — 체인 메타가 아니라 여기 둬도 된다.
 * 유저 계정에 올라가는 트윗이라 영어로 쓴다(사용자 결정). Gemini 가 쓴 후보를 골랐다. 수익 · 보상 약속은 넣지 않는다
 */
export const DEFAULT_TWEET_TEXTS: readonly string[] = [
  "Grabbed my NARU member number on GIWA testnet. Run through the missions with me to start earning NPT points:",
  "Testing out the daily check-ins and quizzes on NARU (GIWA testnet). Come join the Crew and stack NPT points with me \u26f5",
  "Just locked in my spot in the NARU Crew on GIWA testnet. Come test the missions and earn NPT points with me \u26f5",
];

/** 인용 · 답글처럼 대상 글이 정해진 미션 — 기본 본문을 넣지 않는다(대상에 대한 말이어야 한다) */
const TARGETED_CHECKS = new Set(["quotes", "replies_to", "engages_author"]);

export function draftTexts(mission: Pick<Mission, "params"> & Partial<Pick<Mission, "template" | "rules">>): string[] {
  const texts = mission.params?.texts;
  const own = Array.isArray(texts) ? texts.filter((t): t is string => typeof t === "string" && !!t.trim()) : [];
  if (own.length > 0) return own;
  const plainTweet = mission.template === "tweet" && !(mission.rules ?? []).some((r) => TARGETED_CHECKS.has(r.check ?? ""));
  return plainTweet ? [...DEFAULT_TWEET_TEXTS] : [];
}

/** X 가 세는 길이 — 링크는 몇 자든 23. 본문은 영어라 글자 수 그대로 친다 */
const X_LIMIT = 280;
const X_LINK = 23;

/**
 * 이 사람에게 먼저 보일 후보 — 사람 · 미션마다 고정이다. 열 때마다 바뀌면 "아까 그 문장" 을 못 찾는다.
 * 씨앗은 핸들이나 지갑 주소. 같은 사람이 두 미션에서 같은 번호만 받지 않게 미션 해시를 섞는다
 */
export function draftTextIndex(mission: Mission, seed: string): number {
  const all = draftTexts(mission);
  const n = all.length;
  if (n <= 1) return 0;
  /*
   * 트윗은 영어로 한다(2026-10-29 사용자 결정). #1000024 주간 트윗은 체인에 한국어 2 · 영어 1 로 고정돼 있어
   * 무작위로 고르면 셋 중 둘이 한국어로 열린다 — 영어 후보가 있으면 그것을 먼저. 나머지는 "다른 문구" 로 고른다
   */
  const english = all.findIndex((t) => !/[\u3131-\uD79D]/.test(t));
  if (english >= 0 && all.some((t) => /[\u3131-\uD79D]/.test(t))) return english;
  const key = `${seed.toLowerCase()}|${missionHash(mission)}`;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % n;
}

/** 이번 주(한국 시간 월요일 0시 ~ 일요일 23:59:59)의 기간. `weekOffset` 1 은 다음 주 */
export function kstWeekWindow(nowMs: number, weekOffset = 0): {opensAt: number; closesAt: number} {
  const KST = 9 * 3_600_000;
  const local = new Date(nowMs + KST);
  const dow = (local.getUTCDay() + 6) % 7; // 월 0 … 일 6
  const mondayLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dow + weekOffset * 7);
  const opensAt = Math.floor((mondayLocal - KST) / 1000);
  return {opensAt, closesAt: opensAt + 7 * 86_400 - 1};
}

function windowProblem(params: Mission["params"]): string | null {
  for (const k of ["opensAt", "closesAt"] as const) {
    const v = params[k];
    if (v !== undefined && (typeof v !== "number" || !Number.isSafeInteger(v) || v <= 0)) return `${k} must be unix seconds`;
  }
  const {opensAt, closesAt} = params as {opensAt?: number; closesAt?: number};
  if (opensAt !== undefined && closesAt !== undefined && opensAt >= closesAt) return "opensAt must be before closesAt";
  return null;
}

export function isMissionCampaign(terms: Pick<Term, "mission">[]): boolean {
  return terms.some((t) => !!t.mission);
}

/**
 * 게시물 하나로 청구하는 화면(캠페인 상세 · 초안 검수)이 쓰는 항목.
 *
 * 옛 캠페인은 첫 `post` 항목이다. 미션 캠페인은 **첫 트윗 미션**이다 — 참여 보상 · 게시 유지도
 * 종류가 `post` 라서, 종류로 고르면 참여 보상 항목으로 게시물을 청구하게 된다.
 */
export function firstPostTermId(
  terms: Pick<Term, "mission" | "kind">[],
  /** 내린 항목(`RETIRED_TERMS`)은 건너뛴다 — 지급이 `mission_closed` 로 막혀 있다 */
  retired: (termId: number) => boolean = () => false,
): number {
  return isMissionCampaign(terms)
    ? terms.findIndex((t, i) => t.mission?.template === "tweet" && !retired(i))
    : terms.findIndex((t, i) => t.kind === "post" && !retired(i));
}

/**
 * 예치 전에 막을 것. 하나라도 걸리면 그 캠페인은 돈이 묶이기만 하고 안 나간다.
 *
 * - 미션 캠페인은 **모든** 항목이 미션이어야 한다. 섞으면 미션이 아닌 항목이
 *   캠페인 해시(이제 `missionsRootHash`)로 판정되는데, 그 해시는 규칙 해시가 아니다
 * - 판정기가 없는 템플릿
 * - 사전승인: `/api/approve` 는 아직 캠페인 단위 해시로 승인을 낸다. 항목 해시가
 *   항목마다 다르면 승인이 컨트랙트 대조(`_verifyPreApproval`)를 못 넘는다
 */
export function missionTermsProblem(
  terms: Pick<Term, "mission" | "requirePreApproval" | "perPerson">[],
): string | null {
  if (!isMissionCampaign(terms)) return null;
  for (const [i, t] of terms.entries()) {
    if (!t.mission) return `term ${i}: mission campaigns need a mission on every term`;
    if (t.requirePreApproval) return `term ${i}: pre-approval is not supported on mission terms yet`;
    const problem = missionProblem(t.mission);
    if (problem) return `term ${i}: ${problem}`;
    const cross = crossTermProblem(terms, i);
    if (cross) return `term ${i}: ${cross}`;
  }
  return null;
}

/**
 * 항목끼리 맞물리는 조건. 예치 뒤에는 못 고치므로 여기서 막는다.
 *
 * - `join` 은 1인 1회
 * - `keep_post` 의 `source` 는 이 캠페인의 **트윗 미션**이고 1인 1회여야 한다.
 *   여러 번이면 유지 보너스가 어느 글 것인지 갈린다
 * - `referral` 의 `source` 는 트윗 미션이거나, 트윗을 기준으로 한 `keep_post` 다 ("친구가 7일 남기면").
 *   어느 쪽이든 1인 1회라 피초대자 한 명이 초대자를 두 번 세지 않는다
 * - `referral` 의 1인 상한은 **0(무제한)도 된다** — 초대할 수 있는 친구 수를 막지 않는다 (MISSIONS.md M5)
 */
function crossTermProblem(terms: Pick<Term, "mission" | "perPerson">[], i: number): string | null {
  const m = terms[i].mission!;
  if (["join", "telegram_join", "discord_join", "hold", "delegated_account", "partner_connect", "quiz", "farcaster"].includes(m.template) && terms[i].perPerson !== 1) return `${m.template} is once per person`;
  /* 위임 계정 미션의 근거 열쇠는 `delegated:<지갑>` 하나다 — 항목이 둘이면 앞의 것을 받은 지갑이 뒤의 것을 `work_used` 로 못 받는다. 보상만 걸리고 못 받는 항목을 예치 전에 막는다 */
  if (m.template === "delegated_account" && terms.some((t, j) => j < i && t.mission?.template === "delegated_account")) return "a campaign takes at most one delegated_account mission";
  /* 파트너 연결도 같다 — 근거 열쇠가 파트너 · X 계정으로만 정해진다 (`connectEvidence`) */
  if (m.template === "partner_connect" && terms.some((t, j) => j < i && t.mission?.template === "partner_connect" && t.mission.params.partner === m.params.partner)) return "a campaign takes at most one partner_connect mission per partner";
  /* 상한 0(무제한)이면 하루 한 번이 마감까지 이어져 예산을 혼자 다 가져갈 수 있다 — 일수로 묶는다 */
  if (m.template === "daily_checkin" && (terms[i].perPerson < DAILY_DAYS.min || terms[i].perPerson > DAILY_DAYS.max)) return `daily_checkin perPerson must be ${DAILY_DAYS.min}..${DAILY_DAYS.max} (days)`;
  /*
   * 기간이 있는 미션은 다른 미션의 기준이 될 수 없다. 기준이 닫히면 게시 유지 · 초대 · 연속 보너스가 영영 못 받거나,
   * 기간 밖에서 기준을 다시 세는 일이 생긴다. 주간 미션은 그 주에 끝나는 한 건짜리로 둔다
   */
  if (typeof m.params.source === "number" && terms[m.params.source]?.mission && hasWindow(terms[m.params.source].mission!)) {
    return "source cannot be a scheduled mission";
  }
  /*
   * 값 단위 tx 미션(`ev:` 열쇠)과 tx 해시 미션(`tx:` 열쇠)이 같은 컨트랙트 · 이벤트를 보면 한 tx 가 두 미션에서 모두 지급된다 (열쇠가 달라 서로 안 막는다).
   * 의도한 조합이 아니면 막는다. 이벤트가 다른 미션 · 값 칸 번호가 다른 `ev:` 미션끼리는 같은 tx 를 다른 일로 셀 수 있어 막지 않는다 (MISSIONS.md 인정된 한계)
   */
  if (m.template === "onchain_tx" && m.params.distinctTopic !== undefined) {
    const chainOf = (x: Mission) => (x.params.chain === undefined ? 91342 : x.params.chain);
    const evOf = (x: Mission) => (typeof x.params.event === "string" ? x.params.event.replace(/\s+/g, "") : "");
    const clash = terms.some((t, j) => {
      const o = t.mission;
      return j !== i && o?.template === "onchain_tx" && o.params.distinctTopic === undefined && chainOf(o) === chainOf(m) && String(o.params.to) === String(m.params.to) && (evOf(o) === "" || evOf(o) === evOf(m));
    });
    if (clash) return "a distinctTopic tx mission and a plain tx mission cannot watch the same contract and event: one tx would pay both";
  }
  if (m.template === "daily_streak") {
    const src = m.params.source;
    if (typeof src !== "number" || src === i || terms[src]?.mission?.template !== "daily_checkin") return "source must be a daily_checkin mission";
    if (terms[i].perPerson < 1) return "daily_streak needs a per-person cap";
  }
  if (m.template === "referral" || m.template === "keep_post") {
    const src = m.params.source;
    if (typeof src !== "number" || src === i) return "source must point at another term";
    const source = terms[src];
    const tpl = source?.mission?.template;
    const ok = tpl === "tweet" || (m.template === "referral" && tpl === "keep_post" && !crossTermProblem(terms, src));
    if (!ok) return m.template === "referral" ? "source must be a tweet or keep_post mission" : "source must be a tweet mission";
    if (source.perPerson !== 1) return "source must be once per person";
    if (m.template === "keep_post" && terms[i].perPerson !== 1) return "keep_post is once per person";
    /* 유지 보너스는 글 열쇠(`post:`)로 원래 지급을 찾는데 `xOnchain` 글은 X 계정 열쇠로 남는다 — 영영 못 받는 항목을 막는다 */
    if (m.template === "keep_post" && terms[src].mission!.params.xOnchain === true) return "keep_post cannot follow an xOnchain tweet mission";
  }
  return null;
}

/** 1인 상한 0 은 무제한이다 (컨트랙트 `maxUnitsPerInfluencer`). 남은 건수 — 무제한이면 Infinity */
export function roomLeft(perPerson: number, claimed: number): number {
  return perPerson === 0 ? Infinity : Math.max(0, perPerson - claimed);
}

/**
 * 같은 기준을 보는 초대 항목들. 상한이 체인에 고정돼 있어 상한을 풀려면 같은 단가의 무제한 항목을
 * **더 붙인다** (#15: 상한 10 → 무제한). 지급은 앞 항목부터 채우고, 화면은 하나로 묶어 보여 준다.
 */
export function referralGroup(terms: {mission?: Mission}[], source: number): number[] {
  return terms.flatMap((t, i) => (t.mission?.template === "referral" && t.mission.params.source === source ? [i] : []));
}

/**
 * 참여 · 초대 보상은 **확인된 사람**에게만 준다 — 모집 방식이 평판(X 연결 + 조건)이어야 한다.
 * 아무나(Open) 받으면 지갑만 새로 만들어 참여 보상을 털어 간다. 예치 뒤 못 바꾸므로 여기서 막는다.
 */
export function missionAccessProblem(access: string, terms: Pick<Term, "mission">[]): string | null {
  /* 매일 체크인도 — 지갑만 바꿔 매일 받아 가는 것을 X 연결이 막는다 */
  const gated = terms.some((t) => ["join", "referral", "telegram_join", "discord_join", "daily_checkin", "daily_streak", "partner_connect"].includes(t.mission?.template ?? ""));
  return gated && access !== "reputation" ? "join, referral, telegram and partner_connect missions need reputation access" : null;
}

const HANDLE = /^@[A-Za-z0-9_]{1,15}$/;
/** 기계가 통과·탈락을 가르는 규칙. 이게 하나도 없으면 아무 글이나 돈이 나간다 */
const MACHINE_MUST = new Set(["mentions_any", "code_in_head", "ad_disclosure", "vegan_mention", "replies_to", "quotes", "engages_author", "link_or_media", "has_photo"]);
export const ENGAGE_KINDS = ["quote", "reply"] as const;
/** `link_or_media` 링크 앞부분 — 소문자 호스트 + `/` 로 시작하는 경로 */
export const LINK_PREFIX = {max: 5, chars: 100, shape: /^(?!www\.)[a-z0-9-]+(?:\.[a-z0-9-]+)+\/[a-z0-9._~\-/]*$/} as const;

/**
 * 미션 하나가 판정할 수 있는 모양인가. 예치 전에도, 지급 때(`termVerified`)도 본다.
 *
 * 예치 뒤에는 고칠 수 없다. 그래서 여기서 걸러야 할 것은 두 종류다:
 * - **영영 통과 못 하는 것** — 돈이 마감까지 묶인다 (빈 명단, 명단보다 큰 `min`)
 * - **아무거나 통과하는 것** — 기계 판정 규칙이 없거나, 코드 규칙인데 코드가 없다.
 *   미션 항목은 사전승인이 없어서 사람이 걸러 줄 자리도 없다
 */
export function missionProblem(mission: Mission): string | null {
  if (!mission || typeof mission !== "object") return "mission is not an object";
  if (!MISSION_TEMPLATES.includes(mission.template)) return `no judge for template "${mission.template}"`;
  if (!mission.params || typeof mission.params !== "object" || Array.isArray(mission.params)) return "params must be an object";
  if (!Array.isArray(mission.rules)) return "rules must be an array";
  try {
    stableJson(mission);
  } catch (err) {
    return (err as Error).message;
  }
  const win = windowProblem(mission.params);
  if (win) return win;
  if (mission.params.xOnchain !== undefined && (mission.params.xOnchain !== true || mission.template !== "tweet")) return "xOnchain is true, for tweet missions";
  if (mission.params.texts !== undefined) {
    if (mission.template !== "tweet") return "texts are for tweet missions";
    const texts = mission.params.texts;
    if (!Array.isArray(texts) || texts.length < 1 || texts.length > DRAFT_TEXTS.max) return `texts needs 1..${DRAFT_TEXTS.max} lines`;
    if (!texts.every((t) => typeof t === "string" && t.trim() && t.length <= DRAFT_TEXTS.length)) return `each text is 1..${DRAFT_TEXTS.length} chars`;
    /* 코드는 본문 다음 줄이라 "앞 세 줄" 안에 들어가야 한다 — 본문이 두 줄을 넘으면 코드 규칙에서 떨어진다 */
    if (texts.some((t) => (t as string).trim().split("\n").length > 2)) return "each text is up to 2 lines (the code must stay in the first 3)";
    for (let i = 0; i < texts.length; i++) {
      if ([...tweetDraft(mission, LONGEST_INVITER, null, i)].length > TWEET_MAX) return `text ${i + 1}: the draft would exceed ${TWEET_MAX} chars`;
    }
  }
  if (mission.params.topic !== undefined) {
    if (!TOPIC_TEMPLATES.includes(mission.template)) return "topic is for tweet, onchain_tx, delegated_account and partner_connect missions";
    const topic = mission.params.topic;
    if (typeof topic !== "string" || !topic.trim() || topic.length > TOPIC_MAX) return `topic is 1..${TOPIC_MAX} chars`;
  }
  if (mission.params.title !== undefined) {
    if (!TITLE_TEMPLATES.includes(mission.template)) return "title is for tweet, onchain_tx, delegated_account, partner_connect and quiz missions";
    const title = mission.params.title;
    if (typeof title !== "string" || !title.trim() || title.length > TITLE_MAX) return `title is 1..${TITLE_MAX} chars`;
  }
  /* 게시물이 아닌 미션은 규칙 문장이 없다 — 판정 근거가 체인(참여 · 지급 기록)이다 */
  if (mission.template !== "tweet") {
    if (mission.rules.length > 0) return `${mission.template} takes no rules`;
    if (mission.template === "referral" || mission.template === "keep_post") {
      /* 지급 때도 이 함수를 지난다 (`termVerified`). 기준이 숫자가 아니면 판정 자리가 없다 */
      if (!Number.isSafeInteger(mission.params.source) || (mission.params.source as number) < 0) return "source must be a term index";
    }
    if (mission.template === "telegram_join") {
      const chat = mission.params.chat;
      if (typeof chat !== "string" || !/^(@[A-Za-z0-9_]{5,32}|-\d{5,20})$/.test(chat)) return "telegram_join needs chat (@group or numeric id)";
      const url = mission.params.url;
      if (url !== undefined && (typeof url !== "string" || !/^https:\/\/t\.me\/[A-Za-z0-9_+/-]+$/.test(url))) return "telegram_join url must be a t.me link";
    }
    if (mission.template === "onchain_tx") {
      /* 대소문자가 섞이면 같은 주소가 다른 해시가 된다 — 소문자만 받는다. 이벤트를 남긴 주소가 참여자인 미션(`actorEmitter`)은 대상이 사람마다 달라 `to` 가 없다 */
      const byEmitter = mission.params.actorEmitter !== undefined;
      if (byEmitter ? mission.params.to !== undefined : !LOWER_ADDRESS.test(String(mission.params.to))) return byEmitter ? "onchain_tx actorEmitter takes no to" : "onchain_tx needs to (lowercase address)";
      if (!Number.isSafeInteger(mission.params.since) || (mission.params.since as number) <= 0) return "onchain_tx needs since (unix seconds)";
      if (!evmChain(mission.params.chain)) return "onchain_tx chain is not supported";
      const ev = mission.params.event;
      if (ev !== undefined && (typeof ev !== "string" || !EVENT_SIG.test(ev))) return "onchain_tx event must look like Name(type,type)";
      const {spendToken, spendRaw} = mission.params;
      if ((spendToken === undefined) !== (spendRaw === undefined)) return "onchain_tx spendToken and spendRaw go together";
      if (spendToken !== undefined && (!LOWER_ADDRESS.test(String(spendToken)) || !POSITIVE_INT.test(String(spendRaw)))) return "onchain_tx spend needs a token and a positive raw amount";
      const sl = mission.params.spendLabel;
      if (sl !== undefined && (typeof sl !== "string" || sl.length > 60)) return "onchain_tx spendLabel is up to 60 chars";
      const {actorTopic, topicIs} = mission.params;
      /* 이벤트 인자로 판정하는 칸은 이벤트가 있어야 뜻이 있다 */
      if ((actorTopic !== undefined || topicIs !== undefined) && ev === undefined) return "onchain_tx actorTopic/topicIs need event";
      if (actorTopic !== undefined && (actorTopic !== 1 && actorTopic !== 2 && actorTopic !== 3)) return "onchain_tx actorTopic is 1, 2 or 3";
      /* 보낸 주소를 안 보는 대신 "누가 이 이벤트를 남기게 했나" 를 고정해야 한다 — 없으면 자기 바운티를 자기가 승인해 받는다 */
      if (actorTopic !== undefined && topicIs === undefined) return "onchain_tx actorTopic needs topicIs";
      /* 보낸 양은 참여자가 보낸 Transfer 로 센다 — 받는 쪽 미션에선 뜻이 없다 */
      if (actorTopic !== undefined && spendToken !== undefined) return "onchain_tx actorTopic cannot take spendToken";
      if (topicIs !== undefined) {
        /* "번호:주소" 목록 — params 는 평평한 값만 싣는다 */
        const pairs = Array.isArray(topicIs) ? topicIs.map((s) => String(s).split(":")) : [];
        const dup = new Set(pairs.map(([i]) => i)).size !== pairs.length;
        /* 주소를 `|` 로 이으면 그중 하나면 된다 (검증자가 여럿인 컨트랙트) — 다섯 개까지, 겹치면 안 된다 */
        const badAddrs = (a: unknown) => {
          const list = String(a ?? "").split("|");
          return list.length > 5 || new Set(list).size !== list.length || list.some((x) => !LOWER_ADDRESS.test(x));
        };
        if (pairs.length === 0 || dup || pairs.some(([i, a, rest]) => rest !== undefined || !/^[123]$/.test(i) || badAddrs(a) || Number(i) === actorTopic))
          return "onchain_tx topicIs is a list of \"<topic 1-3, not the actor>:<lowercase address>\"";
      }
      /*
       * 이벤트를 남긴 주소가 참여자 — 보낸 주소는 릴레이어라 안 본다. 계정 코드 확인(`delegates`) 없이는 아무 컨트랙트나 가짜 이벤트를 낼 수 있어 같이 있어야 한다.
       * - 값 단위(`distinctTopic` · `distinctActor`)와는 같이 못 쓴다: 그 열쇠(`ev:…`)는 대상 컨트랙트(`to`)를 열쇠에 넣는데 이 미션엔 `to` 가 없고,
       *   판정이 `tx:<해시>:<지갑>` 열쇠를 안 쓰게 된다
       * - GIWA 에서만 쓴다: tx 블록 시점의 계정 코드(`getCode` + 블록 번호)가 과거 상태를 주는 노드여야 하고, 그걸 GIWA 에서만 확인했다
       */
      const {actorEmitter, delegates} = mission.params;
      if (actorEmitter !== undefined || delegates !== undefined) {
        if (
          actorEmitter !== true ||
          ev === undefined ||
          !delegatesOk(delegates) ||
          (mission.params.chain !== undefined && mission.params.chain !== 91342) ||
          actorTopic !== undefined ||
          topicIs !== undefined ||
          spendToken !== undefined ||
          mission.params.actorCall !== undefined ||
          mission.params.actorNotCall !== undefined ||
          mission.params.distinctTopic !== undefined ||
          mission.params.distinctActor !== undefined
        )
          return `onchain_tx actorEmitter is true with event and delegates (1..${DELEGATES_MAX} distinct lowercase non-zero addresses) on GIWA (chain 91342), and no to/actorTopic/topicIs/actorCall/actorNotCall/spendToken/distinctTopic/distinctActor`;
      }
      const ac = mission.params.actorCall;
      if (ac !== undefined) {
        /* 사람이 안 적힌 이벤트(졸업 등) — 대상의 view 함수가 참여자를 알려 준다. 이벤트 인자 · 보낸 양 판정과 같이 쓰지 않는다 */
        const m = typeof ac === "string" ? /^[A-Za-z_][A-Za-z0-9_]*\((?:uint256|address)\):([123]):\d{1,2}$/.exec(ac) : null;
        if (!m || ev === undefined || actorTopic !== undefined || spendToken !== undefined || mission.params.actorNotCall !== undefined)
          return "onchain_tx actorCall is \"fn(address|uint256):<topic 1-3>:<return word>\", needs event and no actorTopic/spendToken/actorNotCall";
      }
      const anc = mission.params.actorNotCall;
      if (anc !== undefined) {
        /* 받은 사람 ≠ 돈을 건 사람 — 받는 쪽 미션(`actorTopic`)에서만 뜻이 있다. 인자로 쓸 topic 은 참여자 칸이 아니어야 한다 */
        const m = typeof anc === "string" ? /^[A-Za-z_][A-Za-z0-9_]*\(uint256\):([123]):\d{1,2}$/.exec(anc) : null;
        if (!m || actorTopic === undefined || Number(m[1]) === actorTopic) return "onchain_tx actorNotCall is \"fn(uint256):<topic 1-3, not the actor>:<return word>\" and needs actorTopic";
      }
      const dt = mission.params.distinctTopic;
      const da = mission.params.distinctActor;
      /* `topicIs` 가 그 번호를 주소로 고정했는가 — 값 칸 · 참여자 칸이 고정된 칸이면 뜻이 없다 */
      const pinnedBy = (n: unknown) => Array.isArray(topicIs) && topicIs.some((s) => String(s).split(":")[0] === String(n));
      if (da !== undefined && dt === undefined) return "onchain_tx distinctActor needs distinctTopic";
      if (dt !== undefined) {
        /* 일의 단위를 tx 대신 이벤트 인자 하나로 센다 — 근거 열쇠가 그 값에서 나오므로 이벤트와 그 칸이 있어야 한다 (`eventEvidence`) */
        if (dt !== 1 && dt !== 2 && dt !== 3) return "onchain_tx distinctTopic is 1, 2 or 3";
        if (ev === undefined) return "onchain_tx distinctTopic needs event";
        /* 값 칸은 참여자(`actorTopic`)이거나 주소로 고정(`topicIs`)된 칸이면 안 된다 — 값이 늘 하나라 한 번밖에 못 받거나, 단위가 사람이 된다 */
        if (dt === actorTopic) return "onchain_tx distinctTopic cannot be the actorTopic";
        if (pinnedBy(dt)) return "onchain_tx distinctTopic cannot be a topicIs topic";
        /* 참여자를 view 함수로 찾는 미션은 이벤트 하나에 지갑이 여럿일 수 있어 로그와 참여자를 묶을 수 없다 */
        if (ac !== undefined) return "onchain_tx distinctTopic cannot take actorCall";
        /*
         * 센 로그가 청구자 것이어야 한다 — 참여자가 들어 있는 칸을 반드시 받는다. 보낸 사람 규칙만으로는 누구나 부를 수 있는 함수(대리 베팅 ·
         * 정산)가 남긴 남의 로그를 내 지갑으로 받을 수 있다. 칸은 `actorTopic`(받는 쪽 미션) 이거나 `distinctActor`(일반 컨트랙트) 하나다.
         */
        if (actorTopic !== undefined && da !== undefined) return "onchain_tx distinctActor cannot be used with actorTopic (actorTopic already names the participant)";
        if (actorTopic === undefined) {
          if (da !== 1 && da !== 2 && da !== 3) return "onchain_tx distinctTopic needs distinctActor (1, 2 or 3): the indexed argument that holds the participant";
          if (da === dt) return "onchain_tx distinctActor must differ from distinctTopic";
          if (pinnedBy(da)) return "onchain_tx distinctActor cannot be a topicIs topic";
        }
      }
    }
    if (mission.template === "hold") {
      if (!evmChain(mission.params.chain) || mission.params.chain === undefined) return "hold needs a supported chain";
      if (!LOWER_ADDRESS.test(String(mission.params.token))) return "hold needs token (lowercase address)";
      if (!POSITIVE_INT.test(String(mission.params.minRaw))) return "hold needs minRaw (positive integer string)";
      if (mission.params.label !== undefined && (typeof mission.params.label !== "string" || mission.params.label.length > 60)) return "hold label is up to 60 chars";
    }
    if (mission.template === "delegated_account") {
      if (!evmChain(mission.params.chain) || mission.params.chain === undefined) return "delegated_account needs a supported chain";
      if (!delegatesOk(mission.params.delegates)) return `delegated_account needs delegates (1..${DELEGATES_MAX} distinct lowercase addresses)`;
      if (mission.params.label !== undefined && (typeof mission.params.label !== "string" || mission.params.label.length > 60)) return "delegated_account label is up to 60 chars";
    }
    if (mission.template === "partner_connect") {
      if (!(CONNECT_PARTNERS as readonly unknown[]).includes(mission.params.partner)) return `partner_connect needs partner (${CONNECT_PARTNERS.join(", ")})`;
    }
    if (mission.template === "discord_join") {
      if (typeof mission.params.guild !== "string" || !/^\d{15,25}$/.test(mission.params.guild)) return "discord_join needs guild (server id)";
      const url = mission.params.url;
      if (url !== undefined && (typeof url !== "string" || !/^https:\/\/(discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]+$/.test(url))) return "discord_join url must be a discord invite";
    }
    if (mission.template === "farcaster") {
      const {action, fid, cast, label} = mission.params;
      if (!FARCASTER_ACTIONS.includes(action as never)) return "farcaster action must be follow, recast or reply";
      if (!Number.isSafeInteger(fid) || (fid as number) <= 0) return "farcaster needs fid";
      if (action !== "follow" && (typeof cast !== "string" || !/^0x[0-9a-f]{40}$/.test(cast))) return "farcaster recast/reply needs cast (full hash)";
      if (label !== undefined && (typeof label !== "string" || label.length > 120)) return "farcaster label is up to 120 chars";
    }
    if (mission.template === "quiz") {
      const qs = mission.params.questions;
      if (!Array.isArray(qs) || qs.length < 1 || qs.length > QUIZ_LIMITS.questions) return `quiz needs 1..${QUIZ_LIMITS.questions} questions`;
      if (!qs.every((q) => typeof q === "string" && q.trim() && q.length <= QUIZ_LIMITS.length)) return "quiz questions must be non-empty strings";
      if (typeof mission.params.answerHash !== "string" || !/^0x[0-9a-f]{64}$/.test(mission.params.answerHash)) return "quiz needs answerHash";
    }
    if (mission.template === "manual") {
      const task = mission.params.task;
      if (typeof task !== "string" || !task.trim() || task.length > MANUAL_TASK_MAX) return `manual needs task (1..${MANUAL_TASK_MAX} chars)`;
    }
    if (mission.template === "daily_checkin") {
      const cap = mission.params.dailyCap;
      if (cap !== undefined && (!Number.isSafeInteger(cap) || (cap as number) < 0 || (cap as number) > DAILY_CAP_MAX)) return "daily_checkin dailyCap must be 0.." + DAILY_CAP_MAX;
    }
    if (mission.template === "daily_streak") {
      if (!Number.isSafeInteger(mission.params.source) || (mission.params.source as number) < 0) return "source must be a term index";
      const days = mission.params.days;
      if (!Number.isSafeInteger(days) || (days as number) < STREAK_DAYS.min || (days as number) > STREAK_DAYS.max) {
        return `daily_streak days must be ${STREAK_DAYS.min}..${STREAK_DAYS.max}`;
      }
    }
    if (mission.template === "keep_post") {
      const days = mission.params.days;
      if (!Number.isSafeInteger(days) || (days as number) < KEEP_DAYS.min || (days as number) > KEEP_DAYS.max) {
        return `keep_post days must be ${KEEP_DAYS.min}..${KEEP_DAYS.max}`;
      }
    }
    return null;
  }
  if (mission.rules.length === 0) return "a mission needs rules";
  let machine = 0;
  for (const r of mission.rules) {
    if (!r || typeof r.id !== "string" || typeof r.text !== "string") return "rule needs id and text";
    if (r.kind === "must" && r.check && MACHINE_MUST.has(r.check)) machine++;
    if (r.check === "mentions_any") {
      const handles = r.params?.handles;
      if (!Array.isArray(handles) || handles.length === 0) return `rule ${r.id}: mentions_any needs handles`;
      if (!handles.every((h) => typeof h === "string" && HANDLE.test(h))) return `rule ${r.id}: handles must look like @handle`;
      const distinct = new Set(handles.map((h) => h.toLowerCase())).size;
      const min = r.params?.min ?? 1;
      if (!Number.isSafeInteger(min) || min < 1 || min > distinct) return `rule ${r.id}: min must be 1..${distinct}`;
    }
    if (r.check === "replies_to" || r.check === "quotes") {
      /* 대상 글이 없으면 영영 통과 못 한다 — 예산이 마감까지 묶인다 */
      if (typeof r.params?.post !== "string" || !/^\d{1,25}$/.test(r.params.post)) return `rule ${r.id}: ${r.check} needs params.post (X post id)`;
    }
    if (r.check === "engages_author") {
      const p = r.params ?? {};
      if (typeof p.authorId !== "string" || !/^\d{1,25}$/.test(p.authorId)) return `rule ${r.id}: engages_author needs params.authorId (X user id)`;
      if (typeof p.handle !== "string" || !HANDLE.test(p.handle)) return `rule ${r.id}: engages_author needs params.handle (@handle)`;
      const kinds = p.kinds;
      if (!Array.isArray(kinds) || kinds.length === 0 || !kinds.every((k) => (ENGAGE_KINDS as readonly string[]).includes(k)) || new Set(kinds).size !== kinds.length) {
        return `rule ${r.id}: engages_author kinds must be quote and/or reply`;
      }
      /* 기간이 없으면 그 계정의 아무 옛 글이나 인용해 계속 낼 수 있다 — 기간 미션에만 쓴다 */
      if (typeof mission.params.opensAt !== "number" || typeof mission.params.closesAt !== "number") return `rule ${r.id}: engages_author needs opensAt and closesAt`;
    }
    if (r.check === "link_or_media") {
      const links = r.params?.links;
      if (!Array.isArray(links) || links.length === 0 || links.length > LINK_PREFIX.max) return `rule ${r.id}: link_or_media needs 1..${LINK_PREFIX.max} links`;
      /* 스킴 · www 없는 소문자 `호스트/경로` — 판정이 그렇게 비교한다. 다른 모양이면 영영 통과 못 한다 */
      if (!links.every((l) => typeof l === "string" && l.length <= LINK_PREFIX.chars && LINK_PREFIX.shape.test(l))) {
        return `rule ${r.id}: links look like "vorda.io/token/" (lowercase host/path, no scheme or www)`;
      }
    }
    if (r.check === "code_in_head") {
      const code = mission.params.code;
      if (typeof code !== "string" || !code.trim()) return `rule ${r.id}: code_in_head needs params.code`;
    }
  }
  if (machine === 0) return "a mission needs at least one machine-checked must rule";
  return null;
}

/**
 * 미션에서 실제로 요구하는 규칙. **미션은 광고 표기(#ad)를 요구하지 않는다** (2026-10-29 사용자 결정).
 * **수익 약속 금지도 묻지 않는다** (2026-11-03 사용자 결정) — 테스트넷 포인트 미션이라 판정할 이유가 없고 판정 기준만 늘린다.
 *
 * 이미 예치한 미션(#1000024 소개 트윗 · 주간 트윗)의 규칙엔 `ad_disclosure` 가 들어 있고, 규칙은 미션 해시로 체인에
 * 고정돼 못 고친다. 판정은 우리 서버가 하므로 여기서 빼면 다시 예치하지 않고 요구만 없어진다 —
 * 판정(`checkBrief`) · 작성 창 초안(`tweetDraft`) · 모달 규칙 목록이 모두 이 함수를 거친다.
 * 인플루언서 광고 캠페인(미션이 아닌 것)의 표기 규칙은 그대로다.
 */
const UNASKED_IN_MISSIONS = new Set(["ad_disclosure", "no_return_promise"]);

/**
 * 코드를 요구하지 않는 미션의 코드. 이 캠페인(#1000026 NaruPay × HodlerStation 공동 미션)은 소개 트윗이 두 계정을 모두 태그해야 하니
 * 그 자체가 이 캠페인의 표시다 — 코드를 넣게 하면 글이 어색해진다(2026-11-13 사용자 결정). 규칙은 미션 해시로 체인에 고정돼
 * 못 고치므로 판정(`enforcedRules`)과 초안(`tweetDraft`)에서만 뺀다. 다른 미션(NARU-M1 등)은 그대로다.
 */
const CODE_NOT_ASKED = new Set(["NARU-H1"]);

/**
 * 코드 자리에 넣는 보상 표시 문장인가 — `Ad: …`. 글이 이 문장으로 시작해야 하고(`checkRules`), 화면이 「코드」라고 부르지 않게 가른다.
 * 본문 후보의 첫 줄이 이 문장으로 시작하므로 초안(`tweetDraft`)이 코드 줄을 한 번 더 붙이지 않는다
 */
export const isAdLine = (code: string): boolean => /^ad:\s/i.test(code);

function codeNotAsked(mission: Partial<Pick<Mission, "params">>): boolean {
  const code = mission.params?.code;
  return typeof code === "string" && CODE_NOT_ASKED.has(code);
}

export function enforcedRules(mission: Pick<Mission, "rules"> & Partial<Pick<Mission, "params">>): Mission["rules"] {
  const noCode = codeNotAsked(mission);
  return mission.rules.filter((r) => !UNASKED_IN_MISSIONS.has(r.check ?? "") && !(noCode && r.check === "code_in_head"));
}

/** 트윗 초안. 미션이 요구한 것(코드 · 태그 · 광고 표기)과 초대자를 미리 넣는다 */
/**
 * @param invite 내 초대 링크(`narupay.com/<slug>?ref=<내 핸들>`). 넣으면 맨 끝 줄에 붙는다 — 친구가 그 링크로 오면 친구 글에
 *   내 @핸들이 자동으로 붙어 초대 보상으로 이어진다. 인용 · 답글 미션엔 안 붙이고, 붙여서 280 을 넘으면 뺀다
 */
export function tweetDraft(mission: Mission, inviter: string | null, me: string | null, textIndex = 0, invite: string | null = null): string {
  const lines: string[] = [];
  /* 본문 후보가 있으면 맨 앞에 — 코드는 "앞 세 줄 안" 이면 되므로 본문 바로 다음 줄에 둔다 */
  const texts = draftTexts(mission);
  const text = texts.length > 0 ? texts[((textIndex % texts.length) + texts.length) % texts.length].trim() : "";
  if (text) lines.push(text);
  /* 보상 표시 문장은 본문 후보가 이미 담고 있으면 다시 붙이지 않는다 */
  const code = typeof mission.params.code === "string" ? mission.params.code : "";
  const inText = isAdLine(code) && text.toLowerCase().includes(code.toLowerCase());
  if (code && !codeNotAsked(mission) && !inText) lines.push(code);
  const tags: string[] = [];
  for (const r of mission.rules) {
    if (r.check !== "mentions_any") continue;
    const need = Math.max(1, r.params?.min ?? 1);
    tags.push(...(r.params?.handles ?? []).slice(0, need));
  }
  if (inviter && inviter.toLowerCase() !== (me ?? "").toLowerCase()) tags.push(`@${inviter}`);
  if (tags.length > 0) lines.push(tags.join(" "));
  /* 인용 미션 — 글 링크를 붙이면 X 가 인용 카드로 그리고, 판정도 그 링크를 인정한다 (`brief.ts` `quotes`) */
  const quote = mission.rules.find((r) => r.check === "quotes")?.params?.post;
  if (quote) lines.push(`https://x.com/i/status/${quote}`);
  const body = lines.join("\n");
  const targeted = mission.rules.some((r) => TARGETED_CHECKS.has(r.check ?? ""));
  if (!invite || targeted || body.length + 1 + X_LINK > X_LIMIT) return body;
  /*
   * 본문이 있으면 링크를 본문 바로 아래에 — 본문이 "…with me:" 처럼 링크로 이어지는 문장이다. 끝에 두면 콜론 다음이
   * 코드(NARU-M1)가 돼 어색했다. 코드는 세 번째 줄이 되어 "앞 세 줄 안" 규칙(`code_in_head`)을 그대로 지킨다
   */
  if (texts.length > 0) return [lines[0], invite, ...lines.slice(1)].join("\n");
  return `${body}\n${invite}`;
}

/** 작성자 기준 인용 · 답글 미션이면 그 규칙의 대상 — 모달이 "이 계정 글을 인용 · 답글" 안내를 그린다 */
export function engageTarget(mission: Mission): {authorId: string; handle: string; kinds: Array<"quote" | "reply">} | null {
  const p = mission.rules.find((r) => r.check === "engages_author")?.params;
  return p?.authorId && p.handle && p.kinds?.length ? {authorId: p.authorId, handle: p.handle, kinds: p.kinds} : null;
}

/** 답글 미션이면 그 대상 글 id — 작성 창(`intent/post`)에 `in_reply_to` 로 실어 답글로 열게 한다 */
export function replyTarget(mission: Mission): string | null {
  return mission.rules.find((r) => r.check === "replies_to")?.params?.post ?? null;
}


/**
 * 한 번만 할 일의 대상 — 같은 대상이면 시즌(캠페인)이 바뀌어도 다시 주지 않는다 (2026-10-15).
 *
 * 체인은 같은 일을 **캠페인 안에서만** 막는다(`workUsed[campaignId]`). 시즌 2 를 열면 시즌 1 에서
 * 그룹 가입으로 받은 사람이 그 그룹에 그대로 있는 것만으로 또 받는다. 그룹 · 서버 가입은 "새로 한 일" 이
 * 없으므로 대상이 같으면 프로젝트 안에서 한 번이다. 대상이 다르면(새 그룹) 새 일이다.
 * 트윗 · tx · 초대처럼 근거가 매번 새로 생기는 미션은 해당 없다 — null.
 */
export function onceTarget(mission: Mission): string | null {
  if (mission.template === "telegram_join") return `tg:${String(mission.params.chat ?? "")}`;
  if (mission.template === "discord_join") return `dc:${String(mission.params.guild ?? "")}`;
  return null;
}

/**
 * 같은 광고주가 같은 대상으로 연 **다른** 캠페인 번호. 프로젝트 = 광고주 지갑이다(`/app/p/[slug]` 가 그렇게 묶는다).
 * 어느 캠페인이 적립을 셀 수 있는지(v2 인지)는 부르는 쪽이 고른다 — 여기는 체인을 모른다.
 */
export function siblingSeasons(
  campaigns: {onchainId?: number; brandAddress?: string; terms: {mission?: Mission}[]}[],
  self: {id: number; brand: string},
  target: string,
): number[] {
  const brand = self.brand.toLowerCase();
  return campaigns
    .filter(
      (c) =>
        c.onchainId !== undefined &&
        c.onchainId !== self.id &&
        (c.brandAddress ?? "").toLowerCase() === brand &&
        c.terms.some((t) => t.mission && onceTarget(t.mission) === target),
    )
    .map((c) => c.onchainId!);
}
