/**
 * 주소별 분당 요청 수를 메모리에서 센다.
 *
 * 서버가 127.0.0.1 에서 듣고 web 만 부르므로 IP 로는 못 가린다 — 전부 web 의 주소다. 그래서
 * 서명으로 확인된 주소로 센다. 프로세스마다 따로 사는 값이라 PM2 클러스터면 한도가 인스턴스 수만큼
 * 늘어난다. 막으려는 건 한 지갑이 표를 채우는 것이지 정밀한 과금이 아니라 이걸로 충분하다.
 */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    /* 주소를 무한히 만들 수 있으므로 표가 이만큼 커지면 지난 기록을 털어 낸다 */
    private readonly maxKeys = 10_000,
  ) {}

  /** 받아들이면 기록하고 참, 넘치면 거짓 */
  take(key: string, nowMs: number): boolean {
    const since = nowMs - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > since);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    this.hits.set(key, [...recent, nowMs]);
    if (this.hits.size > this.maxKeys) this.prune(since);
    return true;
  }

  private prune(since: number): void {
    for (const [key, times] of this.hits) {
      if (!times.some((t) => t > since)) this.hits.delete(key);
    }
  }
}
