import {decodeFunctionResult, encodeFunctionData, parseAbi, stringToHex, toHex, type Hex} from "viem";
import abi from "./escrowAbi.json";
import abiV2 from "./escrowV2Abi.json";
import {
  CHAIN_ENABLED,
  EAS_ADDRESS,
  ESCROW_ADDRESS,
  ESCROW_V2_ADDRESS,
  escrowFor,
  isV2,
  isAddress,
  tokenTarget,
  type EthereumProvider,
} from ".";
import {
  CAMPAIGN_META_SCHEMA_UID,
  buildCampaignMeta,
  encodeCampaignMeta,
} from "./campaignMeta";
import {readCampaignId} from "./onchain";
import type {Campaign} from "@/lib/core/types";
import {missionAccessProblem, missionHash, missionsRootHash, missionTermsProblem} from "@/lib/core/mission";

/*
 * 여기서 돌려주는 `error` 는 **번역하지 않는다.**
 *
 * 대부분 지갑·체인이 준 원문이고(`err.message`), 그건 우리가 만든 문장이 아니라
 * 옮길 수 있는 대상이 아니다. 우리가 만드는 것만 상수로 둬서, 화면이
 * 그때만 자기 말로 바꿔 쓸 수 있게 한다.
 */
export const NO_WALLET = "wallet is not connected";
export const NOT_MINTABLE = "this token cannot be minted from the screen";
/** 지갑에서 서명을 거절했다(EIP-1193 4001). 고장이 아니라 사람의 선택이라 화면이 자기 말로 옮긴다 */
export const WALLET_REJECTED = "the signature was rejected in the wallet";

const txMessage = (err: unknown, fallback: string) =>
  (err as {code?: number})?.code === 4001 ? WALLET_REJECTED : ((err as {message?: string})?.message ?? fallback).slice(0, 140);
/** 판정기가 없는 항목이 끼어 있다 — 화면이 사전(`t.errors.unjudged_term`)으로 옮긴다 */
export const UNJUDGED_TERM = "a term has no judge yet";
/** 화면이 들고 있는 미션 수와 체인의 미션 수가 다르다 — 새로고침이 필요하다 */
export const STALE_TERMS = "the season changed on-chain; reload and try again";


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
      if (r.status === "0x0") throw new Error("the approval transaction failed");
      return;
    }
    await new Promise((f) => setTimeout(f, 1500));
  }
  throw new Error("the approval transaction never confirmed");
}

/** 문자열을 bytes32로 (스키마 이름·카테고리 등) */
function b32(value: string) {
  return stringToHex(value, {size: 32});
}

/** 0x 접두 문자열을 viem이 요구하는 리터럴 타입으로 좁힌다 */
function hex(value: string): `0x${string}` {
  if (!value.startsWith("0x")) throw new Error(`must start with 0x: ${value}`);
  return value as `0x${string}`;
}

const ZERO = "0x0000000000000000000000000000000000000000" as const;

/** 성과 어테스테이션의 EAS 스키마. Term.schema가 이 값이어야 pay()가 통과한다 */
const SOCIAL_SCHEMA_UID = (process.env.NEXT_PUBLIC_SOCIAL_SCHEMA_UID ?? "").trim();
/** 서버 어테스터 주소. 비어 있으면 광고주가 자기 캠페인의 어테스터가 된다 */
const ATTESTOR_ADDRESS = (process.env.NEXT_PUBLIC_ATTESTOR_ADDRESS ?? "").trim();

/** 화면의 모집 방식 → 컨트랙트 Access (v1) */
const ACCESS_ONCHAIN: Record<Campaign["access"], number> = {open: 0, allowlist: 1, reputation: 2};
/**
 * v2 는 `Open` 이 없다 — 어테스테이션 없는 참여 경로가 남으면 리졸버를 우회한다 (ESCROW-V2.md §3.3).
 * 화면의 "누구나" 는 **문턱이 화면에 적힌 값뿐인 평판 모집**으로 예치한다 — 누구나 들어오되, 우리 어테스터가
 * 참여 증명을 낸 사람(지갑 + X 확인)만. 번호도 다르다 (Allowlist 0 · Reputation 1).
 */
