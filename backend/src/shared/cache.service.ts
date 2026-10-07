import {Injectable, Logger} from "@nestjs/common";
import {READ_CACHE_TTL_S} from "@config/env";
import {LockService} from "./lock.service";

/**
 * 읽기 응답 캐시.
 *
 * ⚠️ **없어도 정답이 나와야 한다.** Redis 가 꺼져 있거나 못 붙어도 DB 를 그냥
 * 읽는다 — 캐시는 빠르게 하는 것이고, 값의 출처가 아니다. 출처는 Postgres 다.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  constructor(private readonly lock: LockService) {}

  async wrap<T>(key: string, load: () => Promise<T>, ttlS = READ_CACHE_TTL_S): Promise<T> {
    const redis = this.lock.redis;
    if (!redis || ttlS <= 0) return load();

    try {
      const hit = await redis.get(`read:${key}`);
      if (hit) return JSON.parse(hit) as T;
    } catch (err) {
      this.logger.warn(`캐시 읽기 실패, DB 로 간다: ${(err as Error).message}`);
      return load();
    }

    const value = await load();
    try {
      await redis.set(`read:${key}`, JSON.stringify(value), "EX", ttlS);
    } catch (err) {
      this.logger.warn(`캐시 쓰기 실패: ${(err as Error).message}`);
    }
    return value;
  }
}
