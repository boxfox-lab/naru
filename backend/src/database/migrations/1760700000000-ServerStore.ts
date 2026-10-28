import type {MigrationInterface, QueryRunner} from "typeorm";

/**
 * web 서버 상태를 옮겨 오는 표 둘 (MISSION-GAPS.md D2) + 제출 판정 칸 (C2).
 *
 * `mission_submission` 에 상태를 붙인다 — 기존 행은 전부 `pending` 이다. 지급은 체인 적립으로 따로 판정하므로
 * (`SubmissionService.list`) 여기에 `paid` 를 적지 않는다. 사람이 적는 것은 넘김(반려)과 그 사유뿐이다.
 */
export class ServerStore1760700000000 implements MigrationInterface {
  name = "ServerStore1760700000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "kv_store" (
        "ns"         varchar(40)  NOT NULL,
        "key"        varchar(200) NOT NULL,
        "value"      jsonb        NOT NULL,
        "expires_at" timestamptz  NULL,
        "updated_at" timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_kv_store" PRIMARY KEY ("ns", "key")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "store_member" (
        "ns"     varchar(40)  NOT NULL,
        "key"    varchar(200) NOT NULL,
        "member" varchar(120) NOT NULL,
        "at"     timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_store_member" PRIMARY KEY ("ns", "key", "member")
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_store_member_at" ON "store_member" ("ns", "key", "at")`);

    await queryRunner.query(`ALTER TABLE "mission_submission" ADD "status" varchar(12) NOT NULL DEFAULT 'pending'`);
    await queryRunner.query(`ALTER TABLE "mission_submission" ADD "reason" varchar(300) NOT NULL DEFAULT ''`);
    await queryRunner.query(`ALTER TABLE "mission_submission" ADD "resubmit" boolean NOT NULL DEFAULT true`);
    await queryRunner.query(`ALTER TABLE "mission_submission" ADD "decided_at" timestamptz NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "mission_submission" DROP COLUMN "decided_at"`);
    await queryRunner.query(`ALTER TABLE "mission_submission" DROP COLUMN "resubmit"`);
    await queryRunner.query(`ALTER TABLE "mission_submission" DROP COLUMN "reason"`);
    await queryRunner.query(`ALTER TABLE "mission_submission" DROP COLUMN "status"`);
    await queryRunner.query(`DROP TABLE "store_member"`);
    await queryRunner.query(`DROP TABLE "kv_store"`);
  }
}