const ACCESS_V2: Record<Campaign["access"], number> = {open: 1, allowlist: 0, reputation: 1};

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

/**
 * 예치가 실제로 끌어가는 양(최소 단위) — 항목마다 내린 다음 더한다(아래 승인 금액과 같은 계산).
 * 화면의 잔고 부족 판정도 이걸 쓴다. 합계를 따로 반올림하면 소수 예산에서 한 단위 어긋난다.
 */
export function depositRaw(campaign: Pick<Campaign, "terms" | "tokenRate">, decimals: number): bigint {
  return campaign.terms.reduce((sum, t) => sum + toRaw(t.budget, campaign.tokenRate, decimals), 0n);
}

/** `createCampaign` 에 실려 가는 항목 한 줄. 체인에 박히면 바꿀 수 없다 */
export interface ChainTerm {
  schema: Hex;
  briefHash: Hex;
  unitPrice: bigint;
  maxUnitsPerInfluencer: bigint;
  requirePreApproval: boolean;
  budget: bigint;
  spent: bigint;
  verifier: Hex;
  retentionPeriod: bigint;
}

/**
 * 화면의 항목 → 컨트랙트에 박을 항목.
 *
 * 여기서 정한 값은 예치 뒤 **바꿀 수 없다** (`CampaignEscrow.sol` 에 setter 가 없다).
 * 그래서 트랜잭션을 조립하는 코드 밖으로 빼 두고 테스트로 못 박는다 — 실제로 이 매핑에서
 * 필드 하나가 어긋나 캠페인 넷이 잘못된 상한으로 예치됐다.
 */
export function toChainTerms(
  campaign: Campaign,
  budgets: bigint[],
  rate: number,
  decimals: number,
): ChainTerm[] {
  return campaign.terms.map((t, i) => ({
    /*
     * ⚠️ EAS 스키마 UID다. 조건 이름(`post.published`)을 넣으면 안 된다.
     * `pay()`가 `a.schema == terms[cid][tid].schema`를 보므로, 이름을 넣어 두면
     * 어테스테이션이 아무리 맞아도 WrongSchema로 막힌다 — 예치는 되는데
     * 지급만 영영 안 되는 캠페인이 된다.
     */
    schema: SOCIAL_SCHEMA_UID ? hex(SOCIAL_SCHEMA_UID) : (`0x${"00".repeat(32)}` as Hex),
    /*
     * 이미 keccak256 결과다. 문자열로 다시 인코딩하면 안 된다.
     * 미션 항목은 항목마다 자기 해시를 받는다 — 규칙이 항목에 있기 때문이다
     * (PROJECT-PAGES.md §3.2). 옛 캠페인은 전부 캠페인 해시 하나다.
     */
    briefHash: t.mission ? missionHash(t.mission) : hex(campaign.briefHash),
    unitPrice: toRaw(t.unitPrice, rate, decimals),
    /*
     * ⚠️ **`maxUnits` 가 아니다.** 둘은 이름이 비슷하고 뜻이 반대다:
     * `perPerson` 이 1인당 상한이고, `maxUnits` 는 캠페인 전체 상한(예산 ÷ 단가)이다
     * (`presets.ts` 의 `presetToTerm` 이 그렇게 갈라 둔다).
     *
     * `maxUnits` 를 넣으면 컨트랙트의 1인당 상한이 캠페인 전체 상한이 된다 — 화면은
     * `1인 1건` 이라 말하는데 컨트랙트는 한 사람이 예산을 통째로 가져가도 막지 않는다.
     * 실제로 #3~#6 이 그렇게 예치됐고 되돌릴 수 없어서, 그 캠페인들은
     * `pages/api/payout.ts` 가 서버에서 잘라 준다.
     */
    maxUnitsPerInfluencer: BigInt(t.perPerson),
    requirePreApproval: t.requirePreApproval,
    budget: budgets[i],
    spent: 0n,
    verifier: ZERO,
    retentionPeriod: BigInt(t.retentionDays * 86400),
  }));
}

