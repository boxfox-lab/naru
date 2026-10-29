import {sources} from "@/lib/server/campaignCache";
import type {NextApiRequest, NextApiResponse} from "next";
import {keccak256, toHex, type Address} from "viem";
import {isAddress, isV2} from "@/lib/chain";
import {readCampaignMetasFor, readMembership, readUnitsClaimed, readWorkUsed} from "@/lib/chain/onchain";
import {roomLeft} from "@/lib/core/mission";
import {attestorReady, revertCode} from "@/lib/server/attestor";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {handleOwner} from "@/lib/server/identityIndex";
import {withLock} from "@/lib/server/locks";
import {payMission, termUnpayable, verifiedMission} from "@/lib/server/missions";
import {requireSession} from "@/lib/server/session";

/**
 * 수동 승인 미션 지급 — `POST /api/mission/grant` {campaignId, termId, to, ref?} (USECASES.md R-C6).
 *
 * **캠페인을 예치한 지갑(`brand`)만** 부를 수 있다. 판정 근거가 프로젝트의 말이라, 그 말을 한 지갑이
 * 세션에 있어야 한다 — 화면도 "프로젝트가 확인" 이라고 밝힌다.
 *
 * - `to`: 받을 지갑 주소, 또는 `@X핸들`(이 지갑에 묶인 X 계정 · 체인 신원으로 찾는다)
 * - `ref`: 무엇에 대한 지급인지(제출물 주소 등). 근거 열쇠가 `manual:<주소>:<ref>` 라
 *   **같은 ref 로 두 번 누르면 체인이 두 번째를 막는다.** 비우면 받은 건수로 열쇠를 만든다
 */

interface Body {
  campaignId?: unknown;
  termId?: unknown;
  to?: unknown;
  ref?: unknown;
}

const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const REF_MAX = 200;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const body = (req.body ?? {}) as Body;
  return withLock(`grant:${String(body.campaignId)}:${String(body.termId)}:${String(body.to).toLowerCase()}`, () => handle(req, res));
}

async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (!attestorReady()) return res.status(200).json({status: "disabled", code: "attestor_disabled"});

  const {campaignId, termId, to, ref} = (req.body ?? {}) as Body;
  if (!isIndex(campaignId) || !isIndex(termId)) return res.status(400).json({error: "campaignId and termId are required"});
  if (ref !== undefined && (typeof ref !== "string" || ref.length > REF_MAX)) return res.status(200).json({status: "invalid", code: "grant_bad_ref"});

  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "no such campaign on chain"});
  if (!session.address || session.address.toLowerCase() !== chain.brand.toLowerCase()) {
    return res.status(403).json({status: "forbidden", code: "grant_not_owner"});
  }
  const metas = await readCampaignMetasFor(chain, sources());
  if (!metas || metas.length === 0) return res.status(200).json({status: "no_brief", code: "brief_missing"});
  const mission = verifiedMission(chain, metas, termId);
  if (mission?.template !== "manual") return res.status(200).json({status: "wrong_template", code: "wrong_template"});

  const closed = termUnpayable(chain, termId, mission);
  if (closed) return res.status(200).json({status: closed, code: closed});

  const recipient = await resolveRecipient(to);
  if (recipient === "unreadable") return res.status(200).json({status: "unavailable", code: "identity_unreadable"});
  if (!recipient) return res.status(200).json({status: "invalid", code: "grant_bad_recipient"});

  if (chain.access === 2) {
    const membership = await readMembership(campaignId, recipient);
    if (!membership) return res.status(200).json({status: "unavailable", code: "membership_unreadable"});
    if (!membership.joined) return res.status(200).json({status: "not_joined", code: "grant_not_joined"});
  }
  const claimed = await readUnitsClaimed(campaignId, termId, recipient);
  if (claimed === null) return res.status(200).json({status: "unavailable", code: "cap_unreadable"});
  if (roomLeft(chain.terms[termId].maxUnits, claimed) === 0) return res.status(200).json({status: "cap_reached", code: "unit_cap_reached"});

  const key = typeof ref === "string" && ref.trim() ? ref.trim() : `#${claimed}`;
  const evidence = `manual:${recipient.toLowerCase()}:${key}`;
  if (isV2(campaignId) && (await readWorkUsed(campaignId, keccak256(toHex(evidence))).catch(() => false))) {
    return res.status(200).json({status: "used", code: "work_used"});
  }
  try {
    const result = await payMission({chain, termId, recipient, mission, evidence});
    return res.status(200).json({status: "paid", recipient, ...result});
  } catch (err) {
    const message = (err as Error).message ?? "payout failed";
    console.error("[api/mission/grant] pay failed:", message);
    return res.status(200).json({status: "failed", code: revertCode(message)});
  }
}

/** 주소면 그대로, `@핸들` 이면 체인 신원에서 그 X 계정이 묶인 지갑 */
async function resolveRecipient(to: unknown): Promise<Address | null | "unreadable"> {
  if (typeof to !== "string") return null;
  const v = to.trim();
  if (isAddress(v)) return v as Address;
  const handle = v.replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return null;
  const owned = await handleOwner("X", handle);
  if (owned.status !== "ok") return "unreadable";
  return (owned.owner as Address | null) ?? null;
}
