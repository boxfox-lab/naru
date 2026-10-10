import {Module} from "@nestjs/common";
import {TypeOrmModule} from "@nestjs/typeorm";
import {CampaignState, MissionSubmission} from "@entity";
import {SubmissionController} from "./submission.controller";
import {SubmissionService} from "./submission.service";

@Module({
  imports: [TypeOrmModule.forFeature([MissionSubmission, CampaignState])],
  controllers: [SubmissionController],
  providers: [SubmissionService],
})
export class SubmissionModule {}
