import {fundCampaign, publishCampaignMeta} from "@/lib/chain/fund";
import type {EthereumProvider} from "@/lib/chain";
import type {Campaign} from "@/lib/core/types";

/**
 * 예치 — 토큰 승인부터 캠페인 정보 공개까지.
 *
 * `pages/app/c/[id]/fund.tsx` 의 `deposit()` 안에 있던 흐름이다. 지갑 팝업이
 * 세 번 뜨고 중간에 상태 반영이 끼어 있어서, 화면 밖에서는 한 번도 돌려 볼 수
 * 없었다.
 *
 * ⚠️ **`error` 는 번역하지 않는다.** 대부분 지갑·체인이 준 원문이다. 우리가 만든
 * 우리가 만든 것(`NO_WALLET`·`NOT_MINTABLE`·`WALLET_REJECTED`)만 화면이 알아보고 옮긴다 (`lib/chain/fund.ts`).
 */

/** 지금 몇 번째 서명인가. 화면이 "무엇에 서명 중인지" 를 적는 데 쓴다 */
export type FundStep =
  /** 토큰 승인 (allowance 가 모자랄 때만 뜬다) */
  | "approve"
  /** 캠페인 생성 + 예치 */
  | "deposit"
  /** 제목·규칙을 EAS 에 올린다 */
  | "publish";

export type FundOutcome =
  | {ok: true; txHash?: string; onchainId?: number}
  /** 서명을 거절했거나 트랜잭션이 죽었다 — 아무 돈도 안 묶였다 */
  | {ok: false; stage: "deposit"; error: string}
  /**
   * 돈은 묶였는데 제목·규칙이 안 올라갔다.
   * 되돌리지 않는다 — 캠페인 화면에서 다시 시도할 수 있다.
   */
  | {ok: false; stage: "publish"; error: string};

export interface FundingInput {
  provider: EthereumProvider | null;
  account: string | null;
  campaign: Campaign;
  /** 지금 몇 번째 서명인지. 끝나면 null */
  onStep(step: FundStep | null): void;
  /**
   * 예치가 끝난 순간.
   *
   * ⚠️ 정보 공개(`publish`) **전에** 불러야 한다. 여기서 캠페인이 `active` 가 되고,
   * 그 뒤 단계가 실패해도 "돈은 이미 잠겼다" 가 화면에 남는다.
   */
  onFunded(result: {txHash?: string; onchainId?: number}): void;
}

/**
 * 예치하고, 성공하면 캠페인 정보를 체인에 올린다.
 *
 * 정보 공개를 예치와 분리한 이유는 컨트랙트에 메타 인자가 없어서다. 여기서
 * 실패해도 돈은 이미 잠겨 있으므로 되돌리지 않는다.
 */
export async function runFunding(input: FundingInput): Promise<FundOutcome> {
  const {provider, account, campaign, onStep, onFunded} = input;

  /* 승인이 이미 있으면 팝업이 한 번 줄어든다. 그건 `fundCampaign` 이 판단한다 */
  onStep(account ? "approve" : "deposit");
  const result = await fundCampaign(provider, account, campaign);
  onStep(null);

  if (result.error) return {ok: false, stage: "deposit", error: result.error};

  onFunded({txHash: result.txHash, onchainId: result.onchainId});

  /*
   * 컨트랙트는 텍스트를 담지 않는다(`rulesHash` 만 고정한다). 이걸 안 하면
   * 크리에이터 목록에 금액만 있는 이름 없는 캠페인으로 남는다.
   */
  if (result.onchainId === undefined || result.decimals === undefined) {
    return {ok: true, txHash: result.txHash, onchainId: result.onchainId};
  }

  onStep("publish");
  const meta = await publishCampaignMeta(
    provider,
    account,
    {...campaign, txHash: result.txHash},
    result.onchainId,
    result.decimals,
  );
  onStep(null);

  if (meta.error) return {ok: false, stage: "publish", error: meta.error};
  return {ok: true, txHash: result.txHash, onchainId: result.onchainId};
}
