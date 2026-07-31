import {encodeFunctionData, parseAbi, stringToHex, toHex} from "viem";
import abi from "./escrowAbi.json";
import {CHAIN_ENABLED, ESCROW_ADDRESS, type EthereumProvider} from "./chain";
import {readCampaignId} from "./onchain";
import type {Campaign} from "./demo/types";

const TOKEN_ADDRESS = (process.env.NEXT_PUBLIC_TOKEN_ADDRESS ?? "").trim();

const ERC20 = parseAbi(["function approve(address spender, uint256 amount) returns (bool)"]);

/** 문자열을 bytes32로 (스키마 이름·카테고리 등) */
function b32(value: string) {
  return stringToHex(value, {size: 32});
}

/** 0x 접두 문자열을 viem이 요구하는 리터럴 타입으로 좁힌다 */
function hex(value: string): `0x${string}` {
  if (!value.startsWith("0x")) throw new Error(`0x로 시작해야 합니다: ${value}`);
  return value as `0x${string}`;
}

const ZERO = "0x0000000000000000000000000000000000000000" as const;

export interface FundResult {
  txHash?: string;
  onChain: boolean;
  error?: string;
  /**
   * 체인이 부여한 campaignId.
   * 이게 있어야 이후에 예치액·집행액·내 지급 내역을 컨트랙트에서 읽어올 수 있다.
   * 영수증을 기다려야 나오므로 예치 화면이 그만큼 더 걸린다 — 대신 다리가 생긴다.
   */
  onchainId?: number;
}

/**
 * 캠페인 생성 + 예치.
 *
 * UX.md §8.2 — D-1에 실제로 온체인에 나가는 유일한 트랜잭션.
 * 컨트랙트/토큰 주소가 없으면 조용히 프로토타입으로 떨어진다 (거짓 해시를 만들지 않는다).
 */
export async function fundCampaign(
  provider: EthereumProvider | null,
  account: string | null,
  campaign: Campaign,
): Promise<FundResult> {
  const canGoOnChain =
    CHAIN_ENABLED && !!provider && !!account && /^0x[0-9a-fA-F]{40}$/.test(TOKEN_ADDRESS);

  if (!canGoOnChain) return {onChain: false};

  const total = campaign.terms.reduce((sum, t) => sum + t.budget, 0);
  // 데모 토큰은 18 decimals
  const amount = BigInt(total) * 10n ** 18n;

  try {
    // 1) 에스크로에 토큰 사용 승인
    await provider!.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: account,
          to: hex(TOKEN_ADDRESS),
          data: encodeFunctionData({abi: ERC20, functionName: "approve", args: [hex(ESCROW_ADDRESS), amount]}),
        },
      ],
    });

    // 2) 캠페인 생성 (예치가 함께 일어난다)
    const el = campaign.eligibility;
    const eligibility = {
      minScore: Math.round(el.minTemp * 10),
      minCategoryCount: 0,
      minFollowers: BigInt(el.minFollowers),
      maxAge: 0n,
      category: b32(el.category),
      platform: b32(el.platform),
    };

    const terms = campaign.terms.map((t) => ({
      schema: b32(t.schema),
      /* 이미 keccak256 결과다. 문자열로 다시 인코딩하면 안 된다 */
      briefHash: hex(campaign.briefHash),
      unitPrice: BigInt(t.unitPrice) * 10n ** 18n,
      maxUnitsPerInfluencer: BigInt(t.maxUnits),
      requirePreApproval: t.requirePreApproval,
      budget: BigInt(t.budget) * 10n ** 18n,
      spent: 0n,
      verifier: ZERO,
      retentionPeriod: BigInt(t.retentionDays * 86400),
    }));

    const data = encodeFunctionData({
      abi,
      functionName: "createCampaign",
      args: [
        hex(TOKEN_ADDRESS),
        hex(account),
        hex(campaign.briefHash),
        BigInt(Math.floor(Date.now() / 1000) + campaign.deadlineDays * 86400),
        campaign.claimGraceDays * 86400,
        campaign.disputeWindowDays * 86400,
        2, // Access.Reputation
        eligibility,
        terms,
        [],
      ],
    });

    const txHash = (await provider!.request({
      method: "eth_sendTransaction",
      params: [{from: account, to: hex(ESCROW_ADDRESS), data}],
    })) as string;

    /* 영수증에서 campaignId를 뽑는다. 실패해도 예치 자체는 끝난 것이라 막지 않는다 */
    const onchainId = (await readCampaignId(txHash)) ?? undefined;
    return {txHash, onChain: true, onchainId};
  } catch (err) {
    const message = (err as {message?: string})?.message ?? "트랜잭션이 실패했습니다";
    return {onChain: false, error: message.slice(0, 140)};
  }
}

export {toHex};