/** v2 항목 — 스키마 · 검증자 칸이 없다 (적립 스키마는 에스크로가 하나로 안다) */
export type ChainTermV2 = Omit<ChainTerm, "schema" | "verifier">;
export function toChainTermsV2(campaign: Campaign, budgets: bigint[], rate: number, decimals: number): ChainTermV2[] {
  return toChainTerms(campaign, budgets, rate, decimals).map(({schema: _s, verifier: _v, ...t}) => t);
}

/**
 * 캠페인 단위로 컨트랙트에 고정하는 해시.
 *
 * 옛 캠페인은 캠페인 규칙의 해시(`briefHash`)다. 미션 캠페인은 규칙이 항목에 있으므로
 * 예치 시점 항목들의 해시를 이은 값이다 — 판정은 항목 해시로 하고, 이건 기록이다.
 */
export function campaignRulesHash(campaign: Pick<Campaign, "terms" | "briefHash">): Hex {
  const missions = campaign.terms.flatMap((t) => (t.mission ? [t.mission] : []));
  return missions.length > 0 ? missionsRootHash(missions) : hex(campaign.briefHash);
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
  /**
   * 예치할 때 토큰에서 읽은 소수 자리.
   * 메타 어테스테이션에 같이 실어야 나중에 원화 환산을 되돌릴 수 있다.
   */
  decimals?: number;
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

  /*
   * 어테스터 주소가 없으면 예치하지 않는다. 예전에는 광고주 지갑을 대신 넣었는데,
   * 그러면 서버가 그 캠페인에 영영 지급하지 못하고 돈만 마감까지 묶인다
   * (USECASES.md §5.8-2). 설정 하나 빠진 걸 예치 뒤에 알 방법이 없다.
   */
  if (!isAddress(ATTESTOR_ADDRESS)) return {onChain: false, error: "attestor address is not configured"};
  const problem = missionTermsProblem(campaign.terms) ?? missionAccessProblem(campaign.access, campaign.terms);
  if (problem) return {onChain: false, error: problem};
  /* 새 캠페인은 전부 v2 다 (ESCROW-V2.md §7) */
  const accessV2 = ACCESS_V2[campaign.access];
  /* 판정기가 없는 항목에 예산을 넣지 않는다 — 나가지 못하고 묶이기만 한다 (R-A7). 목표 프리셋이 채워 넣었어도 */
  if (campaign.terms.some((t) => !t.mission && !t.live)) return {onChain: false, error: UNJUDGED_TERM};

  try {
    const decimals = await readDecimals(provider!, target!.address);
    const rate = campaign.tokenRate;

    /*
     * 승인 금액은 항목 예산을 토큰으로 내린 다음 더한다.
     * 원화 합계를 한 번에 환산하면 나머지 때문에 컨트랙트가 끌어가는 액수보다
     * 1 wei 모자랄 수 있다. 그러면 마지막 항목에서 InsufficientAllowance로 죽는다.
     */
    const budgets = campaign.terms.map((t) => toRaw(t.budget, rate, decimals));
    const amount = depositRaw(campaign, decimals);

    // 1) 이미 승인돼 있으면 건너뛴다 — 서명 한 번과 가스를 아낀다
    const allowanceRaw = (await provider!.request({
      method: "eth_call",
      params: [
        {
          to: hex(target!.address),
          data: encodeFunctionData({
            abi: ERC20,
            functionName: "allowance",
            args: [hex(account!), hex(ESCROW_V2_ADDRESS)],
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
              args: [hex(ESCROW_V2_ADDRESS), amount],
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
      category: b32(el.category),
      platform: b32(el.platform),
    };

    const terms = toChainTermsV2(campaign, budgets, rate, decimals);

    const data = encodeFunctionData({
      abi: abiV2,
      functionName: "createCampaign",
      args: [
        hex(target!.address),
        /*
         * 어테스터 — "조건이 충족됐다"를 선언할 수 있는 주소다.
         * 광고주 자신을 넣고 있었다. 그러면 광고주가 선언을 안 해 버리면 지급이
         * 영영 안 나간다 — 우리가 없앴다고 말하는 그 리스크가 그대로 살아난다.
         * 설정이 없으면 위에서 예치를 막는다 (광고주로 대신 채우지 않는다).
         */
        hex(ATTESTOR_ADDRESS),
        hex(campaignRulesHash(campaign)),
        BigInt(Math.floor(Date.now() / 1000) + campaign.deadlineDays * 86400),
        campaign.claimGraceDays * 86400,
        campaign.disputeWindowDays * 86400,
        /* 화면에서 고른 모집 방식을 그대로 올린다 (v2 번호) */
        accessV2,
        eligibility,
        terms,
        /*
         * 지명 목록은 비워서 올린다. 화면의 지명은 크리에이터 id인데 컨트랙트는
         * 주소를 받고, 아직 주소가 없는 사람이 대부분이다. 주소가 생기면
         * `addToAllowlist`로 나중에 넣는다 (브랜드가 부를 수 있다).
         */
        [],
      ],
    });

    const txHash = (await provider!.request({
      method: "eth_sendTransaction",
      params: [{from: account, to: hex(ESCROW_V2_ADDRESS), data}],
    })) as string;

    /* 영수증에서 campaignId를 뽑는다. 실패해도 예치 자체는 끝난 것이라 막지 않는다 */
    const onchainId = (await readCampaignId(txHash)) ?? undefined;
    return {txHash, onChain: true, onchainId, decimals};
  } catch (err) {
    return {onChain: false, error: txMessage(err, "the transaction failed")};
  }
}

/* ──────────────────── 캠페인 정보 공개 ────────────────────
 * 예치가 끝나면 제목·규칙·항목 이름을 EAS에 올린다. 이게 없으면 크리에이터
 * 화면에는 금액만 있는 캠페인으로 뜬다 (`campaignMeta.ts` 참조).
 * ───────────────────────────────────────────────────────── */

const EAS_ATTEST = parseAbi([
  "struct AttestationRequestData { address recipient; uint64 expirationTime; bool revocable; bytes32 refUID; bytes data; uint256 value; }",
  "struct AttestationRequest { bytes32 schema; AttestationRequestData data; }",
  "function attest(AttestationRequest request) payable returns (bytes32)",
]);

/**
 * 캠페인 정보를 광고주 지갑으로 발급한다.
 *
 * ⚠️ 서버가 대신 발급하지 않는다. 읽는 쪽이 `attester == campaigns(id).brand`로
 * 대조해서 위조를 걸러내기 때문에, 발급자가 광고주 본인이어야 그 대조가 성립한다.
 * 대가는 서명 한 번이 더 필요한 것이고, 얻는 건 목록을 우리 서버를 믿지 않고도
 * 검증할 수 있다는 점이다.
 *
 * 예치와 분리한 이유는 컨트랙트에 메타 인자가 없어서다. 여기서 실패해도 돈은
 * 이미 잠겨 있으므로, 화면은 나중에 다시 시도할 수 있게 둔다.
 */
export async function publishCampaignMeta(
  provider: EthereumProvider | null,
  account: string | null,
  campaign: Campaign,
  onchainId: number,
  /** 예치할 때 읽은 값. 없으면 토큰에서 다시 읽는다 (나중에 다시 시도하는 경우) */
  decimals?: number,
): Promise<{txHash?: string; error?: string}> {
  if (!CHAIN_ENABLED || !provider || !account) return {error: NO_WALLET};
  try {
    const target = tokenTarget(campaign);
    const dec = decimals ?? (target ? await readDecimals(provider, target.address) : 18);
    const meta = buildCampaignMeta(campaign, dec);
    const txHash = (await provider.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: account,
          to: hex(EAS_ADDRESS),
          data: encodeFunctionData({
            abi: EAS_ATTEST,
            functionName: "attest",
            args: [
              {
                schema: hex(CAMPAIGN_META_SCHEMA_UID),
                data: {
                  /* 수신자는 광고주 자신이다. 이 선언의 주인이 누구인지가 그대로 남는다 */
                  recipient: hex(account),
                  expirationTime: 0n,
                  /* 철회 가능하게 둔다 — 제목을 고치는 방법이 이것뿐이다 */
                  revocable: true,
                  refUID: `0x${"00".repeat(32)}`,
                  data: encodeCampaignMeta(onchainId, campaignRulesHash(campaign), meta),
                  value: 0n,
                },
              },
            ],
          }),
        },
      ],
    })) as string;
    /* 확정될 때까지 기다린다. 목록은 체인을 읽으므로, 안 기다리면 방금 만든 게 안 보인다 */
    await waitMined(provider, txHash);
    return {txHash};
  } catch (err) {
    return {error: txMessage(err, "publishing the campaign details failed")};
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
  if (!CHAIN_ENABLED || !provider || !account) return {error: NO_WALLET};
  if (!target?.mintable) return {error: NOT_MINTABLE};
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
    return {error: ((err as {message?: string})?.message ?? "minting failed").slice(0, 140)};
  }
}

/* ──────────────────── 시즌 관리 — 미션 추가 · 충전 · 회수 ────────────────────
 * 프로젝트 관리 화면(`/app/p/[slug]`)이 쓴다 (PROJECT-PAGES.md §6.4 · R-A3 · R-A4 · R-A5).
 * 셋 다 광고주(캠페인을 만든 지갑)만 부를 수 있다 — 컨트랙트가 `NotBrand` 로 막는다.
 * ───────────────────────────────────────────────────────────────────────── */

/*
 * `escrowAbi.json` 에는 `addTerm` · `refundUnreleased` 가 없다 (ABI 를 뽑은 뒤 컨트랙트에 생겼다).
 * Term 튜플은 그 파일의 `createCampaign` 에서 그대로 꺼낸다 — 손으로 다시 적으면 칸 순서가 어긋날 수 있다.
 */
const TERM_TUPLE = (abi as Array<{name?: string; inputs?: Array<{name: string}>}>)
  .find((f) => f.name === "createCampaign")!
  .inputs!.find((i) => i.name === "newTerms")!;
export const MANAGE_ABI = [
  {
    type: "function",
    name: "addTerm",
    stateMutability: "nonpayable",
    inputs: [{name: "campaignId", type: "uint256"}, {...TERM_TUPLE, name: "newTerm", type: "tuple"}],
    outputs: [{name: "termId", type: "uint256"}],
  },
  {
    type: "function",
    name: "topUp",
    stateMutability: "nonpayable",
    inputs: [
      {name: "campaignId", type: "uint256"},
      {name: "termId", type: "uint256"},
      {name: "amount", type: "uint128"},
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "refundUnreleased",
    stateMutability: "nonpayable",
    inputs: [{name: "campaignId", type: "uint256"}],
    outputs: [],
  },
  /* v2 2.1.0 부터 (MISSION-GAPS.md C1). v1 에는 없다 */
  {
    type: "function",
    name: "extendDeadline",
    stateMutability: "nonpayable",
    inputs: [
      {name: "campaignId", type: "uint256"},
      {name: "newDeadline", type: "uint64"},
    ],
    outputs: [],
  },
] as const;

/**
 * 관리 작업이 쓸 토큰 — **체인의 실제 예치 토큰**. 심볼로 고르면(`tokenTarget`) 광고주가 `USDT` 같은
 * 등록 심볼을 적었을 때 우리 테스트 토큰을 고른다 (M5 리뷰 M3).
 */
function manageToken(campaign: Campaign): string | null {
  return campaign.chainToken ?? tokenTarget(campaign)?.address ?? null;
}

/** 체인에 지금 몇 개의 항목이 있나 — 미션을 붙이기 전에 화면과 맞는지 본다 */
async function readTermCount(provider: EthereumProvider, campaignId: number): Promise<number> {
  if (isV2(campaignId)) {
    const data = encodeFunctionData({abi: abiV2, functionName: "campaigns", args: [BigInt(campaignId)]});
    const raw = (await provider.request({method: "eth_call", params: [{to: hex(ESCROW_V2_ADDRESS), data}, "latest"]})) as Hex;
    const out = decodeFunctionResult({abi: abiV2, functionName: "campaigns", data: raw}) as {termCount: number};
    return Number(out.termCount);
  }
  const data = encodeFunctionData({abi: CAMPAIGNS_ABI, functionName: "campaigns", args: [BigInt(campaignId)]});
  const raw = (await provider.request({method: "eth_call", params: [{to: hex(ESCROW_ADDRESS), data}, "latest"]})) as Hex;
  const out = decodeFunctionResult({abi: CAMPAIGNS_ABI, functionName: "campaigns", data: raw});
  return Number(out[4]);
}
const CAMPAIGNS_ABI = parseAbi([
  "function campaigns(uint256) view returns (address brand, uint64 deadline, uint8 access, bool cancelled, uint8 termCount, address token, uint32 claimGrace, uint32 disputeWindow, address attestor, bytes32 rulesHash, uint128 funded, uint128 released)",
]);

/** 에스크로가 끌어갈 만큼 승인돼 있게 한다. 모자라면 승인 서명이 한 번 뜬다 */
async function ensureAllowance(provider: EthereumProvider, account: string, token: string, amount: bigint, spender: string = ESCROW_ADDRESS) {
  const allowance = async () =>
    BigInt(
      ((await provider.request({
        method: "eth_call",
        params: [
          {to: hex(token), data: encodeFunctionData({abi: ERC20, functionName: "allowance", args: [hex(account), hex(spender)]})},
          "latest",
        ],
      })) as string) || "0x0",
    );
  if ((await allowance()) >= amount) return;
  const tx = (await provider.request({
    method: "eth_sendTransaction",
    params: [{from: account, to: hex(token), data: encodeFunctionData({abi: ERC20, functionName: "approve", args: [hex(spender), amount]})}],
  })) as string;
  await waitMined(provider, tx);
  /*
   * 영수증이 와도 다음 호출이 닿는 노드가 아직 승인을 못 봤을 수 있다 — 그러면 예치 견적이
   * 이유 없이 되돌려진다 (2026-10-08 실배포 · 넷 중 하나). 승인이 읽힐 때까지 기다린다.
   */
  for (let i = 0; i < ALLOWANCE_POLLS && (await allowance()) < amount; i++) await new Promise((f) => setTimeout(f, 1500));
}
const ALLOWANCE_POLLS = 20;

async function sendEscrow(provider: EthereumProvider, account: string, data: Hex, to: string = ESCROW_ADDRESS): Promise<string> {
  const tx = (await provider.request({method: "eth_sendTransaction", params: [{from: account, to: hex(to), data}]})) as string;
  await waitMined(provider, tx);
  return tx;
}

export type ManageResult = {ok: true; txHash: string} | {ok: false; error: string};

const fail = (err: unknown): ManageResult => ({ok: false, error: txMessage(err, "the transaction failed")});

/**
 * 진행 중인 시즌에 미션 하나를 붙인다. 예산만큼 토큰이 함께 예치된다.
 *
 * ⚠️ **메타를 먼저 올리고 이걸 부른다** (관리 화면 · M5 리뷰 H1). 거꾸로 하면 메타 발급이 실패했을 때
 * 예치된 미션이 영영 판정되지 않는다 — 미션 내용은 해시에서 되살릴 수 없다. 메타에 체인보다 항목이
 * 하나 더 있는 건 무해하다 (읽는 쪽은 체인에 있는 항목만 대조한다).
 *
 * 화면이 들고 있는 항목 수가 체인과 다르면 멈춘다 — 새 항목이 메타의 다른 자리에 붙는다.
 */
export async function addMissionTerm(
  provider: EthereumProvider | null,
  account: string | null,
  campaign: Campaign,
  term: Campaign["terms"][number],
): Promise<ManageResult> {
  if (!provider || !account || campaign.onchainId === undefined) return {ok: false, error: NO_WALLET};
  const all = [...campaign.terms, term];
  const problem = missionTermsProblem(all) ?? missionAccessProblem(campaign.access, all);
  if (problem) return {ok: false, error: problem};
  const token = manageToken(campaign);
  if (!token) return {ok: false, error: "no token address"};
  try {
    if ((await readTermCount(provider, campaign.onchainId)) !== campaign.terms.length) return {ok: false, error: STALE_TERMS};
    const decimals = await readDecimals(provider, token);
    const budget = toRaw(term.budget, campaign.tokenRate, decimals);
    const escrow = escrowFor(campaign.onchainId);
    await ensureAllowance(provider, account, token, budget, escrow);
    const one = {...campaign, terms: [term]};
    const data = isV2(campaign.onchainId)
      ? encodeFunctionData({
          abi: abiV2,
          functionName: "addTerm",
          args: [BigInt(campaign.onchainId), toChainTermsV2(one, [budget], campaign.tokenRate, decimals)[0]],
        })
      : encodeFunctionData({
          abi: MANAGE_ABI,
          functionName: "addTerm",
          args: [BigInt(campaign.onchainId), toChainTerms(one, [budget], campaign.tokenRate, decimals)[0]],
        });
    return {ok: true, txHash: await sendEscrow(provider, account, data, escrow)};
  } catch (err) {
    return fail(err);
  }
}

/** 미션 하나의 예산을 늘린다 (마감 + 청구 유예까지) */
export async function topUpTerm(
  provider: EthereumProvider | null,
  account: string | null,
  campaign: Campaign,
  termId: number,
  amount: number,
): Promise<ManageResult> {
  if (!provider || !account || campaign.onchainId === undefined) return {ok: false, error: NO_WALLET};
  const token = manageToken(campaign);
  if (!token) return {ok: false, error: "no token address"};
  if (!Number.isSafeInteger(amount) || amount <= 0) return {ok: false, error: "amount must be a positive whole number"};
  try {
    const decimals = await readDecimals(provider, token);
    const raw = toRaw(amount, campaign.tokenRate, decimals);
    const escrow = escrowFor(campaign.onchainId);
    await ensureAllowance(provider, account, token, raw, escrow);
    /* topUp · refundUnreleased 는 v1 · v2 시그니처가 같다 */
    const data = encodeFunctionData({abi: MANAGE_ABI, functionName: "topUp", args: [BigInt(campaign.onchainId), BigInt(termId), raw]});
    return {ok: true, txHash: await sendEscrow(provider, account, data, escrow)};
  } catch (err) {
    return fail(err);
  }
}

/** 마감 + 청구 유예가 지난 시즌의 남은 예산을 돌려받는다 */
export async function refundSeason(provider: EthereumProvider | null, account: string | null, campaign: Campaign): Promise<ManageResult> {
  if (!provider || !account || campaign.onchainId === undefined) return {ok: false, error: NO_WALLET};
  try {
    const data = encodeFunctionData({abi: MANAGE_ABI, functionName: "refundUnreleased", args: [BigInt(campaign.onchainId)]});
    return {ok: true, txHash: await sendEscrow(provider, account, data, escrowFor(campaign.onchainId))};
  } catch (err) {
    return fail(err);
  }
}

/** v1 캠페인은 마감을 못 늘린다 — 컨트랙트에 함수가 없다 */
export const NO_EXTEND_V1 = "v1 campaigns cannot extend the deadline";

/**
 * 마감을 늦춘다 (v2 `extendDeadline` · MISSION-GAPS.md C1). 늦추기만 되고, 이미 끝난 캠페인은 못 살린다 —
 * 컨트랙트가 막는다(`DeadlineNotLater` · `DeadlinePassed`). 회수 시점도 같이 늦어진다.
 *
 * 서명 한 번이다. 충전과 섞지 않는다 — 한 모달에서 서명 둘을 섞으면 무엇에 서명하는지 흐려진다 (피그마 N6b).
 */
export async function extendDeadline(
  provider: EthereumProvider | null,
  account: string | null,
  campaign: Campaign,
  newDeadlineSec: number,
): Promise<ManageResult> {
  if (!provider || !account || campaign.onchainId === undefined) return {ok: false, error: NO_WALLET};
  if (!isV2(campaign.onchainId)) return {ok: false, error: NO_EXTEND_V1};
  if (!Number.isSafeInteger(newDeadlineSec) || newDeadlineSec <= 0) return {ok: false, error: "deadline must be a unix time in seconds"};
  try {
    const data = encodeFunctionData({abi: MANAGE_ABI, functionName: "extendDeadline", args: [BigInt(campaign.onchainId), BigInt(newDeadlineSec)]});
    return {ok: true, txHash: await sendEscrow(provider, account, data, escrowFor(campaign.onchainId))};
  } catch (err) {
    return fail(err);
  }
}
