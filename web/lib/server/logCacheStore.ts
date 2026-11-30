import {createHash, randomUUID} from "node:crypto";
import {mkdir, readFile, rename, writeFile} from "node:fs/promises";
import {homedir} from "node:os";
import {join} from "node:path";
import {GIWA_SEPOLIA} from "@/lib/chain";
import {setLogCacheStore, type LogCacheEntry, type LogCacheStore} from "@/lib/chain/onchain";

/**
 * 로그 누적 캐시(`getLogsCached`)를 디스크에 둔다 — 배포 · 재시작 뒤에도 이어서 읽는다 (2026-11-30).
 *
 * 전에는 프로세스 안에만 살아서 재시작마다 에스크로 시작 블록부터 다시 훑었고(키마다 천 덩이 넘게), 그동안
 * 공개 노드 쿼터를 넘겨 체크인 · 지급이 떨어졌다. 이 파일은 그 진행분을 남겨 둘 뿐이다 — 틀려도 다시 읽으면 된다.
 *
 * 자리: `NARU_LOG_CACHE_DIR` 또는 `~/.naru-log-cache`(배포에선 jenkins 홈 — 워크스페이스를 지워도 남는다).
 *
 * ⚠️ **파일 이름에 설정 지문을 넣는다.** 캐시 열쇠(`escrow-v2:all` 같은)에는 컨트랙트 주소 · 스키마 · 어테스터가 안 들어 있고
 * `getLogsCached` 는 시작 블록만 대조한다. 디스크 캐시는 배포를 넘어 살아남으니, 주소 · 스키마 · 어테스터 키 · RPC 를 바꾸고
 * 시작 블록을 그대로 두면 옛 조건으로 읽은 로그가 섞인다. 그래서 그 값들(키는 해시만)을 해시해 파일 이름에 붙인다 —
 * 하나라도 바뀌면 다른 파일이라 처음부터 한 번 읽는다. 포크(로컬 RPC)도 RPC 주소가 달라 섞이지 않고, 로컬이면 아예 안 쓴다.
 * 로그 안 bigint 는 `{"$n":"…"}` 로 적는다.
 */
const dir = () => (process.env.NARU_LOG_CACHE_DIR ?? "").trim() || join(homedir(), ".naru-log-cache");
const LOCAL = /127\.0\.0\.1|localhost|0\.0\.0\.0|host\.docker\.internal/.test(GIWA_SEPOLIA.rpc);

/** 로그 조회 조건이 되는 설정 — 주소 · 스키마 · 시작 블록 · RPC, 어테스터 키(해시). 값이 바뀌면 지문이 바뀐다 */
function fingerprint(): string {
  const env = Object.entries(process.env)
    .filter(([k]) => /(ADDRESS|SCHEMA_UID|FROM_BLOCK|GIWA_RPC)$/.test(k))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${(v ?? "").trim()}`);
  const key = (process.env.ATTESTOR_PRIVATE_KEY ?? "").trim();
  const attestor = key ? createHash("sha256").update(key).digest("hex") : "";
  return createHash("sha256").update([GIWA_SEPOLIA.id, GIWA_SEPOLIA.rpc, attestor, ...env].join("\n")).digest("hex").slice(0, 12);
}

const fileOf = (key: string) => join(dir(), `${GIWA_SEPOLIA.id}-${fingerprint()}-${key.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`);

const replacer = (_: string, v: unknown) => (typeof v === "bigint" ? {$n: v.toString()} : v);
const reviver = (_: string, v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && typeof (v as {$n?: unknown}).$n === "string"
    ? BigInt((v as {$n: string}).$n)
    : v;

export const fileLogCacheStore: LogCacheStore = {
  async load(key) {
    try {
      const entry = JSON.parse(await readFile(fileOf(key), "utf8"), reviver) as LogCacheEntry;
      if (typeof entry.from !== "bigint" || typeof entry.head !== "bigint" || !Array.isArray(entry.logs)) return null;
      console.log(`[logs] ${key} 디스크 캐시 ${entry.logs.length}건 · ${entry.head} 블록까지`);
      return entry;
    } catch {
      return null;
    }
  },
  async save(key, entry) {
    await mkdir(dir(), {recursive: true});
    /* 다른 프로세스(빌드)가 같이 읽어도 반쯤 쓴 파일을 보지 않게 — 임시 파일에 쓰고 바꿔 단다. 같은 열쇠를 겹쳐 저장해도 안 섞이게 이름마다 다르다 */
    const file = fileOf(key);
    const tmp = `${file}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify(entry, replacer));
    await rename(tmp, file);
  },
};

/** 서버가 뜰 때 한 번 (`instrumentation.ts`). 포크에선 안 꽂는다 */
export function installLogCacheStore(): void {
  if (LOCAL || (process.env.NARU_LOG_CACHE ?? "1") === "0") return;
  setLogCacheStore(fileLogCacheStore);
}
