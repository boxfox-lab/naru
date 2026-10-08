import type {MigrationInterface, QueryRunner} from "typeorm";

/**
 * 에스크로 v2 의 적립(`Accrued`)과 받기(`Claimed`).
 *
 * v2 `Joined` 는 새 표를 안 만들고 `membership` 에 같이 넣는다 — v2 캠페인 id 는
 * 1,000,000 부터라 v1 과 안 겹친다 (ESCROW-V2.md §7). 그래서 여기는 표 둘이다.
 *
 * 기존 표는 건드리지 않는다. v1 줄기의 커서도 그대로라 다시 읽을 것이 없다.
 */
export class EscrowV21760300000000 implements MigrationInterface {
  name = "EscrowV21760300000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "accrual" (
        "id"           bigserial     NOT NULL,
        "campaign_id"  integer       NOT NULL,
        "term_id"      integer       NOT NULL,
        "influencer"   varchar(42)   NOT NULL,
        "amount_raw"   numeric(78,0) NOT NULL,
        "uid"          varchar(66)   NOT NULL,
        "block_number" bigint        NOT NULL,
        "log_index"    integer       NOT NULL,
        "tx_hash"      varchar(66)   NOT NULL,
        "indexed_at"   timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_accrual" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_accrual_log" UNIQUE ("tx_hash", "log_index")
      )
    `);
    /* 순위표가 influencer 로 묶고, /me 가 influencer 로 거른다 — payout 과 같다 */
    await queryRunner.query(`CREATE INDEX "IDX_accrual_influencer" ON "accrual" ("influencer")`);
    await queryRunner.query(`CREATE INDEX "IDX_accrual_campaign" ON "accrual" ("campaign_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_accrual_block" ON "accrual" ("block_number")`);

    await queryRunner.query(`
      CREATE TABLE "claim" (
        "id"           bigserial     NOT NULL,
        "who"          varchar(42)   NOT NULL,
        "token"        varchar(42)   NOT NULL,
        "to_address"   varchar(42)   NOT NULL,
        "amount_raw"   numeric(78,0) NOT NULL,
        "block_number" bigint        NOT NULL,
        "log_index"    integer       NOT NULL,
        "tx_hash"      varchar(66)   NOT NULL,
        "indexed_at"   timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_claim" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_claim_log" UNIQUE ("tx_hash", "log_index")
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_claim_who" ON "claim" ("who")`);
    await queryRunner.query(`CREATE INDEX "IDX_claim_block" ON "claim" ("block_number")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "claim"`);
    await queryRunner.query(`DROP TABLE "accrual"`);
  }
}
