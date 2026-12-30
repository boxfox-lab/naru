import {isRetiredTerm} from "@/lib/chain";
import {dailyKey, missionPhase, missionWindow, referralGroup, roomLeft} from "@/lib/core/mission";
import type {Campaign, Term} from "@/lib/core/types";
import type {MissionStatusResponse} from "@/remotes";

/**
 * 미션 하나의 상태 — 카드 칩 · 목록 나누기(할 수 있음 / 끝냈거나 닫힘) · 모달이 같이 쓴다 (SCREENS-MISSION.md §3).
 * 화면이 따로 계산하면 카드는 "잠김" 인데 모달은 열려 있는 식으로 갈린다.
 *
 * 체인 값만 쓴다(`/api/mission/status`). 로그인 전이면 받은 건수를 모르므로 열려 있다고 본다 —
 * 그 사람에게 잠긴 미션(게시 유지 · 초대)만 잠김으로 둔다.
 */
export type MissionState =
  | {kind: "open"}
  | {kind: "progress"; n: number; max: number}
  | {kind: "invited"; n: number}
  | {kind: "locked"; why: "keep_source" | "need_x"}
  | {kind: "wait"; at: number}
  | {kind: "done"; n: number; max: number}
  | {kind: "exhausted"}
  /** 공개 기간(`closesAt`)이 지났다 — 주간 미션 */
  | {kind: "ended"}
  /** 매일 체크인 — 오늘 했나. 다 채웠으면 `done` */
  | {kind: "daily"; today: boolean; n: number; max: number}
  /** 연속 출석 보너스 — 다음 보너스까지 쌓인 날. 못 읽었으면 `count` 가 null */
  | {kind: "streak"; count: number | null; days: number};

export interface MissionRef {
  campaign: Campaign;
  term: Term;
  termId: number;
  /** 하나로 묶은 초대 항목들 (상한 10 + 무제한) */
  group: number[];
}

/** 화면에 그릴 미션 — 같은 기준의 초대 항목은 첫 항목 하나로 묶는다 (#15) */
export function missionRefs(c: Campaign, now = Date.now()): MissionRef[] {
  const out: MissionRef[] = [];
  c.terms.forEach((term, termId) => {
    if (!term.mission) return;
    /* 내린 항목 — 다른 캠페인으로 옮겼다 (`RETIRED_TERMS`) */
    if (c.onchainId !== undefined && isRetiredTerm(c.onchainId, termId, now / 1000)) return;
    /* 공개 전 미션은 어디에도 세우지 않는다 — 목록 · 진척 · 개수 모두 이 목록에서 나온다 (2026-10-29 사용자 결정: 완전히 숨김) */
    if (missionPhase(term.mission, now / 1000) === "scheduled") return;
    if (term.mission.template !== "referral") return out.push({campaign: c, term, termId, group: [termId]});
    const group = referralGroup(c.terms, term.mission.params.source as number);
    if (group[0] === termId) out.push({campaign: c, term, termId, group});
  });
  return out;
}

/**
 * 섹션으로 세울 미션 캠페인 — 지금 보이는 미션이 하나라도 있는 것만.
 * 미션이 전부 공개 전인 캠페인(시작일 전에 예치해 둔 파트너 공동 미션)을 세우면 카드 없는 빈 섹션에 마감 · 예산 칩만 뜬다.
 * 공개 전에는 완전히 숨긴다는 결정(2026-10-29)을 캠페인 단위로도 지킨다.
 */
export function visibleMissionCampaigns(open: Campaign[], now = Date.now()): Campaign[] {
  return open.filter((c) => c.terms.some((t) => t.mission) && missionRefs(c, now).length > 0);
}

/**
 * 아직 열린 미션이 없는 파트너 페이지에 보여 줄 다음 공개 시각과 그 캠페인의 마감(초).
 * 날짜만 준다 — 공개 전 미션의 이름과 내용은 계속 숨긴다. 앞으로 열릴 것이 없으면 null
 */
