import {Module} from "@nestjs/common";
import {TypeOrmModule} from "@nestjs/typeorm";
import {Attestation, Cursor, Membership, Payout} from "@entity";
import {ChainModule} from "@module/chain/chain.module";
import {CursorService} from "./cursor.service";
import {EasIndexerService} from "./eas-indexer.service";
import {EscrowIndexerService} from "./escrow-indexer.service";
import {IndexerService} from "./indexer.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([Attestation, Cursor, Membership, Payout]),
    ChainModule,
  ],
  providers: [CursorService, EasIndexerService, EscrowIndexerService, IndexerService],
  /* 읽기 쪽이 "어디까지 색인됐는지" 를 응답에 같이 넣는다 */
  exports: [CursorService],
})
export class IndexerModule {}
