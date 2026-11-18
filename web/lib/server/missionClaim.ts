import {sources} from "@/lib/server/campaignCache";
import {recentlyJoined} from "./recentJoins";
import type {NextApiRequest, NextApiResponse} from "next";
import {keccak256, toHex, type Address} from "viem";
import {isAddress, isV2} from "@/lib/chain";
import type {ChainCampaign} from "@/lib/chain/campaignMeta";
import {readCampaignMetasFor, readMembership, readUnitsClaimed, readWorkUsed} from "@/lib/chain/onchain";
import {roomLeft} from "@/lib/core/mission";
import type {Mission, MissionTemplateId} from "@/lib/core/types";
import {attestorReady, revertCode} from "./attestor";
import {fetchProgress, INDEXER_ENABLED} from "./indexer";
import {readChainCampaign} from "./chainCampaign";
import {withLock} from "./locks";
import {payJoinMissions, payMission, termUnpayable, verifiedMission} from "./missions";
import {readSession, requireSession} from "./session";
import {admitWallet} from "./walletGate";

/**
 * 참여자가 스스로 청구하는 미션의 공통 입구 — tx · 보유 · 퀴즈 (`pages/api/mission/*`).
 *
 * 순서가 중요하다: 싼 검사(세션 · 템플릿 · 마감 · 참여 · 상한 · 이미 쓴 근거)를 먼저 하고, 판정(체인 · 외부 읽기)은
 * 그 뒤에 한 번만 한다. 판정이 통과하면 `payMission` 으로 적립한다. 같은 근거로 두 번은 체인이 막는다.
 */

export interface ClaimContext {
  chain: ChainCampaign;
  termId: number;
  mission: Mission;
  recipient: Address;
  claimed: number;
  body: Record<string, unknown>;
}

const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

/** 사람 · 항목마다 한 번에 하나만 — 두 번 눌러도 증명이 두 번 나가지 않게 */
export function claimHandler(template: MissionTemplateId, run: (req: NextApiRequest, res: NextApiResponse) => Promise<unknown>) {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    const who = readSession(req)?.address?.toLowerCase() ?? "anon";
    const body = (req.body ?? {}) as Record<string, unknown>;
    return withLock(`claim:${template}:${who}:${String(body.campaignId)}:${String(body.termId)}`, () => run(req, res));
  };
}

/** 공통 검사. 통과 못 하면 응답을 쓰고 null */
export async function openClaim(req: NextApiRequest, res: NextApiResponse, template: MissionTemplateId): Promise<ClaimContext | null> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({error: "POST only"});
    return null;
  }
  const session = requireSession(req, res);
  if (!session) return null;
  const fail = (status: string, code: string) => (res.status(200).json({status, code}), null);
  if (!attestorReady()) return fail("disabled", "attestor_disabled");
  const recipient = session.address;
  if (!recipient || !isAddress(recipient)) return (res.status(400).json({error: "no wallet in session", code: "no_session_address"}), null);

  const body = (req.body ?? {}) as Record<string, unknown>;
  const {campaignId, termId} = body;
  if (!isIndex(campaignId) || !isIndex(termId)) return (res.status(400).json({error: "campaignId and termId are required"}), null);

  /* 체인을 읽기 전에 — 파밍 요청이 RPC 쿼터까지 먹지 않게 (`walletGate.ts`) */
  const gate = await admitWallet(req, recipient);
  if (!gate.ok) return fail("rejected", gate.code);

  const chain = await readChainCampaign(campaignId);
  if (!chain) return (res.status(400).json({error: "no such campaign on chain"}), null);
  const metas = await readCampaignMetasFor(chain, sources());
  /* 비었으면 막 연 시즌이라 아직 안 보이는 것일 수 있다 — "이 미션 아님" 이 아니라 "잠시 뒤" 로 답한다 */
  if (!metas || metas.length === 0) return fail("no_brief", "brief_missing");
  const mission = verifiedMission(chain, metas, termId);
  if (mission?.template !== template) return fail("wrong_template", "wrong_template");

  const closed = termUnpayable(chain, termId, mission);
  if (closed) return fail(closed, closed);

  /*
   * 참여 · 받은 건수는 **한 방향으로만 변한다** — 한 번 참여하면 계속 참여, 받은 건수는 늘기만 한다. 그래서 색인기 값을
   * 한쪽으로는 믿는다: 색인기가 "참여" 면 그대로, "상한" 이면 그대로 거절. 아니면(방금 참여 · 색인기 실패) 체인에 묻는다.
   * 상한은 컨트랙트가 마지막에 막고 지급은 시뮬레이션을 먼저 하므로, 색인기가 덜 센 값으로 넘어가도 가스는 안 샌다.
   * 전에는 청구마다 RPC 2번이었고, 쿼터가 몰리면(배포 직후 · 바이럴) 청구가 `membership_unreadable` 로 실패했다.
   */
  const indexed = INDEXER_ENABLED ? await fetchProgress(recipient, [campaignId]).catch(() => null) : null;

  /* 평판 모집이면 참여부터 — 증명 발급이 참여 기록을 요구한다 (`noAutoJoin`) */
  if (chain.access === 2) {
    const membership = indexed?.joined[campaignId] || recentlyJoined(campaignId, recipient) ? {joined: true} : await readMembership(campaignId, recipient as Address);
    if (!membership) return fail("unavailable", "membership_unreadable");
    if (!membership.joined) return fail("not_joined", "join_first");
    /*
     * 참여 보상을 못 받은 채 참여만 된 사람을 여기서 메운다 — 참여 직후 메타가 안 보였으면 보상이 건너뛰어졌다.
     * 근거 열쇠(`join:<주소>`)가 같아 두 번은 안 나간다. 기다리지 않는다 (이 청구를 늦추지 않게).
     */
    void payJoinMissions(chain, recipient as Address).catch(() => {});
  }
  const fromIndex = indexed?.units[campaignId]?.[termId];
  const cap = chain.terms[termId].maxUnits;
  const claimed = fromIndex !== undefined && (cap === 0 || fromIndex < cap) ? fromIndex : await readUnitsClaimed(campaignId, termId, recipient as Address);
  if (claimed === null) return fail("unavailable", "cap_unreadable");
  if (roomLeft(chain.terms[termId].maxUnits, claimed) === 0) return fail("cap_reached", "unit_cap_reached");
  return {chain, termId, mission, recipient: recipient as Address, claimed, body};
}

/** 이미 적립된 근거인가 — 체인이 막지만, 막히기 전에 알려 준다 (시뮬레이션이 되돌려지면 화면엔 "실패" 만 남는다) */
export async function workUsed(campaignId: number, evidence: string): Promise<boolean> {
  return isV2(campaignId) && (await readWorkUsed(campaignId, keccak256(toHex(evidence))).catch(() => false));
}

export async function payClaim(res: NextApiResponse, ctx: ClaimContext, evidence: string, tag: string) {
  if (await workUsed(ctx.chain.id, evidence)) return res.status(200).json({status: "used", code: "work_used"});
  try {
    const result = await payMission({chain: ctx.chain, termId: ctx.termId, recipient: ctx.recipient, mission: ctx.mission, evidence});
    return res.status(200).json({status: "paid", ...result});
  } catch (err) {
    const message = (err as Error).message ?? "payout failed";
    console.error(`[api/mission/${tag}] pay failed:`, message);
    return res.status(200).json({status: "failed", code: revertCode(message)});
  }
}
