import {isRetiredTerm} from "@/lib/chain";
import {missionPhase, referralGroup} from "@/lib/core/mission";
import {campaignEnd} from "@/lib/core/seasonStats";
import type {Campaign} from "@/lib/core/types";

/**
 * 랜딩이 보여주는 모집 광고 — **체인에서 읽어 온 것뿐이다.**
 *
 * ⚠️ 예전에는 여기에 캠페인 12건이 손으로 적혀 있었다. 첫 화면의
 * `₩15,430,000 · 12건 · 101명`이 그 합계였고, 어느 것도 실재하지 않았다.
 * 전부 지웠다 (2026-08-05). 지금 이 파일에 남은 건 체인에서 온 `Campaign[]`을
 * 랜딩이 쓰기 좋게 추리는 함수뿐이다 — 숫자를 만들어 내지 않는다 (UX.md §8.1).
 *
 * 목록의 출처는 `/api/campaigns`(→ `listChainCampaigns`)이고, 앱 상태에
 * `fromChain`으로 들어와 있다 (`lib/core/store.ts`).
 */

/** 미션 캠페인(항목에 `mission` 이 달린 것)은 광고가 아니다 — 원화 예산 · "Content post" 카드로 그리면 틀린다 */
export const isMissionCampaign = (c: Campaign): boolean => c.terms.some((t) => !!t.mission);

/**
 * 미션 페이지 주소. 서버의 `HUB_SLUG`(`lib/server/projectPage.ts`)와 같은 값이다 — 서버 모듈을
 * 화면에 끌어오지 않으려고 따로 둔다. 바꾸면 둘 다 고친다
 */
export const MISSIONS_HREF = "/naru";

function live(all: Campaign[]): Campaign[] {
  return all
    .filter((c) => c.fromChain && c.status === "active" && c.funded > 0 && !c.metaMissing)
    /* 어테스터가 우리가 아니면 성과를 채워도 지급을 못 부른다 — 헛일을 권하지 않는다 */
    .filter((c) => !c.foreignAttestor)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** 랜딩에 세울 광고: 예치가 끝났고, 아직 열려 있고, 사람이 읽을 제목이 있는 것. 미션 캠페인은 뺀다 */
export function openCampaigns(all: Campaign[]): Campaign[] {
  return live(all).filter((c) => !isMissionCampaign(c));
}

/** 진행 중인 미션 캠페인 — 랜딩 맨 위 띠가 미션 페이지로 보낸다 */
export function liveMissionCampaigns(all: Campaign[]): Campaign[] {
  return live(all).filter(isMissionCampaign);
}

/**
 * 띠에 세울 숫자. **아직 안 열린 주간 미션은 세지 않는다** — 공개 전에는 완전히 숨긴다(2026-10-29 결정).
 * 내린 항목(`RETIRED_TERMS`)은 남은 NPT 에도, 열린 미션 수에도 넣지 않는다. 초대 단계들은 /naru 처럼 한 장으로 센다
 * (`missionRefs` 와 같은 규칙). 남은 NPT 는 항목 예산 − 쓴 것의 합이다(체인 값, 토큰 단위)
 */
export function missionStats(list: Campaign[], nowSec = Math.floor(Date.now() / 1000)): {left: number; open: number; members: number | undefined} {
  let left = 0, open = 0, members: number | undefined = 0;
  for (const c of list) {
    c.terms.forEach((t, i) => {
      if (c.onchainId !== undefined && isRetiredTerm(c.onchainId, i, nowSec)) return;
      left += Math.max(0, t.budget - t.spent);
      if (!t.mission || missionPhase(t.mission, nowSec) !== "open") return;
      if (t.mission.template === "referral" && referralGroup(c.terms, t.mission.params.source as number)[0] !== i) return;
      open++;
    });
    members = members === undefined || c.joined === undefined ? undefined : members + c.joined;
  }
  return {left, open, members};
}

/** 이 목록에 실제로 예치돼 있는 금액 */
export function totalLocked(list: Campaign[]): number {
  return list.reduce((sum, c) => sum + c.funded, 0);
}

/**
 * 남은 자리 합계.
 *
 * 참여 인원(`joined`)은 체인의 `Joined` 로그를 센 값이다. 못 셌으면 `undefined`라
 * 그 캠페인은 빼고 센다 — 0으로 치면 자리가 다 남은 것처럼 보인다.
 */
export function totalSeats(list: Campaign[]): number {
  return list.reduce((sum, c) => sum + seatsLeft(c), 0);
}

export function seatsLeft(c: Campaign): number {
  if (c.joined === undefined) return 0;
  return Math.max(0, c.seats - c.joined);
}

/** 마감까지 남은 일수 — 체인의 마감에서 잰다 (없으면 개설일 + 모집 기간) */
export function daysLeft(c: Campaign): number {
  return Math.max(0, Math.ceil((campaignEnd(c) - Date.now()) / 86_400_000));
}

/** 화면에 세울 분야 칩 — 실제로 올라와 있는 분야만 만든다 */
export function categoriesOf(list: Campaign[]): string[] {
  const seen: string[] = [];
  for (const c of list) {
    const v = c.eligibility.category;
    if (v && !seen.includes(v)) seen.push(v);
  }
  return seen;
}
