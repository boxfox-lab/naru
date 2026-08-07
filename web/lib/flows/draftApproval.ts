import {toHex} from "viem";
import {keccak256} from "viem";
import {approveMessage} from "@/lib/identity/signedMessages";
import {approveDraft} from "@/remotes";
import type {EthereumProvider} from "@/lib/chain";

/**
 * 초안 승인을 체인에 적는다 — 광고주 쪽.
 *
 * `Term.requirePreApproval` 이 켜진 항목은 승인 어테스테이션 없이 지급되지 않는다
 * (PROTOCOL §5 — 크리에이터가 "만들었는데 못 받는" 일을 막는 장치다). 화면 승인만
 * 하면 그 고리가 비어서, 예치도 참여도 게시도 다 됐는데 지급만 막힌다.
 *
 * 발급은 우리 서버가 한다(컨트랙트가 캠페인의 어테스터를 요구한다). 그래서 광고주
 * 본인임을 **지갑 서명**으로 증명해서 보낸다.
 *
 * ⚠️ 문장을 만들지 않는다. 코드만 돌려주고 화면이 옮긴다.
 */

/** 체인에 못 적은 이유. `null` 이면 적혔거나 적을 필요가 없었다 */
export type ApprovalNote =
  /** 광고주 지갑이 연결돼 있지 않다 — 서명할 수단이 없다 */
  | {code: "needWallet"}
  /** 크리에이터의 수취 주소가 아직 없다. 그 사람이 지갑으로 한 번 들어오면 생긴다 */
  | {code: "noRecipient"}
  /** 서명이나 발급이 실패했다 */
  | {code: "onchainFailed"}
  /** 서버가 이유를 돌려줬다. `apiErrorText` 로 옮긴다 */
  | {code: "apiError"; body: {code?: string; error?: string; reason?: string}};

export interface DraftApprovalInput {
  provider: EthereumProvider | null;
  /** 광고주 지갑 */
  account: string | null;
  /** 체인의 캠페인 번호. 없으면 온체인에 적을 것이 없다 */
  onchainId?: number;
  /** 크리에이터의 수취 주소 */
  recipient?: string;
  /** 승인한 초안 본문 */
  draft: string;
}

export async function runDraftApproval(input: DraftApprovalInput): Promise<ApprovalNote | null> {
  const {provider, account, onchainId, recipient, draft} = input;

  /* 온체인 캠페인이 아니면 화면 승인으로 끝난다 */
  if (onchainId == null) return null;
  if (!recipient) return {code: "noRecipient"};
  if (!provider || !account) return {code: "needWallet"};

  try {
    const draftHash = keccak256(toHex(draft));
    const signature = (await provider.request({
      method: "personal_sign",
      params: [toHex(approveMessage(onchainId, recipient, draftHash)), account],
    })) as string;

    const body = await approveDraft({campaignId: onchainId, recipient, draft, signature});
    if (body.status === "failed" || body.status === "error") return {code: "apiError", body};
    return null;
  } catch {
    return {code: "onchainFailed"};
  }
}
