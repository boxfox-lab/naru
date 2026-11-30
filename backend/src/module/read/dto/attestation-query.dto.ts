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

  /**
   * 이어 받기 — 앞 쪽 응답의 `nextAfter`(`블록:로그순번`). 순서가 블록 · 로그순번이라 그 뒤부터 준다.
   * 한 스키마가 한도(2000)를 넘으면 웹이 체인을 하나씩 다시 읽어 쿼터를 다 썼다 (perfV2 4,451건, 2026-11-30)
   */
  @IsOptional()
  @Matches(/^\d{1,18}:\d{1,9}$/, {message: "after 는 블록:로그순번 이다 (앞 응답의 nextAfter)"})
  after?: string;
}
