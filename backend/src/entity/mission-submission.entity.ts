import {Column, Entity, Index, PrimaryGeneratedColumn, Unique} from "typeorm";

/**
 * 프로젝트가 직접 확인하는 미션(manual)에 참여자가 낸 링크 한 건.
 *
 * 체인에서 온 값이 아니라 **이 서버가 처음 받는 쓰기**다. 지급은 여기서 하지 않는다 —
 * 프로젝트가 이 목록을 보고 web 에서 지급한다. 누가 냈는지는 지갑 서명으로 서버가 직접
 * 확인한다 (`SubmissionService`). web 과 나눠 가진 비밀이 없어서다.
 */
@Entity("mission_submission")
/* 같은 사람이 같은 링크를 다시 내면 새 행이 아니라 앞의 것을 돌려준다 (멱등) */
@Unique("UQ_mission_submission", ["campaignId", "termId", "address", "url"])
@Index("IDX_mission_submission_campaign_created", ["campaignId", "createdAt"])
export class MissionSubmission {
  @PrimaryGeneratedColumn("increment", {type: "bigint"})
  id: string;

  @Column({name: "campaign_id", type: "integer"})
  campaignId: number;

  @Column({name: "term_id", type: "integer"})
  termId: number;

  /** 서명한 지갑. **항상 소문자** — 섞이면 같은 사람의 상한이 둘로 갈린다 */
  @Column({type: "varchar", length: 42})
  address: string;

  /** 서명한 문자열 그대로. 정규화하면 서명과 저장값이 어긋난다 */
  @Column({type: "varchar", length: 300})
  url: string;

  @Column({type: "varchar", length: 500, default: ""})
  note: string;

  @Column({name: "created_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  createdAt: Date;
}
