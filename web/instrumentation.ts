/**
 * 서버가 뜰 때 한 번 불린다 (Next 15 `instrumentation`).
 *
 * 지급 실패분 청소를 5분마다 돌린다 (`sweepOrphans`). 발급은 됐는데 `pay()` 가 실패한 지급은 체인에
 * 남아 있고, 전에는 받는 사람이 다시 청구해야만 나갔다 — 초대 보상은 받는 사람이 청구하지 않는다.
 *
 * 어테스터 키가 있는 서버(배포)에서만 돈다. 로컬 개발 · 빌드에서는 아무것도 안 한다.
 * ⚠️ PM2 인스턴스가 1 이라는 전제다 (`ecosystem.config.js`). 여럿이면 청소도 여럿이 돈다 —
 * 같은 어테스테이션은 컨트랙트가 한 번만 받으므로 돈이 두 번 나가지는 않지만 가스를 버린다.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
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
  /* 뜨자마자 돌리지 않는다 — 배포 직후엔 페이지 첫 요청들이 RPC 쿼터를 먼저 써야 한다 */
  setTimeout(() => {
    void sweep();
    setInterval(() => void sweep(), 5 * 60_000).unref?.();
  }, 2 * 60_000).unref?.();
}
