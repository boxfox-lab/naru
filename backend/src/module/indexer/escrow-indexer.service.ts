import {Injectable, Logger} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import {parseEventLogs, type Address, type Log} from "viem";
import {ObjectLiteral, Repository} from "typeorm";
import type {QueryDeepPartialEntity} from "typeorm/query-builder/QueryPartialEntity";
import {ESCROW_ADDRESS} from "@config/env";
import {Membership, Payout} from "@entity";
import {ESCROW_EVENTS_ABI} from "@module/chain/abi";
import {RpcService} from "@module/chain/rpc.service";

/** 이번 구간에서 새로 들어온 행 수 */
export interface EscrowResult {
  paid: number;
  joined: number;
}

/**
 * 에스크로 이벤트를 `payout` · `membership` 으로 옮긴다.
 *
 * **토픽으로 거르지 않고 주소로만 받아서 파싱한다.** `Paid` 와 `Joined` 를 따로
 * 물으면 덩이당 요청이 두 배가 되는데, 쿼터가 걸리는 것은 요청 수다. 한 번
 * 받아서 메모리에서 가른다 (web 의 `readAllPaid` 와 같은 방식).
 */
@Injectable()
export class EscrowIndexerService {
  private readonly logger = new Logger(EscrowIndexerService.name);

  constructor(
    private readonly rpc: RpcService,
    @InjectRepository(Payout) private readonly payouts: Repository<Payout>,
    @InjectRepository(Membership) private readonly memberships: Repository<Membership>,
  ) {}

  /**
   * 이 스트림이 읽는 대상 — 커서가 이걸로 "같은 것을 읽던 커서인지" 를 판단한다.
   * 에스크로를 새로 배포하면(v2) 주소가 바뀌고, 그러면 처음부터 다시 읽는 게 맞다.
   */
  get scope(): string {
    return ESCROW_ADDRESS.toLowerCase();
  }

  async index(from: bigint, to: bigint): Promise<EscrowResult> {
    const raw = await this.rpc.getLogsChunked(from, to, (fromBlock, toBlock) =>
      this.rpc.client.getLogs({address: ESCROW_ADDRESS as Address, fromBlock, toBlock}),
    );

    const paidRows = parseEventLogs({
      abi: ESCROW_EVENTS_ABI,
      eventName: "Paid",
      logs: raw as Log[],
    }).map((l) => ({
      campaignId: Number(l.args.campaignId),
      termId: Number(l.args.termId),
      influencer: l.args.influencer.toLowerCase(),
      amountRaw: l.args.amount.toString(),
      blockNumber: (l.blockNumber ?? 0n).toString(),
      logIndex: l.logIndex ?? 0,
      txHash: l.transactionHash ?? "",
    }));

    const joinedRows = parseEventLogs({
      abi: ESCROW_EVENTS_ABI,
      eventName: "Joined",
      logs: raw as Log[],
    }).map((l) => ({
      campaignId: Number(l.args.campaignId),
      influencer: l.args.influencer.toLowerCase(),
      blockNumber: (l.blockNumber ?? 0n).toString(),
      logIndex: l.logIndex ?? 0,
      txHash: l.transactionHash ?? "",
    }));

    /*
     * 꼬리를 겹쳐 읽으므로 같은 로그가 다시 온다. `orIgnore` 로 조용히 버린다 —
     * 유니크 키가 `(tx_hash, log_index)` 라 같으면 같은 로그다.
     */
    const paid = await this.insertIgnoring(this.payouts, paidRows);
    const joined = await this.insertIgnoring(this.memberships, joinedRows);
    return {paid, joined};
  }

  /** 한 번에 넣는 행 수. 파라미터 상한(65535)에 걸리지 않게 끊는다 */
  private static readonly BATCH = 500;

  private async insertIgnoring<T extends ObjectLiteral>(
    repo: Repository<T>,
    rows: QueryDeepPartialEntity<T>[],
  ): Promise<number> {
    let inserted = 0;
    for (let i = 0; i < rows.length; i += EscrowIndexerService.BATCH) {
      const slice = rows.slice(i, i + EscrowIndexerService.BATCH);
      const result = await repo
        .createQueryBuilder()
        .insert()
        .values(slice)
        .orIgnore()
        .execute();
      /*
       * `ON CONFLICT DO NOTHING` 은 버린 행을 RETURNING 에 안 넣는다. 그래서
       * `raw` 의 길이가 실제로 새로 들어간 수다. `identifiers` 를 세면 안 된다 —
       * 생성 컬럼이 없는 테이블(uid 가 기본키인 attestation)에서 빈 객체가 온다.
       */
      inserted += Array.isArray(result.raw) ? result.raw.length : 0;
    }
    return inserted;
  }
}
