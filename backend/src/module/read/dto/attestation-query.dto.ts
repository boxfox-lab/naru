import {Type} from "class-transformer";
import {IsIn, IsInt, IsOptional, Matches, Max, Min} from "class-validator";

/** 설정에 있는 이름만 받는다. 생 uid 를 받으면 안 쓰는 스키마까지 열린다 */
export const SCHEMA_NAMES = [
  "campaignMeta",
  "social",
  "identity",
  "project",
  "preapproval",
  "credential",
  /* 에스크로 v2 와 같이 등록한 것 (`SCHEMA_UIDS_V2` · `eas-v2` 줄기) */
  "joinV2",
  "perfV2",
  "preapprovalV2",
] as const;

export class AttestationQueryDto {
  @IsIn(SCHEMA_NAMES as unknown as string[], {
    message: `schema 는 ${SCHEMA_NAMES.join(" · ")} 중 하나다`,
  })
  schema: string;

  @IsOptional()
  @Matches(/^0x[0-9a-fA-F]{40}$/, {message: "attester 는 0x 로 시작하는 40자리 주소다"})
  attester?: string;

  @IsOptional()
  @Matches(/^0x[0-9a-fA-F]{40}$/, {message: "recipient 는 0x 로 시작하는 40자리 주소다"})
  recipient?: string;

  /** 기본은 철회된 것도 준다 — 철회 사실이 판단 근거가 되는 곳이 있다 */
  @IsOptional()
  @Type(() => Boolean)
  liveOnly?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2000)
  limit: number = 1000;
}
