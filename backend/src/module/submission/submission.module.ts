import {Module} from "@nestjs/common";
import {TypeOrmModule} from "@nestjs/typeorm";
import {Accrual, CampaignState, MissionSubmission, Payout} from "@entity";
import {SubmissionController} from "./submission.controller";
import {SubmissionService} from "./submission.service";

@Module({
  imports: [TypeOrmModule.forFeature([MissionSubmission, CampaignState, Accrual, Payout])],
  controllers: [SubmissionController],
  providers: [SubmissionService],
})
export class SubmissionModule {}