export function nextOpening(open: Campaign[], now = Date.now()): {opensAt: number; closesAt: number | null} | null {
  let next: {opensAt: number; closesAt: number | null} | null = null;
  for (const c of open) {
    const windows = c.terms.flatMap((t, termId) =>
      t.mission && missionPhase(t.mission, now / 1000) === "scheduled" && !(c.onchainId !== undefined && isRetiredTerm(c.onchainId, termId, now / 1000)) ? [missionWindow(t.mission)] : [],
    );
    const opens = windows.flatMap((w) => (w.opensAt !== null ? [w.opensAt] : []));
    if (opens.length === 0) continue;
    const opensAt = Math.min(...opens);
    if (next && next.opensAt <= opensAt) continue;
    const closes = windows.map((w) => w.closesAt);
    next = {opensAt, closesAt: closes.some((v) => v === null) ? null : Math.max(...(closes as number[]))};
  }
  return next;
}

/**
 * 화면이 미션을 거를 때 쓸 시각(밀리초). 보통은 지금이다.
 * 페이지를 만든 뒤에 열린 미션이 있으면 그 미션은 내용이 빠진 채 실려 있다(`hideScheduled`). 이때는 만든 시각으로 봐서
 * 새 페이지를 받을 때까지 공개 전으로 둔다 — 제목 없는 미션이나 문항 없는 퀴즈가 보이지 않는다
 */
export function pageClock(open: Campaign[], builtAt: number, now = Date.now()): number {
  const stale = open.some((c) =>
    c.terms.some((t) => {
      const at = t.mission ? missionWindow(t.mission).opensAt : null;
      return at !== null && at > builtAt && at * 1000 <= now;
    }),
  );
  /* 보는 사람의 시계가 느려도 서버가 이미 연 것은 연다 */
  return stale ? builtAt * 1000 : Math.max(now, builtAt * 1000);
}

/**
 * 정적 페이지를 다시 만들기까지의 초. 보통 30초, 그 안에 열릴 미션이 있으면 여는 시각 직후에 만료시킨다.
 * 만드는 사이에 열린 미션이 있으면 내용이 빠졌을 수 있어 바로 다시 만든다
 */
export function pageRevalidate(open: Campaign[], builtAt: number, now = Date.now()): number {
  if (pageClock(open, builtAt, now) < now) return 1;
  const waits = open.flatMap((c) =>
    c.terms.flatMap((t) => {
      const at = t.mission ? missionWindow(t.mission).opensAt : null;
      return at !== null && at * 1000 > now ? [Math.ceil(at - now / 1000)] : [];
    }),
  );
  return Math.max(1, Math.min(30, ...waits));
}

/**
 * 여는 시각을 알리는 페이지를 다시 불러오기까지 기다릴 시간(밀리초). 안 불러올 때는 null.
 * 정적 페이지라 연 직후 한 번은 이전 화면이 올 수 있어 몇 번 되풀이한다. `tries` 는 이미 다시 부른 횟수
 */
export function reopenDelay(opensAt: number, tries: number, now = Date.now()): number | null {
  const left = opensAt * 1000 - now;
  /* 타이머는 24.8일을 넘기면 바로 터진다 */
  if (left > 2_000_000_000 || tries >= 6) return null;
  return left > 0 ? left + 1_000 : tries === 0 ? 1_000 : 8_000;
}

