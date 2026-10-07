import type {Address, Hex} from "viem";
import {termVerified, type CampaignMeta, type ChainCampaign} from "@/lib/chain/campaignMeta";
import {readCampaignMetasFor, readMembership, readUnitsClaimed} from "@/lib/chain/onchain";
import {taggedHandles} from "@/lib/core/brief";
import {missionHash} from "@/lib/core/mission";
import type {Mission} from "@/lib/core/types";
import {payOnchain, type PayoutResult} from "./attestor";
import {handleOwner} from "./identityIndex";
import {alreadyAttested, findPaidPost} from "./ledger";
import {sources} from "@/lib/server/campaignCache";

/**
 * 게시물이 아닌 미션의 판정기 (PROJECT-PAGES.md §4.2).
 *
 * - `join` — 참여가 체인에 오르면 그 자리에서
 * - `referral` — 피초대자의 기준 트윗이 지급되면, 그 글에 태그된 첫 참여자에게
 * - `keep_post` — 기준 트윗을 받고 N일 뒤, 같은 글이 살아 있으면 (게시물 청구 입구에서)
 *
 * 판정의 근거는 전부 체인이다 — 참여 기록 · 지급 기록 · 신원(핸들 → 주소).
 * 어느 메타를 믿을지는 `/api/payout` 과 같다: **체인 해시와 맞는 메타**만.
 */

/** 이 항목의 미션 — 체인에 고정된 해시와 맞는 메타에서만 꺼낸다 */
export function verifiedMission(chain: ChainCampaign, metas: CampaignMeta[], termId: number): Mission | null {
  const meta = metas.find((m) => termVerified(m, chain, termId));
  return meta?.terms[termId]?.mission ?? null;
}

const ZERO = `0x${"00".repeat(32)}` as Hex;
/* 본인이 청구하지 않는 지급이라 자격을 새로 확인할 자리가 없다. 참여한 사람에게만 준다 (`noAutoJoin`) */
const NO_CREDENTIAL = {score: 0, followers: 0, category: "", platform: ""};

/** 1인 상한을 서버가 먼저 잰다 (`payout.ts` 와 같은 이유). 못 읽으면 주지 않는다 */
async function hasRoom(campaignId: number, termId: number, who: Address, perPerson: number): Promise<boolean> {
  const claimed = await readUnitsClaimed(campaignId, termId, who);
  return claimed !== null && claimed < perPerson;
}

export async function payMission(input: {
  chain: ChainCampaign;
  termId: number;
  recipient: Address;
  mission: Mission;
  /** 어테스테이션의 `postIdHash` 자리에 들어갈 근거. 같은 근거로 두 번 주지 않는 열쇠다 */
  evidence: string;
}): Promise<PayoutResult> {
  return payOnchain({
    campaignId: input.chain.id,
    termId: input.termId,
    recipient: input.recipient,
    units: 1,
    snapshotHash: ZERO,
    postId: input.evidence,
    observedAt: Math.floor(Date.now() / 1000),
    sourceKind: 0,
    credential: NO_CREDENTIAL,
    conditionHash: missionHash(input.mission),
    noAutoJoin: true,
  });
}

/* ──────────────────────────── join ──────────────────────────── */

/**
 * 참여 보상. 참여가 체인에 오른 직후(`/api/join`) 부른다. 이미 받았으면 건너뛴다.
 * 1인 1회는 예치 전 검사가 강제하고(`missionTermsProblem`), 체인 상한이 마지막에 막는다.
 */
export async function payJoinMissions(chain: ChainCampaign, recipient: Address): Promise<PayoutResult[]> {
  /* 확인된 사람(평판 모집)에게만. 예치 경로가 막지만 다른 경로로 만든 캠페인도 있을 수 있다 (M3 리뷰 M8) */
  if (chain.access !== 2) return [];
  const metas = await readCampaignMetasFor(chain, sources());
  if (!metas) return [];
  const out: PayoutResult[] = [];
  for (const termId of chain.terms.keys()) {
    const mission = verifiedMission(chain, metas, termId);
    if (mission?.template !== "join") continue;
    if (termUnpayable(chain, termId)) continue;
    if (!(await hasRoom(chain.id, termId, recipient, 1))) continue;
    out.push(await payMission({chain, termId, recipient, mission, evidence: `join:${recipient.toLowerCase()}`}));
  }
  return out;
}

/* ─────────────────────────── referral ─────────────────────────── */

/**
 * 친구 초대. 기준 트윗(`sourceTermId`)이 지급된 직후 부른다.
 *
 * 초대 기록은 서버 DB 가 아니라 **피초대자의 트윗에 있다** — 글에 태그된 핸들 중
 * 이 캠페인 참여자인 첫 사람이 초대자다 (MISSIONS.md M5).
 *
 * 빼는 핸들: 본인 · 기준 미션이 요구한 필수 태그(프로젝트 계정). 필수 태그를 세면 프로젝트
 * 계정을 가진 지갑이 모든 초대를 가져간다.
 *
 * 한 글에서 한 명 · 피초대자 한 명은 기준 미션 1인 1회라 두 번 셀 수 없다 · 같은 글로는
 * 한 번만 발급한다 (`ref:<글 id>` 근거).
 */
