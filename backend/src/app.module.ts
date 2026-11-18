import {Module} from "@nestjs/common";
import {ConfigModule} from "@nestjs/config";
import {ScheduleModule} from "@nestjs/schedule";
import {TypeOrmModule} from "@nestjs/typeorm";
import {databaseConfig, validate} from "@config/index";
import {SharedModule} from "@shared/shared.module";
import {ChainModule} from "@module/chain/chain.module";
import {IndexerModule} from "@module/indexer/indexer.module";
import {ReadModule} from "@module/read/read.module";
import {SubmissionModule} from "@module/submission/submission.module";
import {StoreModule} from "@module/store/store.module";
import {AlertModule} from "@module/alert/alert.module";
import {HealthController} from "./health.controller";

@Module({
  imports: [
    /*
     * 1. 설정 — 가장 먼저. 비밀이 비어 있으면 여기서 막는다.
     *
     * ⚠️ `.env` 를 읽는 건 `@config/env` 다 (모듈 로드 시점에 필요하다).
     * 여기서는 **검증만** 맡는다. `envFilePath` 를 다시 주면 읽는 곳이 둘이 되고,
     * 한쪽만 고쳐지는 자리가 생긴다.
     */
    ConfigModule.forRoot({isGlobal: true, validate}),
    /* 2. 인프라 */
    TypeOrmModule.forRoot(databaseConfig),
    ScheduleModule.forRoot(),
    /* 3. 공유 */
    SharedModule,
    /* 4. 기능 */
    ChainModule,
    IndexerModule,
    ReadModule,
    SubmissionModule,
    StoreModule,
    AlertModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
