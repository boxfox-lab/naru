import {Type} from "class-transformer";
import {IsInt, IsOptional, Matches, Max, Min} from "class-validator";

export class PayoutQueryDto {
  /** 지갑 주소. 대소문자는 안 가린다 */
  @IsOptional()
  @Matches(/^0x[0-9a-fA-F]{40}$/, {message: "influencer 는 0x 로 시작하는 40자리 주소다"})
  influencer?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  campaignId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  limit: number = 200;

  /**
   * 이 id 다음부터. 한 번에 1000건까지만 주므로 **그 이상이면 이걸로 이어 받는다.**
   *
   * ⚠️ 없으면 조용히 잘린 응답이 "전부" 로 읽힌다. 순위표가 그 상태로 굳으면
   * 상위권만 맞고 나머지가 사라지는데, 화면에서는 구분이 안 된다.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  afterId?: number;
}
