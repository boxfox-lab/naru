/**
 * web 서버 상태 — 재시작해도 남아야 하는 작은 값 (MISSION-GAPS.md D2). **서버에서만 부른다.**
 *
 * 색인 서버(`backend/` `/v1/store`)의 Postgres 에 둔다. 전에는 프로세스 메모리 · 파일이라 배포(=재시작)마다
 * 초대 재시도 · 참여 전 가입 · 텔레그램 그룹 목록 · 퀴즈 오답 횟수가 사라졌다.
 *
 * `INDEXER_URL` 이 비면(로컬 · 테스트) 프로세스 메모리로 돈다 — 전과 같은 한계다.
 * 색인 서버가 **설정됐는데 실패하면 던진다.** 메모리로 조용히 내려가면 두 곳에 갈라 적히고, 재시작 뒤 한쪽이 사라진다.
 * 부르는 쪽이 실패를 어떻게 다룰지 정한다 (거르는 쪽이면 막고, 다시 할 일이면 로그를 남긴다).
 */

export type StoreNs = "daily" | "quiz" | "pending-join" | "tg-group" | "referral-retry" | "ip-wallets" | "post-proof";

const BASE = (process.env.INDEXER_URL ?? "").trim().replace(/\/+$/, "");
const REMOTE = BASE.length > 0;
const TIMEOUT_MS = Number((process.env.INDEXER_TIMEOUT_MS ?? "").trim() || "3000");

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}/v1/store${path}`, {
    method,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {accept: "application/json", ...(body ? {"content-type": "application/json"} : {})},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`색인 서버 store ${path} → ${res.status}`);
  return (await res.json()) as T;
}

/* ───────────── 메모리 판 (INDEXER_URL 이 빌 때) ───────────── */

/* `globalThis` — 봇 소비자(`instrumentation`)와 `pages/api` 가 따로 묶여도 같은 표를 본다 (`botEvents.ts` 와 같은 이유) */
const G = globalThis as {__naruStore?: {kv: Map<string, {value: unknown; exp: number | null}>; members: Map<string, Map<string, number>>}};
const mem = (G.__naruStore ??= {kv: new Map(), members: new Map()});
const k = (ns: string, key: string) => `${ns}\u0001${key}`;
const live = (e: {exp: number | null} | undefined) => !!e && (e.exp === null || e.exp > Date.now());

/* ───────────── 열쇠 → 값 ───────────── */

export async function kvGet<T>(ns: StoreNs, key: string): Promise<T | null> {
  if (REMOTE) return (await call<{value: T | null}>("GET", `/kv?ns=${ns}&key=${encodeURIComponent(key)}`)).value;
  const e = mem.kv.get(k(ns, key));
  return live(e) ? (e!.value as T) : null;
}

export async function kvList<T>(ns: StoreNs, prefix = ""): Promise<{key: string; value: T}[]> {
  if (REMOTE) return (await call<{rows: {key: string; value: T}[]}>("GET", `/kv/list?ns=${ns}&prefix=${encodeURIComponent(prefix)}`)).rows;
  const out: {key: string; value: T}[] = [];
  for (const [full, e] of mem.kv) {
    const [n, key] = full.split("\u0001");
    if (n === ns && key.startsWith(prefix) && live(e)) out.push({key, value: e.value as T});
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : 1));
}

export async function kvPut(ns: StoreNs, key: string, value: unknown, ttlSec?: number): Promise<void> {
  if (REMOTE) return void (await call("POST", "/kv", {ns, key, value, ...(ttlSec ? {ttlSec} : {})}));
  mem.kv.set(k(ns, key), {value, exp: ttlSec ? Date.now() + ttlSec * 1000 : null});
}

export async function kvDelete(ns: StoreNs, key: string): Promise<void> {
  if (REMOTE) return void (await call("POST", "/kv/delete", {ns, key}));
  mem.kv.delete(k(ns, key));
}

/** 접두사가 같은 것을 꺼내면서 지운다 — 한 번만 처리할 일을 둘이 같이 집지 않게 */
export async function kvTake<T>(ns: StoreNs, prefix: string): Promise<{key: string; value: T}[]> {
  if (REMOTE) return (await call<{rows: {key: string; value: T}[]}>("POST", "/kv/take", {ns, prefix})).rows;
  const rows = await kvList<T>(ns, prefix);
  for (const r of rows) mem.kv.delete(k(ns, r.key));
  return rows;
}

/* ───────────── 묶음의 구성원 (세는 것) ───────────── */

/**
 * 묶음에 하나 넣는다. `cap` 이 있으면 넘칠 때 `full` (0 은 제한 없음). 이미 있으면 `exists` — 다시 불러도 자리를 더 먹지 않는다.
 * 색인 서버 판은 묶음을 잠그고 세서 동시에 들어와도 상한을 넘지 않는다.
 */
export async function memberAdd(ns: StoreNs, key: string, member: string, cap?: number): Promise<{status: "added" | "exists" | "full"; count: number}> {
  if (REMOTE) return call("POST", "/member", {ns, key, member, ...(cap !== undefined ? {cap} : {})});
  const set = mem.members.get(k(ns, key)) ?? new Map<string, number>();
  mem.members.set(k(ns, key), set);
  if (set.has(member)) return {status: "exists", count: set.size};
  if (cap && set.size >= cap) return {status: "full", count: set.size};
  set.set(member, Date.now());
  return {status: "added", count: set.size};
}

export async function memberRemove(ns: StoreNs, key: string, member: string): Promise<void> {
  if (REMOTE) return void (await call("POST", "/member/delete", {ns, key, member}));
  mem.members.get(k(ns, key))?.delete(member);
}

/** 묶음의 개수 — `sinceMs` 뒤에 들어온 것만. 가장 오래된 것의 시각(ms)도 */
export async function memberCount(ns: StoreNs, key: string, sinceMs = 0): Promise<{count: number; oldest: number | null}> {
  if (REMOTE) {
    const r = await call<{count: number; oldest: number | null}>("GET", `/member/count?ns=${ns}&key=${encodeURIComponent(key)}&sinceSec=${Math.floor(sinceMs / 1000)}`);
    return {count: r.count, oldest: r.oldest === null ? null : r.oldest * 1000};
  }
  const at = [...(mem.members.get(k(ns, key))?.values() ?? [])].filter((t) => t >= sinceMs);
  return {count: at.length, oldest: at.length ? Math.min(...at) : null};
}
