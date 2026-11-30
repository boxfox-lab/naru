/**
 * 서버가 뜰 때 한 번 불린다 (Next 15 `instrumentation`).
 *
 * 지급 실패분 청소를 5분마다, 초대 재시도를 1분마다 돌린다 (`sweepOrphans` · `runReferralRetries`). 발급은 됐는데 `pay()` 가 실패한 지급은 체인에
 * 남아 있고, 전에는 받는 사람이 다시 청구해야만 나갔다 — 초대 보상은 받는 사람이 청구하지 않는다.
 *
 * 어테스터 키가 있는 서버(배포)에서만 돈다. 로컬 개발 · 빌드에서는 아무것도 안 한다(로그 캐시 저장소만 꽂는다).
 * ⚠️ PM2 인스턴스가 1 이라는 전제다 (`ecosystem.config.js`). 여럿이면 청소도 여럿이 돈다 —
 * 같은 어테스테이션은 컨트랙트가 한 번만 받으므로 돈이 두 번 나가지는 않지만 가스를 버린다.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  /*
   * IPv4 먼저 (2026-11-30). 82.82 는 IPv6 길이 막혀 있는데 Node 의 기본 연결(v4 · v6 동시 시도)이 그 때문에 ETIMEDOUT 으로 끝났다 —
   * 텔레그램 getUpdates 가 5초마다 `fetch failed` 로 떨어져 그룹 가입 적립(telegram_join)을 못 받았다. curl · family:4 는 됐다.
   * `NARU_IPV4_FIRST=0` 이면 끈다
   */
  if ((process.env.NARU_IPV4_FIRST ?? "1") !== "0") {
    const {setDefaultAutoSelectFamily} = await import("node:net");
    const {setDefaultResultOrder} = await import("node:dns");
    setDefaultAutoSelectFamily(false);
    setDefaultResultOrder("ipv4first");
  }
  /* 로그 누적 캐시를 디스크에 — 재시작마다 처음부터 다시 훑어 쿼터를 넘기던 것을 막는다. 빌드도 같이 쓴다 */
  const {installLogCacheStore} = await import("./lib/server/logCacheStore");
  installLogCacheStore();
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (!(process.env.ATTESTOR_PRIVATE_KEY ?? "").trim()) return;

  /*
   * 그룹 · 서버에 들어가는 순간 적립 (TODO.md §3.8). `NARU_BOT_EVENTS=0` 이면 끈다 —
   * 같은 봇 토큰을 쓰는 다른 서버(스테이징)가 있으면 그쪽은 꺼야 한다. 텔레그램은 소비자를 하나만 받는다
   */
  if ((process.env.NARU_BOT_EVENTS ?? "1") !== "0") {
    const {startTelegramPolling, startDiscordGateway} = await import("./lib/server/botEvents");
    const {onJoinEvent} = await import("./lib/server/joinCredit");
    const tg = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
    const dc = (process.env.DISCORD_BOT_TOKEN ?? "").trim();
    if (tg) startTelegramPolling(tg, onJoinEvent);
    if (dc) startDiscordGateway(dc, onJoinEvent);
  }

  const {sweepOrphans} = await import("./lib/server/ledger");
  let running = false;
  const sweep = async () => {
    if (running) return;
    running = true;
    try {
      const paid = await sweepOrphans();
      if (paid > 0) console.log(`[sweep] paid ${paid} orphaned payouts`);
    } catch (err) {
      console.error("[sweep] failed:", (err as Error).message);
    } finally {
      running = false;
    }
  };
  console.log("[sweep] orphan sweep scheduled (every 5 min)");

  /* 초대 재시도 — 색인기 DB 에 적어 둔 것 중 때가 된 것 (MISSION-GAPS.md D2). 재시작해도 이어진다 */
  const {runReferralRetries} = await import("./lib/server/missions");
  let retrying = false;
  const retry = async () => {
    if (retrying) return;
    retrying = true;
    try {
      const n = await runReferralRetries();
      if (n > 0) console.log(`[referral] retried ${n} invite(s)`);
    } catch (err) {
      console.error("[referral] retry run failed:", (err as Error).message);
    } finally {
      retrying = false;
    }
  };
  setInterval(() => void retry(), 60_000).unref?.();
  /* 뜨자마자 돌리지 않는다 — 배포 직후엔 페이지 첫 요청들이 RPC 쿼터를 먼저 써야 한다 */
  setTimeout(() => {
    void sweep();
    setInterval(() => void sweep(), 5 * 60_000).unref?.();
  }, 2 * 60_000).unref?.();
}
