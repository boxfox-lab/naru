import {Injectable, Logger, OnModuleDestroy} from "@nestjs/common";
import Redis from "ioredis";
import {REDIS_URL} from "@config/env";

/**
 * 색인이 겹쳐 돌지 않게 막는다.
 *
 * 왜 필요한가: 백필은 몇 분이고 폴링은 30초다. 겹치면 같은 구간을 둘이 읽어
 * 요청 수가 두 배가 되는데, GIWA 가 막는 것이 바로 요청 수다.
 *
 * 프로세스가 하나면 메모리 플래그로 충분하다. PM2 를 `instances: 1` 로 두는
 * 이유가 그것이다. Redis 가 설정되면 프로세스를 늘려도 안전하다 —
 * **커서는 Redis 에 두지 않는다.** 색인 진척은 잃어버리면 안 되는 값이고,
 * 그건 Postgres 의 `cursor` 테이블이다. Redis 는 잠금과 읽기 캐시만 쥔다.
 */
@Injectable()
export class LockService implements OnModuleDestroy {
  private readonly logger = new Logger(LockService.name);
  private readonly local = new Set<string>();
  readonly redis: Redis | null;

  constructor() {
    if (REDIS_URL) {
      this.redis = new Redis(REDIS_URL, {maxRetriesPerRequest: 2, lazyConnect: false});
      this.redis.on("error", (err) => this.logger.warn(`Redis: ${err.message}`));
      this.logger.log("Redis 로 잠금·읽기 캐시를 쓴다");
    } else {
      this.redis = null;
      this.logger.log("REDIS_URL 이 없다. 잠금은 프로세스 안에만 살고 읽기 캐시는 끈다");
    }
  }

  /**
   * 잠금을 잡고 `work` 를 돌린다. 이미 잡혀 있으면 `null` 을 주고 아무것도 안 한다.
   *
   * `ttlMs` 는 들고 있던 프로세스가 죽었을 때 풀리는 시간이다. 백필보다 넉넉해야
   * 한다 — 짧으면 백필 도중에 다음 틱이 끼어든다.
   */
  async run<T>(key: string, ttlMs: number, work: () => Promise<T>): Promise<T | null> {
    if (this.local.has(key)) return null;

    if (this.redis) {
      const got = await this.redis.set(`lock:${key}`, process.pid.toString(), "PX", ttlMs, "NX");
      if (got !== "OK") return null;
    }
    this.local.add(key);
    try {
      return await work();
    } finally {
      this.local.delete(key);
      /* 남은 TTL 로 자동 해제되게 둘 수도 있지만, 바로 풀어야 다음 틱이 이어진다 */
      if (this.redis) await this.redis.del(`lock:${key}`).catch(() => undefined);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis) await this.redis.quit().catch(() => undefined);
  }
}
