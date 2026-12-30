import {isRetiredTerm, RETIRED_CAMPAIGN_IDS} from "@/lib/chain";
import {missionPhase, referralGroup} from "@/lib/core/mission";
import {partnerPageOf} from "@/lib/core/partnerPages";
import {campaignEnd} from "@/lib/core/seasonStats";
import type {Campaign} from "@/lib/core/types";
import {missionStats} from "./campaigns";
import {partnerCampaigns, type PartnerCampaign} from "./partners";

/**
 * 전체 캠페인 페이지(`/campaigns`, Figma rRQvOFm2bxZYIk7uQwTa7v · SECTION 13, 2026-12-03)에 세울 것.
 *
 * NARU 카드는 /naru 가 세우는 것과 같다 — 파트너 페이지로 나눈 캠페인 · 항목(`lib/core/partnerPages.ts`)은 빼고 센다.
 * 파트너 카드는 메인 파트너 구역과 같은 계산(`partnerCampaigns`)을 쓴다. 숫자는 전부 체인 값이다.
 */
export interface NaruCard {
  /** 지금 열린 미션 수 (초대 단계는 한 장으로) */
  missions: number;
  /** 아직 줄 수 있는 NPT (내린 항목 · 파트너 항목 제외) */
  left: number;
  /** 참여 인원 합. 못 셌으면 undefined */
  joined: number | undefined;
  /** 가장 늦게 끝나는 캠페인의 마감(ms) */
  endsAt: number;
  token: string;
}

export interface Directory {
  naru: NaruCard | null;
  live: PartnerCampaign[];
  upcoming: PartnerCampaign[];
  /** 진행 중 캠페인 수 · 남은 NPT · 참여 멤버 — 상단 판 */
  stats: {live: number; left: number; members: number | undefined};
}

/** `missions` 는 예치가 끝난 미션 캠페인(`liveMissionCampaigns`) */
export function campaignDirectory(missions: Campaign[], nowSec: number): Directory {
  const partners = partnerCampaigns(missions, nowSec);
  const live = partners.filter((p) => p.phase === "open");
  const upcoming = partners.filter((p) => p.phase === "scheduled");
  const naru = naruCard(missions, nowSec);
  return {
    naru,
    live,
    upcoming,
    stats: {
      live: live.length + (naru ? 1 : 0),
      left: (naru?.left ?? 0) + live.reduce((n, p) => n + p.left, 0),
      members: missionStats(missions, nowSec).members,
    },
  };
}

function naruCard(missions: Campaign[], nowSec: number): NaruCard | null {
  let count = 0;
  let left = 0;
  let joined: number | undefined = 0;
  const ends: number[] = [];
  let token = "NPT";
  for (const c of missions) {
    const id = c.onchainId;
    if (id === undefined) continue;
    /* 이 캠페인에서 NARU 몫으로 남는 항목 — 파트너 페이지 항목 · 내린 항목은 뺀다 */
    const own = c.terms.map((_, i) => !partnerPageOf(id, i) && !isRetiredTerm(id, i, nowSec));
    if (!c.terms.some((t, i) => own[i] && t.mission)) continue;
    let opened = false;
    c.terms.forEach((t, i) => {
      if (!own[i]) return;
      left += Math.max(0, t.budget - t.spent);
      if (!t.mission || missionPhase(t.mission, nowSec) !== "open") return;
      if (t.mission.template === "referral" && referralGroup(c.terms, t.mission.params.source as number)[0] !== i) return;
      count++;
      opened = true;
    });
    if (!opened) continue;
    ends.push(campaignEnd(c));
    token = c.token;
    joined = joined === undefined || c.joined === undefined ? undefined : joined + c.joined;
  }
  if (count === 0) return null;
  return {missions: count, left, joined, endsAt: Math.max(...ends), token};
}

/**
 * 지난 캠페인 — 끝났거나 닫힌 미션 캠페인. 한 번도 지급하지 않고 내린 것(다시 예치한 Vorda 1차 등)과
 * 운영 점검용(`[QA]`)은 세우지 않는다. 최근 것이 먼저
 */
export function pastCampaigns(all: Campaign[], nowSec: number): Campaign[] {
  return all
    .filter((c) => c.fromChain && !c.metaMissing && !c.foreignAttestor && c.terms.some((t) => t.mission))
    .filter((c) => !c.title.startsWith("[QA]"))
    .filter((c) => {
      const retired = c.onchainId !== undefined && RETIRED_CAMPAIGN_IDS.has(c.onchainId);
      if (retired && c.released === 0 && c.terms.every((t) => t.spent === 0)) return false;
      return retired || c.status !== "active" || campaignEnd(c) < nowSec * 1000;
    })
    .sort((a, b) => b.createdAt - a.createdAt)
    /* v1 → v2 로 옮긴 시즌은 같은 이름이 두 번 나온다 — 최근 것 하나만 */
    .filter((c, i, list) => list.findIndex((x) => x.title === c.title) === i);
}
