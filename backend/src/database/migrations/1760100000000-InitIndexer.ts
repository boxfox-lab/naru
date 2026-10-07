import {MigrationInterface, QueryRunner} from "typeorm";

/**
 * 색인 테이블 네 개.
 *
 * `cursor` 가 핵심이다 — 나머지 셋은 그 커서가 읽어 모은 결과이고, 날려도 다시
 * 만들 수 있다 (단, 580덩이를 다시 읽는 비용을 낸다).
 */
export class InitIndexer1760100000000 implements MigrationInterface {
  name = "InitIndexer1760100000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "cursor" (
        "stream"     varchar(64)  NOT NULL,
        "from_block" bigint       NOT NULL,
        "last_block" bigint       NOT NULL,
        "updated_at" timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_cursor" PRIMARY KEY ("stream")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "payout" (
        "id"           bigserial    NOT NULL,
        "campaign_id"  integer      NOT NULL,
        "term_id"      integer      NOT NULL,
        "influencer"   varchar(42)  NOT NULL,
        "amount_raw"   numeric(78,0) NOT NULL,
        "block_number" bigint       NOT NULL,
        "log_index"    integer      NOT NULL,
        "tx_hash"      varchar(66)  NOT NULL,
        "indexed_at"   timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_payout" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_payout_log" UNIQUE ("tx_hash", "log_index")
      )
    `);
    /* 순위표가 influencer 로 묶고, /me 가 influencer 로 거른다 */
    await queryRunner.query(`CREATE INDEX "IDX_payout_influencer" ON "payout" ("influencer")`);
    await queryRunner.query(`CREATE INDEX "IDX_payout_campaign" ON "payout" ("campaign_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_payout_block" ON "payout" ("block_number")`);

    await queryRunner.query(`
      CREATE TABLE "membership" (
        "id"           bigserial    NOT NULL,
        "campaign_id"  integer      NOT NULL,
        "influencer"   varchar(42)  NOT NULL,
        "block_number" bigint       NOT NULL,
        "log_index"    integer      NOT NULL,
        "tx_hash"      varchar(66)  NOT NULL,
        "indexed_at"   timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_membership" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_membership_log" UNIQUE ("tx_hash", "log_index")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_membership_campaign" ON "membership" ("campaign_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_membership_influencer" ON "membership" ("influencer")`,
    );

    await queryRunner.query(`
      CREATE TABLE "attestation" (
        "uid"             varchar(66)  NOT NULL,
        "schema_uid"      varchar(66)  NOT NULL,
        "attester"        varchar(42)  NOT NULL,
        "recipient"       varchar(42)  NOT NULL,
        "ref_uid"         varchar(66)  NOT NULL,
        "attested_at"     bigint       NOT NULL,
        "expiration_time" bigint       NOT NULL,
        "revocation_time" bigint       NOT NULL DEFAULT 0,
        "revocable"       boolean      NOT NULL,
        "data"            text         NOT NULL,
        "block_number"    bigint       NOT NULL,
        "log_index"       integer      NOT NULL,
        "tx_hash"         varchar(66)  NOT NULL,
        "indexed_at"      timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_attestation" PRIMARY KEY ("uid")
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_attestation_schema" ON "attestation" ("schema_uid")`);
    await queryRunner.query(`CREATE INDEX "IDX_attestation_attester" ON "attestation" ("attester")`);
    await queryRunner.query(
      `CREATE INDEX "IDX_attestation_recipient" ON "attestation" ("recipient")`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_attestation_block" ON "attestation" ("block_number")`);
    /* 스키마별 조회가 거의 항상 발급자까지 같이 거른다 (우리 어테스터만) */
    await queryRunner.query(
      `CREATE INDEX "IDX_attestation_schema_attester" ON "attestation" ("schema_uid", "attester")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "attestation"`);
    await queryRunner.query(`DROP TABLE "membership"`);
    await queryRunner.query(`DROP TABLE "payout"`);
    await queryRunner.query(`DROP TABLE "cursor"`);
  }
}
