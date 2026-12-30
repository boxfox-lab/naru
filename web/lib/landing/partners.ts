import {isRetiredTerm} from "@/lib/chain";
import {missionPhase, missionWindow} from "@/lib/core/mission";
import {campaignEnd} from "@/lib/core/seasonStats";
import type {Campaign} from "@/lib/core/types";
import {CASHBACKBAKE_CAMPAIGN, pageShowsTerm, partnerPage, partnerPageEnd} from "@/lib/core/partnerPages";
import {MISSIONS_HREF} from "./campaigns";

/**
 * 메인에 세우는 파트너 캠페인 (Figma rRQvOFm2bxZYIk7uQwTa7v · SECTION 12, 2026-12-03).
 *
 * 파트너 캠페인도 NARU 지갑이 예치해서 체인에는 파트너별 프로젝트 레코드가 없다. 어느 캠페인이 어느 파트너 것인지는
 * 여기 적고, 카드는 그 파트너 페이지(`/<key>` — `lib/core/partnerPages.ts`, 12-03)로 보낸다.
 * 숫자는 전부 체인 값이다 — 여기서는 캠페인 번호와 이름 · 로고만 정한다.
 *
 * 로고는 각 팀 X 프로필 이미지다(`public/partners/`). Mergit 은 사용 허락을 받았다(12-02).
 */
export type PartnerKey = "cashbackbake" | "giwabets" | "mulle" | "flizy" | "numen" | "vorda" | "hodlerstation" | "mergit" | "ammora";

export interface PartnerSpec {
  key: PartnerKey;
  name: string;
  logo: string;
  /** 메인 카드에 세울 캠페인. 없으면 로고 줄에만 선다 */
  campaign?: number;
  /** 한 항목짜리 카드(1회 보상 · 남은 건수)로 그린다 — NARU 데일리 안의 Mergit 바운티 */
  item?: true;
  /**
   * 카드의 참여 인원. 비우면 체인 메타의 `seats` 다 — 메타는 가장 큰 항목의 건수라, 한 사람이 여러 번 받는 항목이 있으면
   * 사람 수보다 커진다(GiwaBets 라운드 베팅 9,000건 = 1,000명 × 9). 메타는 못 고쳐서 여기서 덮는다
   */
  seats?: number;
}

/** 순서가 카드 순서다 — 같은 상태(진행 중 · 공개 예정) 안에서의 순서. 첫 카드가 큰 카드가 되지만, 진행 중인 캠페인이 먼저 서도록 `partnerCampaigns` 가 다시 늘어놓는다 */
export const PARTNERS: readonly PartnerSpec[] = [
  /* 로고는 X 프로필 이미지로, 공동 캠페인 공지 영상에도 쓴 것이다 */
  {key: "giwabets", name: "GiwaBets", logo: "/partners/giwabets.png", campaign: 1_000_031, seats: 1_000},
  {key: "mulle", name: "Mulle", logo: "/partners/mulle.png", campaign: 1_000_032},
  /* 예치 전에는 로고도 보이지 않는다 */
  ...(CASHBACKBAKE_CAMPAIGN === undefined ? [] : [{key: "cashbackbake" as const, name: "Cashback Bake", logo: "/partners/cashbackbake.png", campaign: CASHBACKBAKE_CAMPAIGN, seats: 300} satisfies PartnerSpec]),
  {key: "flizy", name: "Flizy", logo: "/partners/flizy.png", campaign: 1_000_030},
  {key: "numen", name: "Numen Cash", logo: "/partners/numen.png", campaign: 1_000_029},
  {key: "vorda", name: "Vorda", logo: "/partners/vorda.png", campaign: 1_000_028},
  {key: "hodlerstation", name: "HodlerStation", logo: "/partners/hodlerstation.png", campaign: 1_000_026},
  {key: "mergit", name: "Mergit", logo: "/partners/mergit.png", campaign: 1_000_025, item: true},
  {key: "ammora", name: "Ammora", logo: "/partners/ammora.png"},
];

export const GIWA_LOGO = "/partners/giwa.png";

