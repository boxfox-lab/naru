import {Column, Entity, Index, PrimaryGeneratedColumn, Unique} from "typeorm";

/**
 * 에스크로 v2 의 `DeadlineExtended` 한 건 — 광고주가 마감을 늦췄다 (v2 2.1.0 · MISSION-GAPS.md C1).
 *
 * 왜 따로 들고 있나: 체인에는 **지금 마감**만 있고 언제 열렸는지가 없다. web 은 개설 시점을
 * `마감 − 메타의 기간(일)` 으로 역산하는데(`campaignFromChain`), 마감을 늘리면 개설이 그만큼 뒤로 밀린다 —
 * 하루 평균이 부풀고 매일 체크인의 첫날이 바뀐다. 첫 늘리기의 `from` 이 원래 마감이다.
 */
@Entity("deadline_extension")
@Unique("UQ_deadline_extension_log", ["txHash", "logIndex"])
export class DeadlineExtension {
  @PrimaryGeneratedColumn("increment", {type: "bigint"})
  id: string;

  @Column({name: "campaign_id", type: "integer"})
  @Index("IDX_deadline_extension_campaign")
  campaignId: number;

  /** 초 */
  @Column({name: "from_deadline", type: "bigint"})
  fromDeadline: string;

  /** 초 */
  @Column({name: "to_deadline", type: "bigint"})
  toDeadline: string;

  @Column({name: "block_number", type: "bigint"})
  blockNumber: string;

  @Column({name: "log_index", type: "integer"})
  logIndex: number;

  @Column({name: "tx_hash", type: "varchar", length: 66})
  txHash: string;

  @Column({name: "indexed_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  indexedAt: Date;
}
