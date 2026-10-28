import type {MigrationInterface, QueryRunner} from "typeorm";

/**
 * 마감 늘리기(`DeadlineExtended`, v2 2.1.0) 를 담는 표.
 *
 * v2 줄기는 주소로만 받아서 파싱하므로(토픽으로 거르지 않는다) 이 이벤트는 이미 응답에 실려 왔다 — 버려졌을 뿐이다.
 * 2.1.0 은 블록 39,839,413 에 올라갔다. 그보다 앞에는 이 이벤트가 있을 수 없으니, 커서가 그 뒤에 있으면
 * **그 블록까지만 되감는다.** 처음부터(38,095,508) 다시 읽지 않는다 — 다른 행은 `UNIQUE (tx_hash, log_index)` 로
 * 겹쳐 들어와도 무해하지만, 백필 동안 `backfilled` 가 거짓이 돼 순위표가 "못 읽음" 이 된다.
 */
const UPGRADE_BLOCK = 39_839_413;

export class DeadlineExtension1760600000000 implements MigrationInterface {
  name = "DeadlineExtension1760600000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "deadline_extension" (
        "id"            bigserial   NOT NULL,
        "campaign_id"   integer     NOT NULL,
        "from_deadline" bigint      NOT NULL,
        "to_deadline"   bigint      NOT NULL,
        "block_number"  bigint      NOT NULL,
        "log_index"     integer     NOT NULL,
        "tx_hash"       varchar(66) NOT NULL,
        "indexed_at"    timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_deadline_extension" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_deadline_extension_log" UNIQUE ("tx_hash", "log_index")
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_deadline_extension_campaign" ON "deadline_extension" ("campaign_id")`);
    await queryRunner.query(`UPDATE "cursor" SET "last_block" = $1 WHERE "stream" = 'escrow-v2' AND "last_block" > $1`, [UPGRADE_BLOCK - 1]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "deadline_extension"`);
  }
}
