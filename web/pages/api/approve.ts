import type {NextApiRequest, NextApiResponse} from "next";
import {keccak256, recoverMessageAddress, toHex, type Address, type Hex} from "viem";
import {isAddress, isV2} from "@/lib/chain";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {approveMessage} from "@/lib/identity/signedMessages";
import {attestorReady, findPreApproval, issuePreApproval, preApprovalReady, revertCode} from "@/lib/server/attestor";

/**
 * 초안 승인을 체인에 적는다.
 *
 * `Term.requirePreApproval` 이 켜진 항목은 승인 어테스테이션 없이 지급되지 않는다.
 * 그런데 앱의 승인은 화면 상태만 바꾸고 있었다 — 그래서 예치도 참여도 게시도 다 됐는데
 * 지급만 `PreApprovalRequired` 로 막히는 캠페인이 만들어졌다.
 *
 * 발급자는 우리 서버여야 한다(컨트랙트가 캠페인의 어테스터를 요구한다). 그래서 광고주가
 * 진짜 그 캠페인의 광고주인지 여기서 확인한다 — **지갑 서명**으로. 광고주에게는
 * 세션이 없고, 대신 예치에 쓴 지갑이 있다.
 */

interface Body {
  campaignId?: unknown;
  /** 크리에이터의 수취 주소 */
  recipient?: unknown;
  /** 승인한 초안 본문 */
  draft?: unknown;
  signature?: unknown;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const {campaignId, recipient, draft, signature} = (req.body ?? {}) as Body;
  if (typeof campaignId !== "number") {
    return res.status(400).json({error: "campaignId is required"});
  }
  /* v2 승인 스키마는 코드에 박혀 있다 — 어테스터만 있으면 된다 */
  if (!(isV2(campaignId) ? attestorReady() : preApprovalReady())) {
    /* 설정이 없으면 화면 승인만 한다. 거짓 어테스테이션을 만들지 않는다 */
    return res.status(200).json({status: "disabled", code: "preapproval_disabled"});
  }
  if (typeof recipient !== "string" || !isAddress(recipient)) {
    return res.status(400).json({error: "creator payout address (0x…) is required"});
  }
  if (typeof draft !== "string" || typeof signature !== "string") {
    return res.status(400).json({error: "draft body and signature are required"});
  }

  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "no such campaign on chain"});

  const draftHash = keccak256(toHex(draft));

  /* 서명이 이 캠페인의 광고주 것이어야 한다. 남의 캠페인 초안을 승인할 수 없다 */
  let signer: string;
  try {
    signer = await recoverMessageAddress({
      message: approveMessage(campaignId, recipient, draftHash),
      signature: signature as Hex,
    });
  } catch {
    return res.status(400).json({error: "could not verify the signature"});
  }
  if (signer.toLowerCase() !== chain.brand.toLowerCase()) {
    return res.status(403).json({error: "not this campaign\u0027s advertiser wallet"});
  }

  /*
   * 승인이 걸리는 항목 — 사전승인이 켜진 첫 항목. v2 는 승인이 캠페인 · 항목에 묶인다 (보안 리뷰 M1).
   * v1 은 항목들의 briefHash 가 모두 같아(`fund.ts` 가 캠페인 브리프 하나를 넣는다) 0번을 썼다.
   */
  const termId = Math.max(0, chain.terms.findIndex((t) => t.requirePreApproval));
  const briefHash = (chain.terms[termId]?.briefHash ?? chain.rulesHash) as Hex;
  const scope = {campaignId, termId};

  try {
    /* 이미 있으면 다시 발급하지 않는다 — 승인 버튼을 두 번 눌러도 가스를 두 번 쓰지 않는다 */
    const already = await findPreApproval(recipient as Address, briefHash, scope);
    if (already) return res.status(200).json({status: "already", uid: already});

    const uid = await issuePreApproval({
      influencer: recipient as Address,
      ...scope,
      briefHash,
      draftHash,
    });
    return res.status(200).json({status: "approved", uid});
  } catch (err) {
    const message = (err as Error).message ?? "failed to record the approval";
    /* 아는 이름이면 코드로 넘긴다. 모르면 원문 — 번역할 수 없는 문장이다 */
    return res.status(200).json({
      status: "failed",
      code: revertCode(message),
      reason: message.slice(0, 200),
    });
  }
}
