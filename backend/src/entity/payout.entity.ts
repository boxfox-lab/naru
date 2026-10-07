import {Column, Entity, Index, PrimaryGeneratedColumn, Unique} from "typeorm";

/**
 * 에스크로의 `Paid` 이벤트 한 건.
 *
 * ⚠️ **순위는 이걸로만 센다. 토큰 잔고로 세지 않는다.** NPT 는 누구나 발행할 수
 * 있어서(`MockToken.mint`) 잔고로 세면 직접 찍어서 1등을 한다 (USECASES.md F8).
 *
 * `Paid` 에는 units 가 없다 — 전환 수가 공개되면 광고주 매출을 역산할 수 있어서
 * 컨트랙트가 일부러 뺐다. 금액만 들어온다.
 */
@Entity("payout")
/* 재조직으로 꼬리를 겹쳐 다시 읽으므로, 같은 로그가 두 번 들어오는 것을 DB 가 막는다 */
@Unique("UQ_payout_log", ["txHash", "logIndex"])
export class Payout {
  @PrimaryGeneratedColumn("increment", {type: "bigint"})
  id: string;

  @Column({name: "campaign_id", type: "integer"})
  @Index("IDX_payout_campaign")
  campaignId: number;

  @Column({name: "term_id", type: "integer"})
  termId: number;

  /** 받은 지갑. **항상 소문자로 넣는다** — 대소문자가 섞이면 같은 사람이 둘로 센다 */
  @Column({type: "varchar", length: 42})
  @Index("IDX_payout_influencer")
  influencer: string;

  /**
   * 토큰 최소 단위 그대로.
   *
   * ⚠️ `numeric` 이고 TypeORM 은 이걸 **문자열**로 준다. `bigint` 로 바꿔 쓰고,
   * 자바스크립트 `number` 로 더하지 않는다 — 18 소수 토큰은 2^53 을 넘는다.
   */
  @Column({name: "amount_raw", type: "numeric", precision: 78, scale: 0})
  amountRaw: string;

  @Column({name: "block_number", type: "bigint"})
  @Index("IDX_payout_block")
  blockNumber: string;

  @Column({name: "log_index", type: "integer"})
  logIndex: number;

  @Column({name: "tx_hash", type: "varchar", length: 66})
  txHash: string;

  @Column({name: "indexed_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  indexedAt: Date;
}
