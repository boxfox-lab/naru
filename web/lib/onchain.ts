import {
  createPublicClient,
  defineChain,
  encodeFunctionData,
  http,
  parseAbi,
  parseEventLogs,
  type Address,
  type Hex,
} from "viem";
import {CHAIN_ENABLED, ESCROW_ADDRESS, GIWA_SEPOLIA, type EthereumProvider} from "./chain";

/**
 * 온체인 읽기·쓰기.
 *
 * 화면에 뜨는 숫자를 로컬 상태가 아니라 컨트랙트에서 가져온다.
 * 예치액·집행액·내가 받은 건수는 전부 여기서 읽는다 — 로컬과 어긋나면
 * 체인이 맞다. 컨트랙트가 자금의 유일한 출처이기 때문이다.
 *
 * ⚠️ 앱의 `cmp_seed` 같은 문자열 id는 체인에 없다. 체인은 `uint256 campaignId`를 쓴다.
 * 그 다리가 `Campaign.onchainId`이고, 예치 트랜잭션 영수증에서 뽑는다(`readCampaignId`).
 * 다리가 없는 캠페인은 온체인 정보를 못 보여준다 — 지어내지 않는다.
 */

const giwa = defineChain({
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [GIWA_SEPOLIA.rpc]}},
  blockExplorers: {default: {name: "Blockscout", url: GIWA_SEPOLIA.explorer}},
});

export const ESCROW_ABI = parseAbi([
  "function campaigns(uint256) view returns (address brand, uint64 deadline, uint8 access, bool cancelled, uint8 termCount, address token, uint32 claimGrace, uint32 disputeWindow, address attestor, bytes32 rulesHash, uint128 funded, uint128 released)",
  "function terms(uint256, uint256) view returns (bytes32 schema, bytes32 briefHash, uint128 unitPrice, uint120 maxUnitsPerInfluencer, bool requirePreApproval, uint128 budget, uint128 spent, address verifier, uint64 retentionPeriod)",
  "function joined(uint256, address) view returns (bool)",
  "function unitsClaimed(uint256, uint256, address) view returns (uint128)",
  "function frozen(uint256, address) view returns (bool)",
  "function usedAttestation(bytes32) view returns (bool)",
  "function joinCampaign(uint256 campaignId, bytes32 credentialUid)",
  "function pay(uint256 campaignId, uint256 termId, bytes32 ref)",
  "event CampaignCreated(uint256 indexed campaignId, address indexed brand, address token, uint256 funded, bytes32 rulesHash)",
  "event Joined(uint256 indexed campaignId, address indexed influencer)",
  "event Paid(uint256 indexed campaignId, uint256 indexed termId, address indexed influencer, uint256 amount)",
]);

/** 데모 토큰은 18 decimals. 화면 금액(원)과 온체인 수량 사이 환산 */
const UNIT = 10n ** 18n;
export const toWon = (raw: bigint) => Number(raw / UNIT);

function client() {
  return createPublicClient({chain: giwa, transport: http(GIWA_SEPOLIA.rpc)});
}

function escrow(): Address {
  return ESCROW_ADDRESS as Address;
}

/* ─────────────────────────────── 읽기 ─────────────────────────────── */

export interface OnchainCampaign {
  brand: Address;
  token: Address;
  /** 예치 총액 (원 환산) */
  funded: number;
  /** 이미 나간 금액 (원 환산) */
  released: number;
  cancelled: boolean;
  termCount: number;
  deadline: number;
  attestor: Address;
}

export interface OnchainTerm {
  index: number;
  unitPrice: number;
  budget: number;
  spent: number;
  maxUnitsPerInfluencer: number;
  requirePreApproval: boolean;
  retentionDays: number;
}

/** 캠페인 한 건의 현재 상태. 못 읽으면 null (지어내지 않는다) */
export async function readCampaign(id: number): Promise<OnchainCampaign | null> {
  if (!CHAIN_ENABLED) return null;
  try {
    const c = await client().readContract({
      address: escrow(),
      abi: ESCROW_ABI,
      functionName: "campaigns",
      args: [BigInt(id)],
    });
    /* 존재하지 않는 id는 0으로 채워져 돌아온다 */
    if (c[0] === "0x0000000000000000000000000000000000000000") return null;
    return {
      brand: c[0],
      deadline: Number(c[1]),
      cancelled: c[3],
      termCount: Number(c[4]),
      token: c[5],
      attestor: c[8],
      funded: toWon(c[10]),
      released: toWon(c[11]),
    };
  } catch {
    return null;
  }
}

export async function readTerms(id: number, count: number): Promise<OnchainTerm[]> {
  if (!CHAIN_ENABLED || count <= 0) return [];
  try {
    const rows = await Promise.all(
      Array.from({length: count}, (_, i) =>
        client().readContract({
          address: escrow(),
          abi: ESCROW_ABI,
          functionName: "terms",
          args: [BigInt(id), BigInt(i)],
        }),
      ),
    );
    return rows.map((t, index) => ({
      index,
      unitPrice: toWon(t[2]),
      maxUnitsPerInfluencer: Number(t[3]),
      requirePreApproval: t[4],
      budget: toWon(t[5]),
      spent: toWon(t[6]),
      retentionDays: Math.round(Number(t[8]) / 86400),
    }));
  } catch {
    return [];
  }
}