/** 공개 · 마감 날짜 (한국 시간) — `1월 6일(수) 10시` · `Wed, Jan 6, 10:00`. 시각은 `withTime` 일 때만 */
export function kstDateLabel(sec: number, locale: string, withTime = false): string {
  const d = new Date(sec * 1000 + 9 * 3_600_000);
  const [month, day, week, h, m] = [d.getUTCMonth(), d.getUTCDate(), d.getUTCDay(), d.getUTCHours(), d.getUTCMinutes()];
  if (locale === "ko") return `${month + 1}월 ${day}일(${"일월화수목금토"[week]})${withTime ? ` ${h}시${m ? ` ${m}분` : ""}` : ""}`;
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[week]}, ${months[month]} ${day}${withTime ? `, ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` : ""}`;
}

export const missionKey = (r: {campaign: Campaign; termId: number}) => `${r.campaign.onchainId}-${r.termId}`;

export function missionState(ref: MissionRef, status: MissionStatusResponse | null, xHandle: string | null, now = Date.now()): MissionState {
  const {campaign, term, termId, group} = ref;
  const mission = term.mission!;
  const members = group.map((i) => campaign.terms[i]);
  const exhausted = members.every((t) => t.budget - t.spent < t.unitPrice);
  const mine = status?.session ? status.campaigns?.[campaign.onchainId!] : undefined;

  if (missionPhase(mission, now / 1000) === "ended") {
    const got = group.reduce((sum, i) => sum + (mine?.claimed[i] ?? 0), 0);
    return got > 0 ? {kind: "done", n: got, max: term.perPerson} : {kind: "ended"};
  }

  if (mission.template === "referral") {
    if (status?.session && !xHandle) return {kind: "locked", why: "need_x"};
    if (exhausted) return {kind: "exhausted"};
    const n = group.reduce((sum, i) => sum + (mine?.claimed[i] ?? 0), 0);
    return n > 0 ? {kind: "invited", n} : {kind: "open"};
  }

  const claimed = mine?.claimed[termId] ?? null;
  /* 상한 0 은 무제한이다 — `>=` 로 재면 0 이 언제나 "다 받음" 이 된다 */
  if (claimed !== null && roomLeft(term.perPerson, claimed) === 0) return {kind: "done", n: claimed, max: term.perPerson};
  if (exhausted) return {kind: "exhausted"};

  if (mission.template === "daily_checkin") {
    /* 로그인 전에는 오늘 했는지 모른다 — 칩 없이 열린 카드 */
    if (!status?.session || claimed === null) return {kind: "open"};
    const days = mine?.daily?.[termId];
    /* 날짜를 못 읽었으면(색인기) 모른다고 둔다 — 했다고 단정하면 오늘 못 누른다 */
    /*
     * 날짜는 색인기(30초 늦다)에서, 받은 건수는 행동 직후 체인에서 온다. 건수가 날짜 수보다 많으면 색인기가 아직 못 본
     * 한 번이 있다는 뜻이고, 그건 방금(오늘) 받은 것이다 — 받자마자 "아직 안 함" 이 남던 것을 막는다 (2026-11-02 점검)
     */
    const today = days ? days.includes(dailyKey(now)) || claimed > days.length : false;
    return {kind: "daily", today, n: claimed, max: term.perPerson};
  }
  if (mission.template === "daily_streak") {
    if (!status?.session || claimed === null) return {kind: "open"};
    const days = Number(mission.params.days);
    return {kind: "streak", count: mine?.streak?.[termId]?.count ?? null, days};
  }
  if (mission.template === "keep_post") {
    if (!status?.session) return {kind: "locked", why: "keep_source"};
    const at = mine?.keepAvailableAt[termId] ?? null;
    if (at === null) return {kind: "locked", why: "keep_source"};
    if (at * 1000 > now) return {kind: "wait", at};
  }
  if (term.perPerson > 1 && claimed) return {kind: "progress", n: claimed, max: term.perPerson};
  return {kind: "open"};
}

/** "끝냈거나 닫힌 미션" 쪽에 갈 상태 — 지금 누를 게 없는 것 */
export const isSettled = (s: MissionState) => s.kind === "done" || s.kind === "exhausted" || s.kind === "wait" || s.kind === "ended";

/** 남은 자리 — 묶인 항목을 합친다 */
export function slotsLeft(ref: MissionRef): number {
  return ref.group.reduce((sum, i) => {
    const t = ref.campaign.terms[i];
    return sum + Math.max(0, Math.floor((t.budget - t.spent) / t.unitPrice));
  }, 0);
}

export function daysUntil(at: number, now = Date.now()) {
  return Math.max(0, Math.ceil((at * 1000 - now) / 86_400_000));
}

/** 시즌 이름에서 프로젝트 이름을 뗀다 — 머리에 프로젝트가 이미 있어 "NARU · NARU 시즌 1" 이 된다 */
/**
 * 화면에 쓸 시즌 이름. 우리 캠페인은 사전의 번역을 쓰고(`seasonLabel`), 그 밖에는 체인 원문을 쓰되
 * 화면이 영어인데 한글이면 빈 문자열을 준다 — 영어 화면에 한국어가 섞이지 않게 (2026-11-02 점검)
 */
export function seasonLabel(c: {title: string; onchainId?: number}, project: string, locale: string, labels: Record<number, string>): string {
  const own = c.onchainId !== undefined ? labels[c.onchainId] : undefined;
  if (own) return own;
  const name = seasonName(c.title, project);
  return locale === "ko" || !/[\u3131-\uD79D]/.test(name) ? name : "";
}

export function seasonName(title: string, project: string) {
  const rest = title.startsWith(project) ? title.slice(project.length).replace(/^[\s·:\-—]+/, "") : "";
  return rest || title;
}

/** 이 미션에서 받은 건수 — 묶인 초대 항목을 합친다. 로그인 전이거나 못 읽었으면 0 */
export function earnedUnits(ref: MissionRef, status: MissionStatusResponse | null): number {
  const mine = status?.session ? status.campaigns?.[ref.campaign.onchainId!] : undefined;
  if (!mine) return 0;
  return ref.group.reduce((sum, i) => sum + (mine.claimed[i] ?? 0), 0);
}

/**
 * 카드 순서 (MISSION-GAPS.md §6 결정 4 · 2026-10-28).
 *
 * 프로젝트가 정한 순서(항목 순서)를 기본으로 둔다. 매일 체크인만 자리를 옮긴다:
 * - 이미 뭔가 받은 사람(다시 온 사람) → 매일 체크인을 맨 앞에. 다시 올 이유가 그것이다
 * - 처음 온 사람 → 보상이 가장 큰 미션을 맨 앞에, 매일 체크인은 맨 앞에 두지 않는다
 */
export function orderForVisitor(refs: MissionRef[], status: MissionStatusResponse | null): MissionRef[] {
  /* 연속 보너스는 체크인 옆에 붙어 다닌다 */
  const isDaily = (r: MissionRef) => r.term.mission?.template === "daily_checkin" || r.term.mission?.template === "daily_streak";
  const daily = refs.filter(isDaily);
  const rest = refs.filter((r) => !isDaily(r));
  const returning = refs.some((r) => earnedUnits(r, status) > 0);
  if (returning) return [...daily, ...rest];
  if (rest.length === 0) return daily;
  const top = rest.reduce((best, r) => (r.term.unitPrice > best.term.unitPrice ? r : best), rest[0]);
  return [top, ...rest.filter((r) => r !== top), ...daily];
}

/**
 * 마감 시각 표시 — 한국 시간. 일주일 안이면 요일 · 시각("일 23:59"), 그보다 멀면 날짜("11/30").
 * 주간 미션은 한국 시간 월~일이라 화면도 한국 시간으로 쓴다 (`closesLead` 가 그렇게 밝힌다)
 */
export function kstClosesLabel(closesAtSec: number, locale: string, now = Date.now()): string {
  const far = closesAtSec * 1000 - now > 6 * 86_400_000;
  const opts: Intl.DateTimeFormatOptions = far
    ? {timeZone: "Asia/Seoul", month: "numeric", day: "numeric"}
    : {timeZone: "Asia/Seoul", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false};
  return new Intl.DateTimeFormat(locale, opts).format(new Date(closesAtSec * 1000));
}
