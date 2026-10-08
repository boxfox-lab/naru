import {plainToInstance} from "class-transformer";
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
  validateSync,
} from "class-validator";

/**
 * 시작할 때 환경 변수를 검증한다.
 *
 * 비밀이 비어 있는 채로 뜨면 색인기가 조용히 아무것도 안 한다 — 그게 "체인에
 * 아무 일도 없었다" 와 구분되지 않는다. 그래서 뜨기 전에 막는다.
 */
class EnvironmentVariables {
  @IsString()
  @IsNotEmpty({message: "DATABASE_URL 이 필요하다 (Jenkins Credentials NARU_DB_URL)"})
  DATABASE_URL: string;

  @IsString()
  @IsNotEmpty({message: "ESCROW_ADDRESS 가 없으면 색인할 대상이 없다"})
  ESCROW_ADDRESS: string;

  /** 비우면 v2 줄기를 건너뛴다. `.env` 에 빈 값으로 적힌 경우도 비운 것으로 본다 */
  @ValidateIf((o: EnvironmentVariables) => Boolean(o.ESCROW_V2_ADDRESS))
  @Matches(/^0x[0-9a-fA-F]{40}$/, {message: "ESCROW_V2_ADDRESS 는 0x 로 시작하는 40자리 주소다"})
  ESCROW_V2_ADDRESS?: string;

  @ValidateIf((o: EnvironmentVariables) => Boolean(o.ESCROW_V2_FROM_BLOCK))
  @Matches(/^\d+$/, {message: "ESCROW_V2_FROM_BLOCK 은 블록 번호(정수)다"})
  ESCROW_V2_FROM_BLOCK?: string;

  @IsOptional()
  @IsString()
  GIWA_RPC?: string;

  /** 비우면 Redis 없이 돈다 — 읽기 캐시가 없고 잠금이 프로세스 안에만 산다 */
  @IsOptional()
  @IsString()
  REDIS_URL?: string;

  @IsOptional()
  @IsIn(["development", "production"])
  NODE_ENV?: string;
}

export function validate(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
    /* .env 에는 우리가 모르는 변수도 들어온다. 선언한 것만 본다 */
    excludeExtraneousValues: false,
  });
  const errors = validateSync(validated, {skipMissingProperties: false, whitelist: false});
  const lines = errors.map((e) => Object.values(e.constraints ?? {}).join(", "));
  /*
   * 두 줄기가 같은 주소를 보면 v2 줄기가 v1 컨트랙트를 v2 ABI 로 읽는다. 조용히
   * 아무것도 안 들어오는데 커서는 전진하므로, 뜨기 전에 막는다.
   */
  const v1 = String(config.ESCROW_ADDRESS ?? "").trim().toLowerCase();
  const v2 = String(config.ESCROW_V2_ADDRESS ?? "").trim().toLowerCase();
  if (v1 && v2 && v1 === v2) {
    lines.push("ESCROW_V2_ADDRESS 가 ESCROW_ADDRESS 와 같다 — v2 프록시 주소를 넣는다");
  }
  if (lines.length) {
    throw new Error(`환경 변수 검증 실패:\n  - ${lines.join("\n  - ")}`);
  }
  return validated;
}
