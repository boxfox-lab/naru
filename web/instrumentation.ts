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