export async function payReferral(input: {
  chain: ChainCampaign;
  sourceTermId: number;
  invitee: Address;
  inviteeHandle: string;
  postText: string;
  postId: string;
  /** 지급 경로가 이미 읽은 메타. 넘기면 다시 훑지 않는다 */
  metas?: CampaignMeta[];
}): Promise<PayoutResult | null> {
  const {chain, sourceTermId, invitee} = input;
  if (chain.access !== 2) return null;
  const metas = input.metas ?? (await readCampaignMetasFor(chain, sources()));
  if (!metas) return null;

  const termId = chain.terms.findIndex((_, i) => {
    const m = verifiedMission(chain, metas, i);
    return m?.template === "referral" && m.params.source === sourceTermId;
  });
  if (termId < 0) return null;
  const mission = verifiedMission(chain, metas, termId)!;
  const evidence = `ref:${input.postId}`;
  if (await alreadyAttested(chain.id, termId, evidence)) return null;

  const source = verifiedMission(chain, metas, sourceTermId);
  const required = new Set(
    (source?.rules ?? []).flatMap((r) => r.params?.handles ?? []).map((h) => `@${h.replace(/^@/, "").toLowerCase()}`),
  );
  const self = `@${input.inviteeHandle.replace(/^@/, "").toLowerCase()}`;

  for (const handle of taggedHandles(input.postText)) {
    if (handle === self || required.has(handle)) continue;
    /*
     * 못 읽으면 **다음 태그로 넘어가지 않고 멈춘다.** 넘어가면 "첫 참여자가 초대자" 가 깨져
     * 엉뚱한 사람이 받는다 (M3 리뷰 M2). 멈춘 초대는 같은 글을 다시 내면 다시 센다.
     */
    const owned = await handleOwner("X", handle.slice(1));
    if (owned.status !== "ok") return null;
    if (!owned.owner) continue;
    const inviter = owned.owner;
    if (inviter.toLowerCase() === invitee.toLowerCase()) continue;
    /* 초대자는 이 캠페인 참여자여야 한다. 아니면 다음 태그를 본다 */
    const membership = await readMembership(chain.id, inviter);
    if (!membership) return null;
    if (!membership.joined) continue;
    /* 첫 참여자가 초대자다. 그 사람이 상한에 찼으면 거기서 끝난다 — 다음 사람에게 넘기지 않는다 */
    const perPerson = Number(chain.terms[termId].maxUnits);
    if (!(await hasRoom(chain.id, termId, inviter, perPerson))) return null;
    return payMission({chain, termId, recipient: inviter, mission, evidence});
  }
  return null;
}

/* ─────────────────────────── keep_post ─────────────────────────── */

export type KeepCheck =
  | {ok: true; sourceTermId: number}
  | {ok: false; status: "keep_not_paid" | "keep_too_early"; availableAt?: number};

/**
 * 게시 유지 보너스를 줄 수 있는가. 글이 지금 살아 있고 규칙을 통과하는지는 부르는 쪽
 * (`/api/payout`)이 이미 봤다. 여기서는 **그 글로 기준 미션을 받았고, 기간이 지났는가** 만 본다.
 *
 * 기간은 기준 미션 어테스테이션의 발급 시각부터 센다 — 지급 직전에 발급되므로 사실상 지급 시각이다.
 */
export async function checkKeepPost(input: {
  campaignId: number;
  recipient: Address;
  mission: Mission;
  postId: string;
}): Promise<KeepCheck> {
  const sourceTermId = input.mission.params.source as number;
  const days = input.mission.params.days as number;
  const paid = await findPaidPost(input.recipient, input.campaignId, sourceTermId, input.postId);
  if (!paid) return {ok: false, status: "keep_not_paid"};
  const availableAt = paid.time + days * 86_400;
  if (Date.now() / 1000 < availableAt) return {ok: false, status: "keep_too_early", availableAt};
  return {ok: true, sourceTermId};
}

/**
 * 이 항목이 아직 돈을 낼 수 있는가 — 가스를 쓰기 전에 본다 (M4 리뷰 M4).
 *
 * 마감 + 청구 유예가 지났거나, 취소됐거나, 남은 예산이 한 건 값보다 적으면 `pay()` 가 되돌린다.
 * 그걸 모르고 발급하면 신원 · 성과 어테스테이션 가스만 쓰고, 그 어테스테이션은 장부에 남아
 * 계속 재지급을 시도한다.
 */
export function termUnpayable(chain: ChainCampaign, termId: number): "campaign_closed" | "budget_exhausted" | null {
  if (chain.cancelled || Date.now() / 1000 > chain.deadline + chain.claimGrace) return "campaign_closed";
  const t = chain.terms[termId];
  if (!t || t.budgetRaw - t.spentRaw < t.unitPriceRaw) return "budget_exhausted";
  return null;
}
