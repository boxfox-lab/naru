import type {MigrationInterface, QueryRunner} from "typeorm";

/**
 * 캠페인 상태 (`campaign_state`). 색인기가 틱마다 통째로 덮어쓴다 — 지워도 다음 틱에 다시 찬다.
 * 기존 표 · 커서는 건드리지 않는다.
 */
export class CampaignState1760400000000 implements MigrationInterface {
  name = "CampaignState1760400000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "campaign_state" (
        "campaign_id"    integer       NOT NULL,
        "version"        smallint      NOT NULL,
        "brand"          varchar(42)   NOT NULL,
        "deadline"       bigint        NOT NULL,
        "access"         smallint      NOT NULL,
        "cancelled"      boolean       NOT NULL,
        "token"          varchar(42)   NOT NULL,
        "claim_grace"    integer       NOT NULL,
        "dispute_window" integer       NOT NULL,
        "attestor"       varchar(42)   NOT NULL,
        "rules_hash"     varchar(66)   NOT NULL,
        "funded_raw"     numeric(78,0) NOT NULL,
        "released_raw"   numeric(78,0) NOT NULL,
        "min_score"      integer       NOT NULL,
        "min_followers"  bigint        NOT NULL,
        "category"       varchar(66)   NOT NULL,
        "platform"       varchar(66)   NOT NULL,
        "terms"          jsonb         NOT NULL,
        "block_number"   bigint        NOT NULL,
        "updated_at"     timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PK_campaign_state" PRIMARY KEY ("campaign_id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "campaign_state"`);
  }
}
