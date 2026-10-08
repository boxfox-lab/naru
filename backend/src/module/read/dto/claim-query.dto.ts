import {Type} from "class-transformer";
import {IsInt, IsOptional, Matches, Max, Min} from "class-validator";

export class ClaimQueryDto {
  /** 잔고의 주인. 대소문자는 안 가린다 */
  @IsOptional()
  @Matches(/^0x[0-9a-fA-F]{40}$/, {message: "who 는 0x 로 시작하는 40자리 주소다"})
  who?: string;

  /** 이 토큰만. 잔고는 토큰별로 쌓인다 (ESCROW-V2.md §3.2) */
  @IsOptional()
  @Matches(/^0x[0-9a-fA-F]{40}$/, {message: "token 은 0x 로 시작하는 40자리 주소다"})
  token?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  limit: number = 200;

  /** 이 id 다음부터. `hasMore` 가 참이면 `nextAfterId` 로 이어 받는다 (`PayoutQueryDto.afterId`) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  afterId?: number;
}
