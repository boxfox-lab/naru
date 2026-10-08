import {Module} from "@nestjs/common";
import {TypeOrmModule} from "@nestjs/typeorm";
import {Accrual, Attestation, CampaignState, Claim, Membership, Payout} from "@entity";
import {IndexerModule} from "@module/indexer/indexer.module";
import {ReadController} from "./read.controller";
import {ReadService} from "./read.service";

@Module({
  imports: [TypeOrmModule.forFeature([Accrual, Attestation, CampaignState, Claim, Membership, Payout]), IndexerModule],
  controllers: [ReadController],
  providers: [ReadService],
})
export class ReadModule {}
