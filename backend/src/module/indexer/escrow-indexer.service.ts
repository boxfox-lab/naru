import {Injectable, Logger} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import {parseEventLogs, type Address, type Log} from "viem";
import {Repository} from "typeorm";
import {ESCROW_ADDRESS} from "@config/env";
import {Membership, Payout} from "@entity";
import {ESCROW_EVENTS_ABI} from "@module/chain/abi";
import {RpcService} from "@module/chain/rpc.service";
import {insertIgnoring} from "./insert-ignoring";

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
   *
   * ⚠️ v2 는 이 줄기의 주소를 바꾸는 게 아니라 **줄기를 하나 더 둔다**
   * (`EscrowV2IndexerService`). 주소를 바꾸면 v1 을 처음부터 다시 읽고 v1 을 잃는다.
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
    const paid = await insertIgnoring(this.payouts, paidRows);
    const joined = await insertIgnoring(this.memberships, joinedRows);
    return {paid, joined};
  }
}
