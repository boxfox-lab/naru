import {Column, Entity, Index, PrimaryGeneratedColumn, Unique} from "typeorm";

/**
 * 에스크로의 `Joined` 이벤트 한 건.
 *
 * 랜딩의 "남은 자리"를 이걸로 센다. 전에는 요청마다 전체 이력을 훑다가 쿼터에
 * 막혀 0 으로 굳었고, 자리가 다 찬 것처럼 보였다 (CLAUDE.md §알려진 함정).
 */
@Entity("membership")
@Unique("UQ_membership_log", ["txHash", "logIndex"])
export class Membership {
  @PrimaryGeneratedColumn("increment", {type: "bigint"})
  id: string;

  @Column({name: "campaign_id", type: "integer"})
  @Index("IDX_membership_campaign")
  campaignId: number;

  /** 참여한 지갑. **항상 소문자** */
  @Column({type: "varchar", length: 42})
  @Index("IDX_membership_influencer")
  influencer: string;

  @Column({name: "block_number", type: "bigint"})
  blockNumber: string;

  @Column({name: "log_index", type: "integer"})
  logIndex: number;

  @Column({name: "tx_hash", type: "varchar", length: 66})
  txHash: string;

  @Column({name: "indexed_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  indexedAt: Date;
}
