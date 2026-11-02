/**
 * 방금 참여시킨 지갑 — 참여 직후 체인 읽기가 "아직 안 함" 으로 답하는 틈을 메운다.
 *
 * `/api/join` 은 영수증까지 기다린 뒤 답한다. 그런데 GIWA RPC 가 몇 블록 뒤처진 노드에 걸리면 `joined()` 가 false 를 주고,
 * 색인기도 다음 틱(30초)까지는 모른다. 그래서 참여 버튼 바로 뒤 출석을 누르면 "먼저 참여하세요" 로 한 번 튕겼다
 * (2026-11-02 #1000025 실측). 참여는 한 방향으로만 변하므로 우리가 확정한 참여는 그대로 믿어도 된다.
 *
 * 프로세스 메모리다 — PM2 인스턴스가 하나라는 전제(`DEPLOY.md`)에 기댄다. 잊어도 체인 · 색인기가 곧 따라잡는다.
 */
const TTL_MS = 10 * 60 * 1000;
const joinedAt = new Map<string, number>();
const key = (campaignId: number, who: string) => `${campaignId}:${who.toLowerCase()}`;

export function markJoined(campaignId: number, who: string, now = Date.now()): void {
  joinedAt.set(key(campaignId, who), now);
  /* 오래된 것은 쓸 때 치운다 — 따로 타이머를 두지 않는다 */
  if (joinedAt.size > 5_000) for (const [k, at] of joinedAt) if (now - at > TTL_MS) joinedAt.delete(k);
}

export function recentlyJoined(campaignId: number, who: string, now = Date.now()): boolean {
  const at = joinedAt.get(key(campaignId, who));
  return at !== undefined && now - at < TTL_MS;
}
