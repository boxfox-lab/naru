import {Module} from "@nestjs/common";
import {TypeOrmModule} from "@nestjs/typeorm";
import {Accrual, Attestation, CampaignState, Claim, Cursor, Membership, Payout, DeadlineExtension} from "@entity";
import {ChainModule} from "@module/chain/chain.module";
import {CampaignStateService} from "./campaign-state.service";
import {CursorService} from "./cursor.service";
import {EasIndexerService} from "./eas-indexer.service";
import {EscrowIndexerService} from "./escrow-indexer.service";
import {EscrowV2IndexerService} from "./escrow-v2-indexer.service";
import {IndexerService} from "./indexer.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([Accrual, Attestation, CampaignState, Claim, DeadlineExtension, Cursor, Membership, Payout]),
    ChainModule,
  ],
  providers: [
    CampaignStateService,
    CursorService,
    EasIndexerService,
    EscrowIndexerService,
    EscrowV2IndexerService,
    IndexerService,
  ],
  /*
   * 읽기 쪽이 "어디까지 색인됐는지" 를 응답에 같이 넣는다.
   * `IndexerService` 는 "머리까지 따라붙었는가" 를 들고 있다 — 커서는 블록 번호만
   * 알고, 그게 머리인지는 모른다 (머리를 알려면 RPC 를 불러야 한다).
   */
  exports: [CursorService, IndexerService],
})
export class IndexerModule {}
