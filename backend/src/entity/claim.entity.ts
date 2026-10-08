import {Column, Entity, Index, PrimaryGeneratedColumn, Unique} from "typeorm";

/**
 * 에스크로 v2 의 `Claimed` 이벤트 한 건 — 쌓인 잔고를 실제로 받아 간 것.
 *
 * 잔고는 캠페인이 아니라 **(받는 사람, 토큰)** 으로 쌓이므로 여기에는 캠페인 id 가
 * 없다 (ESCROW-V2.md §3.2). `who` 는 잔고의 주인이고 `to` 는 실제로 받은 주소다 —
 * 다른 주소로 받을 수 있다 (§8 D6).
 */
@Entity("claim")
@Unique("UQ_claim_log", ["txHash", "logIndex"])
export class Claim {
  @PrimaryGeneratedColumn("increment", {type: "bigint"})
  id: string;

  /** 잔고의 주인. **항상 소문자** */
  @Column({type: "varchar", length: 42})
  @Index("IDX_claim_who")
  who: string;

  /** 받은 토큰. **항상 소문자** */
  @Column({type: "varchar", length: 42})
  token: string;

  /** 실제로 받은 주소. **항상 소문자.** `to` 는 SQL 예약어라 컬럼 이름을 바꿔 둔다 */
  @Column({name: "to_address", type: "varchar", length: 42})
  to: string;

  /** 토큰 최소 단위 그대로. `numeric` 이라 **문자열**로 온다 */
  @Column({name: "amount_raw", type: "numeric", precision: 78, scale: 0})
  amountRaw: string;

  @Column({name: "block_number", type: "bigint"})
  @Index("IDX_claim_block")
  blockNumber: string;

  @Column({name: "log_index", type: "integer"})
  logIndex: number;

  @Column({name: "tx_hash", type: "varchar", length: 66})
  txHash: string;

  @Column({name: "indexed_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  indexedAt: Date;
}
