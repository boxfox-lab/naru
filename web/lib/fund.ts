import {encodeFunctionData, parseAbi, stringToHex, toHex} from "viem";
import abi from "./escrowAbi.json";
import {CHAIN_ENABLED, ESCROW_ADDRESS, tokenTarget, type EthereumProvider} from "./chain";
import {readCampaignId} from "./onchain";
import type {Campaign} from "./demo/types";

const ERC20 = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function decimals() view returns (uint8)",
]);

/**
 * 트랜잭션이 블록에 들어갈 때까지 기다린다.
 *
 * `eth_sendTransaction`은 제출 시점에 resolve한다. 승인이 아직 채굴되지 않은 채로
 * createCampaign을 보내면 가스 추정이 옛 상태를 보고 InsufficientAllowance로 죽는다.
 * 로컬 anvil은 즉시 채굴이라 이 문제가 드러나지 않는다.
 */
async function waitMined(provider: EthereumProvider, txHash: string, tries = 60) {
  for (let i = 0; i < tries; i++) {
    const r = (await provider.request({
      method: "eth_getTransactionReceipt",
      params: [txHash],
    })) as {status?: string} | null;
    if (r) {
      if (r.status === "0x0") throw new Error("승인 트랜잭션이 실패했습니다");
      return;
    }
    await new Promise((f) => setTimeout(f, 1500));
  }
  throw new Error("승인 트랜잭션이 확정되지 않았습니다");
}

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

/**
 * 토큰의 소수 자리를 컨트랙트에서 읽는다.
 *
 * 자체 토큰은 광고주가 주소만 넣는다 — 18이라고 단정하면 6자리 토큰에서
 * 1조 배를 예치하려 든다. 못 읽으면 18로 본다 (ERC-20 대부분이 18이다).
 */
async function readDecimals(provider: EthereumProvider, address: string): Promise<number> {
  try {
    const raw = (await provider.request({
      method: "eth_call",
      params: [
        {to: hex(address), data: encodeFunctionData({abi: ERC20, functionName: "decimals"})},
        "latest",
      ],
    })) as string;
    if (!raw || raw === "0x") return 18;
    const n = Number(BigInt(raw));
    return n > 0 && n <= 36 ? n : 18;
  } catch {
    return 18;
  }
}

/**
 * 원화 금액 → 토큰 최소 단위.
 *
 * 컨트랙트가 세는 건 토큰 수량이다. 원화는 예치 시점 기준값으로 환산해 보여주는
 * 값일 뿐이라(tokens.ts), 체인으로 내려보내기 전에 한 번 토큰으로 바꿔야 한다.
 * 나눗셈을 정수로만 한다 — 부동소수를 거치면 18자리 끝이 어긋난다.
 */
