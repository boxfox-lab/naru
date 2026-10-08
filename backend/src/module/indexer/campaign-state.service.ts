import {Injectable, Logger} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import type {Address} from "viem";
import {Repository} from "typeorm";
import {ESCROW_ADDRESS, ESCROW_V2_ADDRESS, MULTICALL3_ADDRESS} from "@config/env";
import {CampaignState, type TermState} from "@entity";
import {ESCROW_STATE_ABI, ESCROW_V2_STATE_ABI} from "@module/chain/abi";
import {RpcService} from "@module/chain/rpc.service";

/** v2 캠페인 id 는 여기서 시작한다 (`CampaignEscrowV2.initialize`) — v1 과 안 겹친다 */
export const V2_FIRST_CAMPAIGN_ID = 1_000_000;

/** v2 의 모집 방식 번호 → v1 번호. v2 는 Open 이 없다 (Allowlist 0 · Reputation 1) */
const V2_ACCESS_TO_V1 = [1, 2];

/** Multicall3 한 번에 실을 calldata 바이트. 캠페인 수십 건이면 요청 한두 번이다 */
const MULTICALL_BATCH_BYTES = 16_384;

const ZERO = "0x0000000000000000000000000000000000000000";

/**
 * 캠페인 상태를 통째로 찍어 `campaign_state` 에 덮어쓴다 — 색인기 틱마다 (`IndexerService`).
 *
 * 이벤트로 따라가지 않고 **매번 전부 읽는다.** 예산 · 지출 · 취소 · 충전 · 환불이 전부 상태라 이벤트마다
 * 무엇이 바뀌는지 맞추는 것보다 통째로 읽는 쪽이 틀릴 데가 없다. Multicall3 로 묶으면 캠페인 수와
 * 무관하게 요청 2~3번이다 (개수 · 본문 · 항목). 같은 블록을 지정해 읽으므로 한 장면이다.
 *
 * ⚠️ 못 읽으면 던진다 — 표를 비우지 않는다. 지난 장면이 그대로 남고 `block_number` 가 얼마나 낡았는지 말해 준다.
 */
@Injectable()
export class CampaignStateService {
  private readonly logger = new Logger(CampaignStateService.name);

  constructor(
    private readonly rpc: RpcService,
    @InjectRepository(CampaignState) private readonly states: Repository<CampaignState>,
  ) {}

  async snapshot(blockNumber: bigint): Promise<number> {
    const v1 = ESCROW_ADDRESS as Address;
    const v2 = ESCROW_V2_ADDRESS ? (ESCROW_V2_ADDRESS as Address) : null;
    const call = <T>(contracts: readonly unknown[]): Promise<T[]> =>
      contracts.length === 0
        ? Promise.resolve([])
        : (this.rpc.client.multicall({
            contracts: contracts as never,
            allowFailure: false,
            blockNumber,
            multicallAddress: MULTICALL3_ADDRESS as Address,
            batchSize: MULTICALL_BATCH_BYTES,
          }) as Promise<T[]>);

    /* 1. 몇 건인가 */
    const [n1, n2] = await call<bigint>([
      {address: v1, abi: ESCROW_STATE_ABI, functionName: "nextCampaignId"},
      ...(v2 ? [{address: v2, abi: ESCROW_V2_STATE_ABI, functionName: "nextCampaignId"}] : []),
    ]);
    const ids = campaignIds(Number(n1), v2 ? Number(n2) : V2_FIRST_CAMPAIGN_ID);
    if (ids.length === 0) return 0;

    /* 2. 본문 · 자격 */
    const target = (id: number) =>
      id >= V2_FIRST_CAMPAIGN_ID
        ? {address: v2!, abi: ESCROW_V2_STATE_ABI}
        : {address: v1, abi: ESCROW_STATE_ABI};
    const heads = await call<unknown>(
      ids.flatMap((id) => [
        {...target(id), functionName: "campaigns", args: [BigInt(id)]},
        {...target(id), functionName: "eligibility", args: [BigInt(id)]},
      ]),
    );
    const parsed = ids.map((id, i) => ({
      id,
      campaign: normalizeCampaign(id, heads[i * 2]),
      eligibility: normalizeEligibility(id, heads[i * 2 + 1]),
    }));

    /* 3. 항목 */
    const termCalls = parsed.flatMap(({id, campaign}) =>
      Array.from({length: campaign.termCount}, (_, t) => ({...target(id), functionName: "terms", args: [BigInt(id), BigInt(t)]})),
    );
    const termRows = await call<unknown>(termCalls);

    let cursor = 0;
    const rows: Partial<CampaignState>[] = [];
    for (const {id, campaign, eligibility} of parsed) {
      const terms = termRows.slice(cursor, cursor + campaign.termCount).map((t) => normalizeTerm(id, t));
      cursor += campaign.termCount;
      /* 없는 번호는 빈 구조체가 온다. 개수 안쪽이라 없을 수 없지만, 들어오면 넣지 않는다 */
      if (campaign.brand === ZERO) continue;
      rows.push({...campaign.row, ...eligibility, terms, blockNumber: blockNumber.toString(), updatedAt: new Date()});
    }

    /* 빈 배열 upsert 는 TypeORM 이 던진다 */
    if (rows.length > 0) await this.states.upsert(rows as CampaignState[], ["campaignId"]);
    return rows.length;
  }
}

