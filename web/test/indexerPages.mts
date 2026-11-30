/**
 * 색인기 어테스테이션 이어 받기 (`fetchAttestations`, 2026-11-30).
 *
 * 한 스키마가 한 쪽 한도(2000)를 넘으면 전에는 던졌고, 부르는 쪽이 체인을 하나씩 다시 읽어 공개 노드 쿼터를
 * 다 썼다(perfV2 4,451건 — 청소가 5분마다 실패). 이제 `after` 로 이어 받는다.
 *
 * **네트워크를 타지 않는다.** 로컬에 가짜 색인기를 띄워 무슨 쪽을 물었는지 센다.
 */
import http from "node:http";
import type {AddressInfo} from "node:net";

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const TOTAL = 4_451;
const LIMIT = 2_000;
const all = Array.from({length: TOTAL}, (_, i) => ({uid: `0x${i.toString(16).padStart(64, "0")}`, blockNumber: String(100 + Math.floor(i / 3)), logIndex: i % 3}));
/** legacy=true 면 옛 색인기 — `after` 를 모르고(400) `hasMore` 도 안 준다 */
let legacy = false;
/** 커서를 안 주는 고장 난 색인기 */
let brokenCursor = false;
/** 전체 건수를 바꿔 본다 */
let total = TOTAL;
const asked: string[] = [];
const queries: URLSearchParams[] = [];
const server = http.createServer((req, res) => {
  const u = new URL(req.url ?? "", "http://x");
  const after = u.searchParams.get("after");
  asked.push(after ?? "-");
  queries.push(u.searchParams);
  const limit = Number(u.searchParams.get("limit"));
  const pool = all.slice(0, total);
  const base = {cursors: {}, backfilled: {"eas-v2": true, eas: true}};
  res.setHeader("content-type", "application/json");
  if (legacy) {
    if (after) {
      res.writeHead(400);
      res.end("{}");
      return;
    }
    res.end(JSON.stringify({...base, rows: pool.slice(0, limit)}));
    return;
  }
  const [b, l] = (after ?? "-1:-1").split(":").map(Number);
  const rest = pool.filter((r) => Number(r.blockNumber) > b || (Number(r.blockNumber) === b && r.logIndex > l));
  const rows = rest.slice(0, limit);
  const hasMore = rest.length > limit;
  const last = rows[rows.length - 1];
  res.end(JSON.stringify({...base, rows, hasMore, nextAfter: hasMore && !brokenCursor ? `${last.blockNumber}:${last.logIndex}` : null}));
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
process.env.INDEXER_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const {fetchAttestations} = await import("../lib/server/indexer.js");

console.log("\n색인기 어테스테이션 이어 받기");
{
  asked.length = 0;
  const rows = await fetchAttestations("perfV2");
  ok("한도를 넘어도 전부 받는다", rows.length === TOTAL, `${rows.length}건`);
  ok("세 쪽에 나눠 묻는다", asked.length === 3, asked.join(" · "));
  ok("첫 쪽엔 after 를 안 붙인다 (옛 색인기 호환)", asked[0] === "-");
  ok("겹치거나 빠진 것이 없다", new Set(rows.map((r) => r.uid)).size === TOTAL);
  const before = (p: (typeof rows)[number], q: (typeof rows)[number]) =>
    Number(p.blockNumber) < Number(q.blockNumber) || (Number(p.blockNumber) === Number(q.blockNumber) && p.logIndex < q.logIndex);
  ok("오래된 것부터 (같은 블록은 로그순번)", rows.every((r, i) => i === 0 || before(rows[i - 1], r)));
}
{
  queries.length = 0;
  await fetchAttestations("perfV2", {attester: "0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA", liveOnly: true});
  ok("다음 쪽에도 거르기 조건이 그대로", queries.length === 3 && queries.every((q) => q.get("attester") && q.get("liveOnly") === "true"));
}
{
  total = LIMIT;
  asked.length = 0;
  const rows = await fetchAttestations("perfV2");
  ok("딱 한도만큼이고 더 없으면 던지지 않는다", rows.length === LIMIT && asked.length === 1);
  total = TOTAL;
}
{
  brokenCursor = true;
  const err = await fetchAttestations("perfV2").then(
    () => null,
    (e: Error) => e,
  );
  ok("더 있다면서 커서가 없으면 던진다", err !== null);
  brokenCursor = false;
}
{
  legacy = true;
  asked.length = 0;
  const err = await fetchAttestations("perfV2").then(
    () => null,
    (e: Error) => e,
  );
  ok("옛 색인기가 한도만큼만 주면 던진다 (잘린 목록을 전부로 안 준다)", err !== null, err?.message.slice(0, 40));
  ok("옛 색인기엔 한 번만 묻는다", asked.length === 1);
  total = 1_500;
  const fewer = await fetchAttestations("perfV2");
  ok("옛 색인기라도 한도 밑이면 그대로 받는다", fewer.length === 1_500);
  total = TOTAL;
  legacy = false;
}

server.close();
if (fail) {
  console.error(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 색인기 이어 받기 전부 통과");
process.exit(0);
