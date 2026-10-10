import type {NextApiRequest, NextApiResponse} from "next";
import {keccak256, toHex, type Address} from "viem";
import {isAddress, isV2} from "@/lib/chain";
import {readCampaignMetasFor, readMembership, readUnitsClaimed, readWorkUsed} from "@/lib/chain/onchain";
import {roomLeft} from "@/lib/core/mission";
import {attestorReady, revertCode} from "@/lib/server/attestor";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {withLock} from "@/lib/server/locks";
import {payMission, termUnpayable, verifiedMission} from "@/lib/server/missions";
import {readSession, requireSession} from "@/lib/server/session";
import {checkTxMission, isTxHash} from "@/lib/server/txMission";

/**
 * 온체인 tx 미션 청구 — `POST /api/mission/tx` {campaignId, termId, hash}.
 *
 * 받는 사람은 세션 지갑뿐이다. tx 를 보낸 주소도 그 지갑이어야 한다 (`txMission.ts`).
 * 같은 tx 로 두 번은 체인이 막는다 — 근거 열쇠가 `tx:<해시>` 다.
 */

interface Body {
  campaignId?: unknown;
  termId?: unknown;
  hash?: unknown;
}

const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const who = readSession(req)?.address?.toLowerCase() ?? "anon";
  const body = (req.body ?? {}) as Body;
  return withLock(`claim:${who}:${String(body.campaignId)}:${String(body.termId)}`, () => handle(req, res));
}

async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (!attestorReady()) return res.status(200).json({status: "disabled", code: "attestor_disabled"});
  const recipient = session.address;
  if (!recipient || !isAddress(recipient)) return res.status(400).json({error: "no wallet in session", code: "no_session_address"});

  const {campaignId, termId, hash} = (req.body ?? {}) as Body;
  if (!isIndex(campaignId) || !isIndex(termId)) return res.status(400).json({error: "campaignId and termId are required"});
  if (!isTxHash(hash)) return res.status(200).json({status: "invalid", code: "tx_bad_hash"});

  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "no such campaign on chain"});
  const metas = await readCampaignMetasFor(chain);
  if (!metas) return res.status(200).json({status: "no_brief", code: "brief_missing"});
  const mission = verifiedMission(chain, metas, termId);
  if (mission?.template !== "onchain_tx") return res.status(200).json({status: "wrong_template", code: "wrong_template"});

  const closed = termUnpayable(chain, termId);
  if (closed) return res.status(200).json({status: closed, code: closed});

  /* 평판 모집이면 참여부터 — 증명 발급이 참여 기록을 요구한다 (`noAutoJoin`) */
  if (chain.access === 2) {
    const membership = await readMembership(campaignId, recipient as Address);
    if (!membership) return res.status(200).json({status: "unavailable", code: "membership_unreadable"});
    if (!membership.joined) return res.status(200).json({status: "not_joined", code: "join_first"});
  }

  const claimed = await readUnitsClaimed(campaignId, termId, recipient as Address);
  if (claimed === null) return res.status(200).json({status: "unavailable", code: "cap_unreadable"});
  if (roomLeft(chain.terms[termId].maxUnits, claimed) === 0) return res.status(200).json({status: "cap_reached", code: "unit_cap_reached"});

  /* 이미 쓴 tx — 체인이 막지만, 막히기 전에 알려 준다 (지급 시뮬레이션이 되돌려지면 화면엔 "실패" 만 남는다) */
  const evidence = `tx:${hash.toLowerCase()}`;
  if (isV2(campaignId) && (await readWorkUsed(campaignId, keccak256(toHex(evidence))).catch(() => false))) {
    return res.status(200).json({status: "used", code: "work_used"});
  }

  const verdict = await checkTxMission({hash, mission, recipient: recipient as Address, deadline: chain.deadline});
  if (!verdict.ok) return res.status(200).json({status: verdict.code === "tx_unreadable" ? "unavailable" : "rejected", code: verdict.code});

  try {
    const result = await payMission({chain, termId, recipient: recipient as Address, mission, evidence});
    return res.status(200).json({status: "paid", ...result});
  } catch (err) {
    const message = (err as Error).message ?? "payout failed";
    console.error("[api/mission/tx] pay failed:", message);
    return res.status(200).json({status: "failed", code: revertCode(message)});
  }
}
