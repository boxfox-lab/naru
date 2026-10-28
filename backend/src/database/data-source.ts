import "reflect-metadata";
import {DataSource} from "typeorm";
/* `@config/env` 가 들여오는 순간 dotenv 를 돌린다. 그래서 여기서 다시 안 부른다 */
import {DATABASE_URL} from "../config/env";
import {Accrual, Attestation, CampaignState, Claim, Cursor, DeadlineExtension, KvEntry, Membership, MissionSubmission, Payout, StoreMember} from "../entity";

/*
 * 마이그레이션 CLI 전용. Nest 가 안 떠 있어도 돈다.
 * 애플리케이션이 쓰는 설정은 `config/database.config.ts` 다 — 엔티티 목록이
 * 양쪽에 있으니 테이블을 추가할 때 둘 다 고친다.
 */
const AppDataSource = new DataSource({
  type: "postgres",
  url: DATABASE_URL,
  entities: [Accrual, Attestation, CampaignState, Claim, Cursor, DeadlineExtension, KvEntry, Membership, MissionSubmission, Payout, StoreMember],
  migrations: [__dirname + "/migrations/*.{ts,js}"],
  migrationsTableName: "migrations",
  synchronize: false,
});

/* ⚠️ export 가 둘이면 typeorm CLI 가 "must contain only one export" 로 거절한다 */
export default AppDataSource;
