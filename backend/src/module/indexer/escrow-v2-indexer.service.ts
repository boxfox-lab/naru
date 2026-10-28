import {Injectable} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import {parseEventLogs, type Address, type Log} from "viem";
import {Repository} from "typeorm";
import {ESCROW_V2_ADDRESS} from "@config/env";
import {Accrual, Claim, DeadlineExtension, Membership} from "@entity";
import {ESCROW_V2_EVENTS_ABI} from "@module/chain/abi";
import {RpcService} from "@module/chain/rpc.service";
import {insertIgnoring} from "./insert-ignoring";

/** 이번 구간에서 새로 들어온 행 수 */
export interface EscrowV2Result {
  accrued: number;
  claimed: number;
  joined: number;
  extended: number;
}

/**
 * 에스크로 v2 이벤트를 `accrual` · `claim` · `membership` 으로 옮긴다.
 *
 * v1 줄기(`EscrowIndexerService`)와 **커서가 따로다** (`escrow-v2`). v1 과 v2 는 같이
 * 산다 (ESCROW-V2.md §7) — v1 줄기의 주소를 v2 로 바꾸면 v1 을 처음부터 다시 읽고
 * 그 사이 v1 이벤트를 잃는다.
 *
 * `Joined` 는 v1 과 같은 `membership` 에 넣는다. v2 캠페인 id 는 1,000,000 부터라
 * 안 겹치고, 그래서 `/v1/joined/counts` 를 고치지 않아도 v2 참여가 같이 센다.
 *
 * v1 과 같이 **토픽으로 거르지 않고 주소로만 받아서 파싱한다** — 이벤트마다 따로
 * 물으면 덩이당 요청이 세 배가 되는데, 쿼터가 걸리는 것은 요청 수다.
 */
@Injectable()
export class EscrowV2IndexerService {
  constructor(
    private readonly rpc: RpcService,
    @InjectRepository(Accrual) private readonly accruals: Repository<Accrual>,
    @InjectRepository(Claim) private readonly claims: Repository<Claim>,
    @InjectRepository(Membership) private readonly memberships: Repository<Membership>,
    @InjectRepository(DeadlineExtension) private readonly extensions: Repository<DeadlineExtension>,
  ) {}

  /** `ESCROW_V2_ADDRESS` 가 비어 있으면 이 줄기는 건너뛴다 */
  get enabled(): boolean {
    return ESCROW_V2_ADDRESS.length > 0;
  }

  /** 이 줄기가 읽는 대상 — 주소가 바뀌면(재배포) 처음부터 다시 읽는다 (`Cursor.scope`) */
  get scope(): string {
    return ESCROW_V2_ADDRESS.toLowerCase();
  }

  async index(from: bigint, to: bigint): Promise<EscrowV2Result> {
    const raw = (await this.rpc.getLogsChunked(from, to, (fromBlock, toBlock) =>
      this.rpc.client.getLogs({address: ESCROW_V2_ADDRESS as Address, fromBlock, toBlock}),
    )) as Log[];

    const accrued = await insertIgnoring(this.accruals, accrualRows(raw));
    const claimed = await insertIgnoring(this.claims, claimRows(raw));
    const joined = await insertIgnoring(this.memberships, joinedRows(raw));
    const extended = await insertIgnoring(this.extensions, deadlineRows(raw));
    return {accrued, claimed, joined, extended};
  }
}

/* 아래 셋은 순수 함수다 — 로그를 행으로 바꾸기만 한다. 주소는 전부 소문자로 넣는다 */

const position = (l: Log) => ({
  blockNumber: (l.blockNumber ?? 0n).toString(),
  logIndex: l.logIndex ?? 0,
  txHash: l.transactionHash ?? "",
});

export function accrualRows(logs: Log[]) {
  return parseEventLogs({abi: ESCROW_V2_EVENTS_ABI, eventName: "Accrued", logs}).map((l) => ({
    campaignId: Number(l.args.campaignId),
    termId: Number(l.args.termId),
    influencer: l.args.influencer.toLowerCase(),
    amountRaw: l.args.amount.toString(),
    uid: l.args.uid.toLowerCase(),
    ...position(l),
  }));
}

export function claimRows(logs: Log[]) {
  return parseEventLogs({abi: ESCROW_V2_EVENTS_ABI, eventName: "Claimed", logs}).map((l) => ({
    who: l.args.who.toLowerCase(),
    token: l.args.token.toLowerCase(),
    to: l.args.to.toLowerCase(),
    amountRaw: l.args.amount.toString(),
    ...position(l),
  }));
}

export function joinedRows(logs: Log[]) {
  return parseEventLogs({abi: ESCROW_V2_EVENTS_ABI, eventName: "Joined", logs}).map((l) => ({
    campaignId: Number(l.args.campaignId),
    influencer: l.args.influencer.toLowerCase(),
    ...position(l),
  }));
}

export function deadlineRows(logs: Log[]) {
  return parseEventLogs({abi: ESCROW_V2_EVENTS_ABI, eventName: "DeadlineExtended", logs}).map((l) => ({
    campaignId: Number(l.args.campaignId),
    fromDeadline: l.args.from.toString(),
    toDeadline: l.args.to.toString(),
    ...position(l),
  }));
}
