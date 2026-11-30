import {keccak256, toHex, type Address} from "viem";
import {isV2} from "@/lib/chain";
import type {ChainCampaign} from "@/lib/chain/campaignMeta";
import {readCampaignMetasFor, readUnitsClaimed, readWorkUsed} from "@/lib/chain/onchain";
import {roomLeft, shiftDay, streakDue, streakLength, streakProgress, trustToday} from "@/lib/core/mission";
import type {Mission} from "@/lib/core/types";
import {sources} from "./campaignCache";
import type {PayoutResult} from "./attestor";
import {payMission, termUnpayable, verifiedMission} from "./missions";

/**
 * 연속 출석 보너스 (`daily_streak`) — 체크인을 받는 자리(`/api/mission/daily`)와 진척 조회(`/api/mission/status`)가 같이 쓴다.
 *
 * 연속 일수는 체인이 기억하는 체크인 근거(`daily:<지갑>:<날>` 의 `workUsed`)로 센다 — 서버 DB 가 없다.
 * 보너스 근거 열쇠는 `streak:<지갑>:<날>` 이다.
 */

export const streakKey = (who: string, day: string) => `streak:${who.toLowerCase()}:${day}`;
export const dailyEvidence = (who: string, day: string) => `daily:${who.toLowerCase()}:${day}`;

const used = (campaignId: number, evidence: string) => readWorkUsed(campaignId, keccak256(toHex(evidence)));

export interface StreakTerm {
  termId: number;
  mission: Mission;
  days: number;
}

/** 이 체크인 항목을 기준으로 하는 연속 보너스 항목들 */
export async function streakTermsFor(chain: ChainCampaign, dailyTermId: number): Promise<StreakTerm[]> {
  if (!isV2(chain.id)) return [];
  const metas = await readCampaignMetasFor(chain, sources());
  if (!metas || metas.length === 0) return [];
  const out: StreakTerm[] = [];
  for (let termId = 0; termId < chain.terms.length; termId++) {
    const mission = verifiedMission(chain, metas, termId);
    if (mission?.template !== "daily_streak" || mission.params.source !== dailyTermId) continue;
    out.push({termId, mission, days: Number(mission.params.days)});
  }
  return out;
}

export type StreakOutcome =
  | {status: "paid"; termId: number; days: number; result: PayoutResult}
  | {status: "not_yet"; termId: number; days: number}
  | {status: "skipped"; termId: number; code: string}
  | {status: "failed"; termId: number; code: string};

/**
 * 오늘 체크인이 적립된 직후 부른다. 줄 차례면 보너스를 적립한다.
 * 실패해도 던지지 않는다 — 체크인은 이미 적립됐다. 못 준 보너스는 다음 체크인 때 다시 판정된다
 * (연속이 이어지는 한 "직전 N-1일 안에 보너스 없음" 이 그대로라 다음 날 준다).
 */
export async function payStreaks(chain: ChainCampaign, dailyTermId: number, recipient: Address, today: string): Promise<StreakOutcome[]> {
  const terms = await streakTermsFor(chain, dailyTermId).catch((err) => {
    /* 못 읽으면 이번 체크인엔 보너스를 안 본다 — 조용히 넘어가면 11월처럼 아무도 모른다 */
    console.error("[streak] terms unreadable:", (err as {shortMessage?: string; name?: string}).shortMessage ?? (err as Error).name);
    return [] as StreakTerm[];
  });
  const who = recipient.toLowerCase();
  const outcomes: StreakOutcome[] = [];
  for (const s of terms) {
    const closed = termUnpayable(chain, s.termId, s.mission);
    if (closed) {
      outcomes.push({status: "skipped", termId: s.termId, code: closed});
      continue;
    }
    try {
      /*
       * 오늘 체크인은 방금 적립됐다 — 다시 읽지 않는다(`trustToday`, 2026-11-30: #1000025 에서 받을 17명 · 23건이 안 나갔다).
       * 지난날 체크인 · 보너스 읽기 실패는 던진다 — "안 했다" 로 치면 조용히 안 주고, "안 받았다" 로 치면 두 번 준다
       */
      const due = await streakDue(
        today,
        s.days,
        trustToday(today, (day) => used(chain.id, dailyEvidence(who, day))),
        (day) => used(chain.id, streakKey(who, day)),
      );
      if (!due) {
        outcomes.push({status: "not_yet", termId: s.termId, days: s.days});
        continue;
      }
      const claimed = await readUnitsClaimed(chain.id, s.termId, recipient);
      if (claimed === null) {
        console.error("[streak] cap unreadable — bonus left for the next check-in");
        outcomes.push({status: "skipped", termId: s.termId, code: "cap_unreadable"});
        continue;
      }
      if (roomLeft(chain.terms[s.termId].maxUnits, claimed) === 0) {
        outcomes.push({status: "skipped", termId: s.termId, code: "unit_cap_reached"});
        continue;
      }
      const result = await payMission({chain, termId: s.termId, recipient, mission: s.mission, evidence: streakKey(who, today)});
      outcomes.push({status: "paid", termId: s.termId, days: s.days, result});
    } catch (err) {
      /* viem 메시지 전체에는 유료 RPC 주소(키 포함)가 남는다 — 짧은 메시지만 */
      const e = err as {shortMessage?: string; name?: string};
      console.error("[streak] failed:", e.shortMessage ?? e.name ?? "streak failed");
      outcomes.push({status: "failed", termId: s.termId, code: "streak_failed"});
    }
  }
  return outcomes;
}

/**
 * 화면에 보일 연속 — 오늘 했으면 오늘부터, 아직이면 어제부터 거꾸로. 보너스를 받은 날 뒤로 다시 센다.
 * 읽기에 실패하면 null (진척을 지어내지 않는다).
 */
export async function readStreak(
  chain: ChainCampaign,
  recipient: string,
  days: number,
  today: string,
): Promise<{run: number; count: number; left: number; checkedToday: boolean} | null> {
  const who = recipient.toLowerCase();
  try {
    const checked = (day: string) => used(chain.id, dailyEvidence(who, day));
    const checkedToday = await checked(today);
    const last = checkedToday ? today : shiftDay(today, -1);
    /* 진척은 다음 보너스까지만 보이면 된다 — 연속 일수만큼만 묻는다 */
    const run = await streakLength(last, checked, days);
    let lastBonusAgo: number | null = null;
    for (let i = 0; i < Math.min(run, days); i++) {
      if (await used(chain.id, streakKey(who, shiftDay(last, -i)))) {
        lastBonusAgo = i;
        break;
      }
    }
    return {run, checkedToday, ...streakProgress(run, lastBonusAgo, days)};
  } catch {
    return null;
  }
}
