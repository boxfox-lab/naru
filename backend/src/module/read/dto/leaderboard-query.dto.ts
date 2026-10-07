import {Type} from "class-transformer";
import {IsInt, IsOptional, Max, Min} from "class-validator";

export class LeaderboardQueryDto {
  /** 이 캠페인만. 비우면 전체 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  campaignId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit: number = 100;
}
