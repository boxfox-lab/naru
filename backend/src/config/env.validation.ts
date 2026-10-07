import {plainToInstance} from "class-transformer";
import {IsIn, IsNotEmpty, IsOptional, IsString, validateSync} from "class-validator";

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
  if (errors.length) {
    const lines = errors.map((e) => Object.values(e.constraints ?? {}).join(", "));
    throw new Error(`환경 변수 검증 실패:\n  - ${lines.join("\n  - ")}`);
  }
  return validated;
}
