import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {campaignFromChain, termVerified} from "@/lib/chain/campaignMeta";
import {readCampaignMetasFor, readMembership, readUnitsClaimed} from "@/lib/chain/onchain";
import {checkBrief, type PostContext} from "@/lib/core/brief";
import {latePostAllowed, missionHash, missionTitle, missionWindow} from "@/lib/core/mission";
import {routePostUrl} from "@/lib/observe";
import {attestorReady, payOnchain, revertCode} from "@/lib/server/attestor";
import {sources} from "@/lib/server/campaignCache";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {resolveEngage} from "@/lib/server/engage";
import {findIdentities} from "@/lib/server/identity";
import {handleOwner} from "@/lib/server/identityIndex";
import {postWorkKey} from "@/lib/server/ledger";
import {withLock} from "@/lib/server/locks";
import {termUnpayable} from "@/lib/server/missions";
import {postProof, recordPostProof} from "@/lib/server/postProof";
import {requireSession} from "@/lib/server/session";
import {xAccountWorkKey} from "@/lib/server/xAccount";

/**
 * 관측 장애 중에 마감된 트윗 미션의 늦은 지급 — `POST /api/mission/late-post` {campaignId, termId, url, dry?}.
 *
 * 2026-12-19 ~ 21 에 X 관측이 403 이라 트윗 지급이 전부 멈췄고, 그 사이 Vorda(#1000028)와 주간 W7(#1000024)이 닫혔다.
 * `/api/payout` 은 마감 뒤 청구를 `mission_closed` 로 돌려보내므로, 제때 글을 쓴 사람이 받을 길이 없다.
 *
 * - **캠페인을 예치한 지갑(`brand`)만** 부른다 (`grant.ts` 와 같다)
 * - 바뀌는 것은 **청구 시각 하나**다. 글 작성 시각 · 작성자 · 규칙 · 1인 상한 · 중복은 `payout.ts` 와 같은 잣대로 본다
 * - 받는 지갑은 글 작성자의 X 계정이 묶인 지갑이다. 본문에서 받지 않는다. 이미 참여한 사람만 준다(`noAutoJoin`)
 * - `dry: true` 면 판정만 하고 발급하지 않는다
 */

interface Body {
  campaignId?: unknown;
  termId?: unknown;
  url?: unknown;
  dry?: unknown;
}

const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const body = (req.body ?? {}) as Body;
  return withLock(`late-post:${String(body.campaignId)}:${String(body.termId)}`, () => handle(req, res));
}

