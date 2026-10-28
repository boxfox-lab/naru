import type {TypeOrmModuleOptions} from "@nestjs/typeorm";
import {Accrual, Attestation, CampaignState, Claim, Cursor, DeadlineExtension, KvEntry, Membership, MissionSubmission, Payout, StoreMember} from "@entity";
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
  entities: [Accrual, Attestation, CampaignState, Claim, Cursor, DeadlineExtension, KvEntry, Membership, MissionSubmission, Payout, StoreMember],
  migrations: [__dirname + "/../database/migrations/*.{ts,js}"],
  migrationsTableName: "migrations",
  synchronize: false,
  logging: IS_PRODUCTION ? ["error", "warn"] : ["error", "warn", "schema"],
  /*
   * `min` 을 두지 않는다. 서버가 `idle_session_timeout = 5min` 이라 5분 넘게 논 연결을 끊는데,
   * pg-pool 은 `min` 아래로는 `idleTimeoutMillis` 를 적용하지 않는다. 30초 폴링은 연결 하나만
   * 쓰므로 `min: 2` 의 나머지 하나가 늘 5분을 넘겨 잘렸고, 한 시간에 한 번꼴로 풀 에러가 찍혔다.
   * 30초 유휴 정리가 5분보다 먼저 닫는다.
   */
  extra: {max: 10, idleTimeoutMillis: 30_000},
};