function toRaw(krw: number, rate: number, decimals: number): bigint {
  const per = Math.round(rate) > 0 ? BigInt(Math.round(rate)) : 1n;
  return (BigInt(Math.round(krw)) * 10n ** BigInt(decimals)) / per;
}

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
  /* 광고주가 고른 정산 수단이 곧 예치 토큰이다. GIWA에 없는 토큰이면 화면 예치로 떨어진다 */
  const target = tokenTarget(campaign);
  const canGoOnChain = CHAIN_ENABLED && !!provider && !!account && !!target;

  if (!canGoOnChain) return {onChain: false};

  try {
    const decimals = await readDecimals(provider!, target!.address);
    const rate = campaign.tokenRate;

    /*
     * 승인 금액은 항목 예산을 토큰으로 내린 다음 더한다.
     * 원화 합계를 한 번에 환산하면 나머지 때문에 컨트랙트가 끌어가는 액수보다
     * 1 wei 모자랄 수 있다. 그러면 마지막 항목에서 InsufficientAllowance로 죽는다.
     */
    const budgets = campaign.terms.map((t) => toRaw(t.budget, rate, decimals));
    const amount = budgets.reduce((sum, b) => sum + b, 0n);

    // 1) 이미 승인돼 있으면 건너뛴다 — 서명 한 번과 가스를 아낀다
    const allowanceRaw = (await provider!.request({
      method: "eth_call",
      params: [
        {
          to: hex(target!.address),
          data: encodeFunctionData({
            abi: ERC20,
            functionName: "allowance",
            args: [hex(account!), hex(ESCROW_ADDRESS)],
          }),
        },
        "latest",
      ],
    })) as string;

    if (BigInt(allowanceRaw || "0x0") < amount) {
      const approveTx = (await provider!.request({
        method: "eth_sendTransaction",
        params: [
          {
            from: account,
            to: hex(target!.address),
            data: encodeFunctionData({
              abi: ERC20,
              functionName: "approve",
              args: [hex(ESCROW_ADDRESS), amount],
            }),
          },
        ],
      })) as string;
      // 승인이 확정돼야 다음 호출의 가스 추정이 통과한다
      await waitMined(provider!, approveTx);
    }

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

    const terms = campaign.terms.map((t, i) => ({
      schema: b32(t.schema),
      /* 이미 keccak256 결과다. 문자열로 다시 인코딩하면 안 된다 */
      briefHash: hex(campaign.briefHash),
      unitPrice: toRaw(t.unitPrice, rate, decimals),
      maxUnitsPerInfluencer: BigInt(t.maxUnits),
      requirePreApproval: t.requirePreApproval,
      budget: budgets[i],
      spent: 0n,
      verifier: ZERO,
      retentionPeriod: BigInt(t.retentionDays * 86400),
    }));

    const data = encodeFunctionData({
      abi,
      functionName: "createCampaign",
      args: [
        hex(target!.address),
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


/* ─────────────────────── 테스트 토큰 ───────────────────────
 * MockKRW는 누구나 mint할 수 있다 (테스트넷 전용).
 * 광고주 지갑에 잔액이 없으면 예치가 InsufficientBalance로 죽으므로,
 * 화면에서 직접 받아갈 수 있게 열어 둔다.
 * ────────────────────────────────────────────────────────── */

const MOCK = parseAbi(["function mint(address to, uint256 amount)"]);

/**
 * 캠페인이 쓰는 토큰의 잔액 — **토큰 수량**이다.
 * 원화로 환산해 돌려주면 자체 토큰에서 거짓말이 된다 (기준값은 광고주가 적은 숫자다).
 * 토큰이 없거나 체인이 꺼져 있으면 null.
 */
export async function readTokenBalance(
  provider: EthereumProvider | null,
  account: string | null,
  campaign: Campaign,
): Promise<number | null> {
  const target = tokenTarget(campaign);
  if (!CHAIN_ENABLED || !provider || !account || !target) return null;
  try {
    const decimals = await readDecimals(provider, target.address);
    const raw = (await provider.request({
      method: "eth_call",
      params: [
        {
          to: hex(target.address),
          data: encodeFunctionData({abi: ERC20, functionName: "balanceOf", args: [hex(account)]}),
        },
        "latest",
      ],
    })) as string;
    return Number(BigInt(raw || "0x0")) / 10 ** decimals;
  } catch {
    return null;
  }
}

/** 테스트 mKRW 1억 개를 받는다. MockKRW에만 있는 문이다 */
export async function mintTestTokens(
  provider: EthereumProvider | null,
  account: string | null,
  campaign: Campaign,
): Promise<{txHash?: string; error?: string}> {
  const target = tokenTarget(campaign);
  if (!CHAIN_ENABLED || !provider || !account) return {error: "지갑을 먼저 연결해 주세요"};
  if (!target?.mintable) return {error: "이 토큰은 화면에서 받을 수 없습니다"};
  try {
    const txHash = (await provider.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: account,
          to: hex(target.address),
          data: encodeFunctionData({
            abi: MOCK,
            functionName: "mint",
            args: [hex(account), 100_000_000n * 10n ** 18n],
          }),
        },
      ],
    })) as string;
    await waitMined(provider, txHash);
    return {txHash};
  } catch (err) {
    return {error: ((err as {message?: string})?.message ?? "발행에 실패했습니다").slice(0, 140)};
  }
}
