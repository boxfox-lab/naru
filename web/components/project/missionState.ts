import {referralGroup, roomLeft} from "@/lib/core/mission";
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
  | {kind: "exhausted"};

export interface MissionRef {
  campaign: Campaign;
  term: Term;
  termId: number;
  /** 하나로 묶은 초대 항목들 (상한 10 + 무제한) */
  group: number[];
}

/** 화면에 그릴 미션 — 같은 기준의 초대 항목은 첫 항목 하나로 묶는다 (#15) */
export function missionRefs(c: Campaign): MissionRef[] {
  const out: MissionRef[] = [];
  c.terms.forEach((term, termId) => {
    if (!term.mission) return;
    if (term.mission.template !== "referral") return out.push({campaign: c, term, termId, group: [termId]});
    const group = referralGroup(c.terms, term.mission.params.source as number);
    if (group[0] === termId) out.push({campaign: c, term, termId, group});
  });
  return out;
}

export const missionKey = (r: {campaign: Campaign; termId: number}) => `${r.campaign.onchainId}-${r.termId}`;

export function missionState(ref: MissionRef, status: MissionStatusResponse | null, xHandle: string | null, now = Date.now()): MissionState {
  const {campaign, term, termId, group} = ref;
  const mission = term.mission!;
  const members = group.map((i) => campaign.terms[i]);
  const exhausted = members.every((t) => t.budget - t.spent < t.unitPrice);
  const mine = status?.session ? status.campaigns?.[campaign.onchainId!] : undefined;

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
export const isSettled = (s: MissionState) => s.kind === "done" || s.kind === "exhausted" || s.kind === "wait";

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
export function seasonName(title: string, project: string) {
  const rest = title.startsWith(project) ? title.slice(project.length).replace(/^[\s·:\-—]+/, "") : "";
  return rest || title;
}