async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (!attestorReady()) return res.status(200).json({status: "disabled", code: "attestor_disabled"});

  const {campaignId, termId, url, dry} = (req.body ?? {}) as Body;
  if (!isIndex(campaignId) || !isIndex(termId)) return res.status(400).json({error: "campaignId and termId are required"});
  if (typeof url !== "string" || !url.trim()) return res.status(400).json({error: "post url is required"});
  /* 모양이 틀린 `dry` 를 "지급해" 로 읽지 않는다 — 발급은 되돌릴 수 없다 */
  if (dry !== undefined && typeof dry !== "boolean") return res.status(400).json({error: "dry must be a boolean"});

  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "no such campaign on chain"});
  if (!session.address || session.address.toLowerCase() !== chain.brand.toLowerCase()) {
    return res.status(403).json({status: "forbidden", code: "grant_not_owner"});
  }
  /* 미션을 안 넘긴다 — 공개 기간은 아래 `latePostAllowed` 가 본다. 캠페인 유예 · 내린 항목 · 예산은 그대로 막는다 */
  const closed = termUnpayable(chain, termId);
  if (closed) return res.status(200).json({status: closed, code: closed});

  const metas = await readCampaignMetasFor(chain, sources());
  if (!metas || metas.length === 0) return res.status(200).json({status: "no_brief", code: "brief_missing"});
  const meta = metas.find((m) => termVerified(m, chain, termId));
  const mission = meta?.terms[termId]?.mission;
  if (!meta || mission?.template !== "tweet") return res.status(200).json({status: "wrong_template", code: "wrong_template"});

  const routed = routePostUrl(url);
  if (!routed.ok) return res.status(400).json({error: "could not read that link", code: routed.code});
  if (routed.adapter.onchain.toLowerCase() !== "x") return res.status(200).json({status: "platform_mismatch", code: "platform_mismatch"});
  const seen = await routed.adapter.observePost(routed.ref);
  if (seen.status !== "ok") return res.status(200).json({status: seen.status, reason: seen.status === "deleted" ? undefined : seen.reason});
  const post = seen.observation;

  if (!latePostAllowed(mission, post.createdAt, Date.now() / 1000)) {
    return res.status(200).json({status: "not_late", code: "not_late"});
  }

  /*
   * 글 작성자의 X 계정이 묶인 지갑. **불변 식별자까지 같아야** 준다 — 지갑을 핸들로 찾으니 핸들만 대조하면 늘 맞는다.
   * 놓아준 핸들을 남이 가져가 쓴 글에 옛 주인 지갑이 받게 된다. 식별자를 모르면(옛 신원 기록) 주지 않고 사람이 본다
   */
  const owned = await handleOwner("X", post.authorHandle);
  if (owned.status !== "ok") return res.status(200).json({status: "unavailable", code: "identity_unreadable"});
  if (!owned.owner) return res.status(200).json({status: "invalid", code: "no_account_link"});
  const recipient = owned.owner as Address;
  const lookup = await findIdentities(recipient);
  if (lookup.status === "unreadable") return res.status(200).json({status: "unavailable", code: "identity_unreadable"});
  const identity = lookup.identities.find((i) => i.platform.trim().toLowerCase() === "x");
  if (!post.authorId || !identity?.authorId) return res.status(200).json({status: "author_unverifiable", author: post.authorHandle, recipient});
  if (identity.authorId !== post.authorId) return res.status(200).json({status: "author_mismatch", author: post.authorHandle});

  /* 규칙 판정은 `payout.ts` 와 같다 — 인용 · 답글 대상은 한 번 더 관측해 붙이고, `fail` 만 떨어뜨린다 */
  const context: PostContext = {platform: post.platform, replyTo: post.replyTo, quoted: post.quoted, media: post.media, photos: post.photos};
  const eng = await resolveEngage(mission.rules, {quoted: post.quoted, replyTo: post.replyTo});
  if (eng.status === "unavailable") return res.status(200).json({status: "unavailable", code: "engage_unverifiable"});
  if (eng.status === "ok") {
    const w = missionWindow(mission);
    context.engage = eng.engage;
    context.window = {opensAt: w.opensAt ?? undefined, closesAt: w.closesAt ?? undefined};
  }
  const campaign = campaignFromChain(chain, meta);
  const failed = checkBrief(post.restored, campaign, termId, context).filter((c) => c.state === "fail");
  if (failed.length > 0) {
    return res.status(200).json({status: "rules_failed", code: "rules_failed", recipient, checks: failed.map((c) => ({text: c.text, note: c.note}))});
  }

  if (chain.access === 2) {
    const membership = await readMembership(campaignId, recipient);
    if (!membership) return res.status(200).json({status: "unavailable", code: "membership_unreadable"});
    if (!membership.joined) return res.status(200).json({status: "not_joined", code: "grant_not_joined", recipient});
  }
  const claimed = await readUnitsClaimed(campaignId, termId, recipient);
  if (claimed === null) return res.status(200).json({status: "unavailable", code: "cap_unreadable"});
  /* 1인 상한은 메타 값(`perPerson`)과 체인 값 중 작은 쪽. 0 을 무제한으로 읽지 않는다 (`payout.ts` 와 같다) */
  const cap = Math.min(campaign.terms[termId]?.perPerson ?? 0, chain.terms[termId].maxUnits);
  if (cap - claimed <= 0) return res.status(200).json({status: "cap_reached", code: "unit_cap_reached", recipient});

  const summary = {recipient, handle: post.authorHandle, title: missionTitle(mission), postId: post.postId};
  if (dry === true) return res.status(200).json({status: "ok", dry: true, ...summary});

  try {
    const result = await payOnchain({
      campaignId,
      termId,
      recipient,
      units: 1,
      snapshotHash: post.snapshotHash as `0x${string}`,
      postId: post.postId,
      observedAt: post.fetchedAt,
      sourceKind: post.sourceKind ?? routed.adapter.sourceKind,
      credential: {score: 0, followers: 0, category: "", platform: ""},
      noAutoJoin: true,
      conditionHash: missionHash(mission),
      /* 원래 입구와 같은 열쇠 — 같은 글은 어느 쪽으로든 한 번만 적립된다 */
      workKey: mission.params.xOnchain === true ? xAccountWorkKey(termId, identity.authorId) : postWorkKey(campaignId, mission.template, post.postId),
    });
    await recordPostProof(postProof({campaignId, termId, wallet: recipient, handle: post.authorHandle, postId: post.postId}));
    return res.status(200).json({status: "paid", ...summary, ...result});
  } catch (err) {
    const message = (err as Error).message ?? "payout failed";
    console.error("[api/mission/late-post] pay failed:", message);
    return res.status(200).json({status: "failed", code: revertCode(message)});
  }
}
