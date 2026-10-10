import type {MigrationInterface, QueryRunner} from "typeorm";

/**
 * 미션 제출 (`mission_submission`). 체인에서 다시 만들 수 없는 첫 표다 — 지우면 제출이 사라진다.
 * 기존 표 · 커서는 건드리지 않는다.
 */
export class MissionSubmission1760500000000 implements MigrationInterface {
  name = "MissionSubmission1760500000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "mission_submission" (
        "id"          bigserial     NOT NULL,
        "campaign_id" integer       NOT NULL,
        "term_id"     integer       NOT NULL,
        "address"     varchar(42)   NOT NULL,
        "url"         varchar(300)  NOT NULL,
        "note"        varchar(500)  NOT NULL DEFAULT '',
        "created_at"  timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_mission_submission" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_mission_submission" UNIQUE ("campaign_id", "term_id", "address", "url")
      )
    `);
    /* 프로젝트가 캠페인 단위로 최신순으로 본다 */
    await queryRunner.query(
      `CREATE INDEX "IDX_mission_submission_campaign_created" ON "mission_submission" ("campaign_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "mission_submission"`);
  }
}