export interface PartnerCampaign {
  spec: PartnerSpec;
  href: string;
  /** 하나라도 열려 있으면 open, 전부 공개 전이면 scheduled */
  phase: "open" | "scheduled";
  /** 가장 이른 공개 시각(초). 공개 시각이 없는 항목만 있으면 null */
  opensAt: number | null;
  /** 끝나는 시각(ms) — 항목 마감이 모두 있으면 그중 가장 늦은 것, 아니면 캠페인 마감 */
  endsAt: number;
  missions: number;
  /** 항목 예산 합 (토큰 단위) */
  rewards: number;
  /** 아직 줄 수 있는 것 — 항목 예산 − 쓴 것의 합 (토큰 단위) */
  left: number;
  seats: number;
  /** 못 셌으면 undefined */
  joined: number | undefined;
  /** 첫 항목의 1회 보상 · 남은 건수 · 1인 횟수 — 한 항목짜리 카드(Mergit)가 쓴다 */
  unitPrice: number;
  units: number;
  perPerson: number;
  token: string;
}

/**
 * 진행 중인 캠페인을 앞에 세운다 — 공개 전(링크 없음) 카드가 큰 자리를 차지해 열린 캠페인이 작은 카드로 밀리지 않게.
 * 각 묶음 안의 순서(`PARTNERS`)는 그대로다.
 */
export function runningFirst<T extends {phase: "open" | "scheduled"}>(list: T[]): T[] {
  return [...list.filter((p) => p.phase === "open"), ...list.filter((p) => p.phase !== "open")];
}

/**
 * 진행 중이거나 공개 전인 파트너 캠페인. 진행 중인 것이 앞이다(`runningFirst`). `list` 는 예치가 끝난 미션 캠페인이다(`liveMissionCampaigns`).
 * 내린 항목 · 끝난 항목은 세지 않는다. 셀 항목이 없으면 그 파트너는 빠진다
 */
export function partnerCampaigns(list: Campaign[], nowSec = Math.floor(Date.now() / 1000)): PartnerCampaign[] {
  const out: PartnerCampaign[] = [];
  for (const spec of PARTNERS) {
    if (spec.campaign === undefined) continue;
    const c = list.find((x) => x.onchainId === spec.campaign);
    if (!c) continue;
    const page = partnerPage(spec.key);
    const alive = c.terms.filter((t, i) => {
      if (!t.mission || isRetiredTerm(spec.campaign!, i, nowSec)) return false;
      /* 캠페인 안의 어느 항목이 이 파트너 것인지는 파트너 페이지 정의 하나로 정한다 — 카드 숫자와 도착 페이지가 어긋나지 않게 */
      if (page && !pageShowsTerm(page, spec.campaign!, i)) return false;
      /* 다 지급한 항목은 /naru 에서 "소진" 이다 — 메인에 진행 중으로 세우지 않는다 */
      if (t.budget - t.spent < t.unitPrice) return false;
      return missionPhase(t.mission, nowSec) !== "ended";
    });
    /* 열린 항목이 있으면 그것만 센다(나중에 열릴 주간 항목은 /naru 에도 아직 없다). 전부 공개 전일 때만 공개 전 항목을 센다 */
    const openTerms = alive.filter((t) => missionPhase(t.mission!, nowSec) === "open");
    const open = openTerms.length > 0;
    const terms = open ? openTerms : alive;
    if (terms.length === 0) continue;
    const windows = terms.map((t) => missionWindow(t.mission!));
    const opens = windows.map((w) => w.opensAt).filter((v): v is number => v !== null);
    const closes = windows.map((w) => w.closesAt);
    const first = terms[0];
    out.push({
      spec,
      href: partnerPage(spec.key) ? `/${spec.key}` : `${MISSIONS_HREF}#c${c.onchainId}`,
      phase: open ? "open" : "scheduled",
      opensAt: opens.length > 0 ? Math.min(...opens) : null,
      endsAt: closes.every((v): v is number => v !== null) ? Math.max(...closes) * 1000 : page ? partnerPageEnd(page, c) : campaignEnd(c),
      missions: terms.length,
      rewards: terms.reduce((n, t) => n + t.budget, 0),
      left: terms.reduce((n, t) => n + Math.max(0, t.budget - t.spent), 0),
      seats: spec.seats ?? c.seats,
      joined: c.joined,
      unitPrice: first.unitPrice,
      /* 남은 건수 — 예산 − 쓴 것 */
      units: terms.reduce((n, t) => n + (t.unitPrice > 0 ? Math.floor((t.budget - t.spent) / t.unitPrice) : 0), 0),
      perPerson: first.perPerson,
      token: c.token,
    });
  }
  return runningFirst(out);
}
