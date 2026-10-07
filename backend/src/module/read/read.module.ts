import {Module} from "@nestjs/common";
import {TypeOrmModule} from "@nestjs/typeorm";
import {Attestation, Membership, Payout} from "@entity";
import {IndexerModule} from "@module/indexer/indexer.module";
import {ReadController} from "./read.controller";
import {ReadService} from "./read.service";

@Module({
  imports: [TypeOrmModule.forFeature([Attestation, Membership, Payout]), IndexerModule],
  controllers: [ReadController],
  providers: [ReadService],
})
export class ReadModule {}
