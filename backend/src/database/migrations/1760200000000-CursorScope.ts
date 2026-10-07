import type {MigrationInterface, QueryRunner} from "typeorm";

/**
 * 커서에 "무엇을 읽었는지" 를 적는다.
 *
 * 없으면 색인 대상이 늘었을 때 커서가 이미 머리에 있어 **그 대상의 과거를 영영
 * 안 읽는다.** 실제로 그랬다 (2026-10-07): `identity`·`project`·`campaignMeta`
 * 스키마 UID 가 비어 있어 `social` 만 모으고 있었고, UID 를 채워 넣어도 DB 는
 * 비어 있었다.
 *
 * ⚠️ **기존 행의 값을 빈 문자열로 둔다.** 그러면 다음 틱이 `scope` 가 달라진 것으로
 * 보고 처음부터 다시 읽는다 — 이게 의도다. 여태 모은 것은 유니크 제약이 걸러내므로
 * 중복이 생기지 않고, 빠져 있던 스키마가 이번에 채워진다.
 */
export class CursorScope1760200000000 implements MigrationInterface {
  name = "CursorScope1760200000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cursor" ADD COLUMN IF NOT EXISTS "scope" text NOT NULL DEFAULT ''`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cursor" DROP COLUMN IF EXISTS "scope"`);
  }
}
