import {Column, Entity, Index, PrimaryGeneratedColumn, Unique} from "typeorm";

/**
 * 에스크로 v2 의 `Accrued` 이벤트 한 건 — 증명이 들어와 잔고에 쌓인 것.
 *
 * v1 의 `Paid`(`payout`)와 같은 자리다. 다른 점은 **돈이 아직 지갑에 안 갔다**는 것이다 —
 * 받기(`Claimed` → `claim`)는 받는 사람이 원할 때 따로 한다 (ESCROW-V2.md §2).
 *
 * ⚠️ **순위는 `payout` + `accrual` 로 센다.** 받기로 세면 안 받은 사람이 순위에서 빠지고,
 * 토큰 잔고로 세면 NPT 를 직접 찍어서 1등을 한다 (USECASES.md F8).
 *
 * `amount` 는 실제 적립액이다. 증명의 units 와 다를 수 있다 (상한 · 예산 절삭).
 */
@Entity("accrual")
/* 재조직으로 꼬리를 겹쳐 다시 읽으므로, 같은 로그가 두 번 들어오는 것을 DB 가 막는다 */
@Unique("UQ_accrual_log", ["txHash", "logIndex"])
export class Accrual {
  @PrimaryGeneratedColumn("increment", {type: "bigint"})
  id: string;

  /** v2 캠페인 id 는 1,000,000 부터라 v1 과 안 겹친다 (ESCROW-V2.md §7) */
  @Column({name: "campaign_id", type: "integer"})
  @Index("IDX_accrual_campaign")
  campaignId: number;

  @Column({name: "term_id", type: "integer"})
  termId: number;

  /** 적립받은 지갑. **항상 소문자로 넣는다** — 대소문자가 섞이면 같은 사람이 둘로 센다 */
  @Column({type: "varchar", length: 42})
  @Index("IDX_accrual_influencer")
  influencer: string;

  /**
   * 토큰 최소 단위 그대로.
   *
   * ⚠️ `numeric` 이고 TypeORM 은 이걸 **문자열**로 준다. 자바스크립트 `number` 로
   * 더하지 않는다 — 18 소수 토큰은 2^53 을 넘는다.
   */
  @Column({name: "amount_raw", type: "numeric", precision: 78, scale: 0})
  amountRaw: string;

  /** 적립 근거가 된 성과 어테스테이션 uid. **항상 소문자** */
  @Column({type: "varchar", length: 66})
  uid: string;

  @Column({name: "block_number", type: "bigint"})
  @Index("IDX_accrual_block")
  blockNumber: string;

  @Column({name: "log_index", type: "integer"})
  logIndex: number;

  @Column({name: "tx_hash", type: "varchar", length: 66})
  txHash: string;

  @Column({name: "indexed_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  indexedAt: Date;
}