/** v1 0…n1-1 · v2 1,000,000…n2-1 */
export function campaignIds(nextV1: number, nextV2: number): number[] {
  return [
    ...Array.from({length: nextV1}, (_, i) => i),
    ...Array.from({length: Math.max(0, nextV2 - V2_FIRST_CAMPAIGN_ID)}, (_, i) => V2_FIRST_CAMPAIGN_ID + i),
  ];
}

/* ─────────── 체인 값 → 행. v2 를 v1 모양으로 맞춘다 (web 의 `campaignTuple` · `termTuple` 과 같다) ─────────── */

type V1Campaign = readonly [Address, bigint, number, boolean, number, Address, number, number, Address, `0x${string}`, bigint, bigint];
interface V2Campaign {
  brand: Address;
  deadline: bigint;
  access: number;
  cancelled: boolean;
  termCount: number;
  token: Address;
  claimGrace: number;
  disputeWindow: number;
  attestor: Address;
  rulesHash: `0x${string}`;
  funded: bigint;
  accrued: bigint;
}

export function normalizeCampaign(id: number, raw: unknown) {
  const v2 = id >= V2_FIRST_CAMPAIGN_ID;
  const c: V2Campaign = v2
    ? (raw as V2Campaign)
    : (() => {
        const t = raw as V1Campaign;
        return {
          brand: t[0], deadline: t[1], access: t[2], cancelled: t[3], termCount: t[4], token: t[5],
          claimGrace: t[6], disputeWindow: t[7], attestor: t[8], rulesHash: t[9], funded: t[10], accrued: t[11],
        };
      })();
  return {
    brand: c.brand,
    termCount: Number(c.termCount),
    row: {
      campaignId: id,
      version: v2 ? 2 : 1,
      brand: c.brand.toLowerCase(),
      deadline: c.deadline.toString(),
      access: v2 ? (V2_ACCESS_TO_V1[Number(c.access)] ?? 0) : Number(c.access),
      cancelled: c.cancelled,
      token: c.token.toLowerCase(),
      claimGrace: Number(c.claimGrace),
      disputeWindow: Number(c.disputeWindow),
      attestor: c.attestor.toLowerCase(),
      rulesHash: c.rulesHash.toLowerCase(),
      fundedRaw: c.funded.toString(),
      /* v1 `released` · v2 `accrued` — 나간 것 = 적립된 것 */
      releasedRaw: c.accrued.toString(),
    },
  };
}

export function normalizeEligibility(id: number, raw: unknown) {
  if (id >= V2_FIRST_CAMPAIGN_ID) {
    const e = raw as {minScore: number; minFollowers: bigint; category: string; platform: string};
    return {minScore: Number(e.minScore), minFollowers: e.minFollowers.toString(), category: e.category.toLowerCase(), platform: e.platform.toLowerCase()};
  }
  const e = raw as readonly [number, number, bigint, bigint, string, string];
  return {minScore: Number(e[0]), minFollowers: e[2].toString(), category: e[4].toLowerCase(), platform: e[5].toLowerCase()};
}

export function normalizeTerm(id: number, raw: unknown): TermState {
  if (id >= V2_FIRST_CAMPAIGN_ID) {
    const t = raw as {briefHash: string; unitPrice: bigint; maxUnitsPerInfluencer: bigint; requirePreApproval: boolean; budget: bigint; spent: bigint; retentionPeriod: bigint};
    return {
      briefHash: t.briefHash.toLowerCase(),
      unitPriceRaw: t.unitPrice.toString(),
      maxUnits: Number(t.maxUnitsPerInfluencer),
      requirePreApproval: t.requirePreApproval,
      budgetRaw: t.budget.toString(),
      spentRaw: t.spent.toString(),
      retentionPeriod: Number(t.retentionPeriod),
    };
  }
  const t = raw as readonly [string, string, bigint, bigint, boolean, bigint, bigint, string, bigint];
  return {
    briefHash: t[1].toLowerCase(),
    unitPriceRaw: t[2].toString(),
    maxUnits: Number(t[3]),
    requirePreApproval: t[4],
    budgetRaw: t[5].toString(),
    spentRaw: t[6].toString(),
    retentionPeriod: Number(t[8]),
  };
}