/** 이 주소가 참여했는가 · 동결됐는가 */
export async function readMembership(id: number, who: Address) {
  if (!CHAIN_ENABLED) return null;
  try {
    const [isJoined, isFrozen] = await Promise.all([
      client().readContract({address: escrow(), abi: ESCROW_ABI, functionName: "joined", args: [BigInt(id), who]}),
      client().readContract({address: escrow(), abi: ESCROW_ABI, functionName: "frozen", args: [BigInt(id), who]}),
    ]);
    return {joined: isJoined, frozen: isFrozen};
  } catch {
    return null;
  }
}

export interface OnchainPayout {
  termId: number;
  amount: number;
  txHash: Hex;
  blockNumber: bigint;
}

/**
 * 이 주소가 이 캠페인에서 실제로 받아간 내역.
 * `Paid` 이벤트에는 units가 없다 — 전환 수가 공개되면 브랜드 매출을 역산할 수 있어서
 * 컨트랙트가 일부러 뺐다. 그래서 금액만 보여준다.
 */
export async function readPayouts(id: number, who: Address): Promise<OnchainPayout[]> {
  if (!CHAIN_ENABLED) return [];
  try {
    const raw = await client().getLogs({
      address: escrow(),
      fromBlock: 0n,
      toBlock: "latest",
    });
    /* 토픽으로 거르지 않고 받아서 파싱한다 — ABI 항목을 타입으로 좁히는 것보다 단순하다 */
    const logs = parseEventLogs({abi: ESCROW_ABI, eventName: "Paid", logs: raw});
    return logs
      .filter(
        (l) =>
          l.args.campaignId === BigInt(id) &&
          l.args.influencer.toLowerCase() === who.toLowerCase(),
      )
      .map((l) => ({
        termId: Number(l.args.termId),
        amount: toWon(l.args.amount),
        txHash: l.transactionHash,
        blockNumber: l.blockNumber,
      }));
  } catch {
    return [];
  }
}

/* ─────────────────────────────── 쓰기 ─────────────────────────────── */

/**
 * 예치 트랜잭션 영수증에서 온체인 campaignId를 뽑는다.
 * 이게 없으면 이후 어떤 읽기도 붙일 수 없다.
 */
export async function readCampaignId(txHash: string): Promise<number | null> {
  if (!CHAIN_ENABLED) return null;
  try {
    const receipt = await client().waitForTransactionReceipt({hash: txHash as Hex});
    const logs = parseEventLogs({abi: ESCROW_ABI, eventName: "CampaignCreated", logs: receipt.logs});
    const first = logs[0];
    return first ? Number(first.args.campaignId) : null;
  } catch {
    return null;
  }
}

export interface TxResult {
  txHash?: string;
  error?: string;
}

async function send(
  provider: EthereumProvider,
  account: string,
  data: Hex,
): Promise<TxResult> {
  try {
    const txHash = (await provider.request({
      method: "eth_sendTransaction",
      params: [{from: account, to: escrow(), data}],
    })) as string;
    return {txHash};
  } catch (err) {
    const message = (err as {message?: string})?.message ?? "트랜잭션이 실패했습니다";
    return {error: message.slice(0, 160)};
  }
}

/**
 * 캠페인 참여.
 *
 * 참여자는 `credentialUid` 어테스테이션의 recipient로 정해진다 — 보내는 사람이 아니다.
 * 그래서 크리에이터 대신 우리가 대신 내줄 수 있다(§6: 크리에이터 화면에 지갑이 없다).
 * 크리에이터가 직접 서명하게 하려면 그 사람의 지갑을 여기 넘기면 된다.
 */
export function joinCampaign(
  provider: EthereumProvider,
  account: string,
  campaignId: number,
  credentialUid: string,
) {
  return send(
    provider,
    account,
    encodeFunctionData({
      abi: ESCROW_ABI,
      functionName: "joinCampaign",
      args: [BigInt(campaignId), credentialUid as Hex],
    }),
  );
}

/**
 * 정산 청구.
 *
 * `ref`는 어테스터가 발급한 EAS 어테스테이션 UID다. 수취인도 거기서 나온다 —
 * 즉 이 트랜잭션을 누가 보내든 돈은 어테스테이션의 recipient에게 간다.
 */
export function claimPayout(
  provider: EthereumProvider,
  account: string,
  campaignId: number,
  termId: number,
  refUid: string,
) {
  return send(
    provider,
    account,
    encodeFunctionData({
      abi: ESCROW_ABI,
      functionName: "pay",
      args: [BigInt(campaignId), BigInt(termId), refUid as Hex],
    }),
  );
}
