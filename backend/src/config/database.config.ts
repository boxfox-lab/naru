import type {TypeOrmModuleOptions} from "@nestjs/typeorm";
import {Attestation, Cursor, Membership, Payout} from "@entity";
import {DATABASE_URL, IS_PRODUCTION} from "./env";

/**
 * TypeORM 설정.
 *
 * ⚠️ `synchronize` 는 어디서도 켜지 않는다. 색인 결과는 다시 만들려면 580덩이를
 * 통째로 다시 읽어야 하는 값이다 — 스키마 자동 반영이 컬럼을 날리면 그 비용을
 * 다시 낸다. 변경은 마이그레이션으로만 한다.
 */
export const databaseConfig: TypeOrmModuleOptions = {
  type: "postgres",
  url: DATABASE_URL,
  entities: [Attestation, Cursor, Membership, Payout],
  migrations: [__dirname + "/../database/migrations/*.{ts,js}"],
  migrationsTableName: "migrations",
  synchronize: false,
  logging: IS_PRODUCTION ? ["error", "warn"] : ["error", "warn", "schema"],
  extra: {max: 10, min: 2, idleTimeoutMillis: 30_000},
};
