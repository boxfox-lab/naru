/**
 * 유료 RPC → 공개 노드 넘어가기 회귀 테스트 (`giwaTransport`, 2026-11-09).
 *
 * **네트워크를 타지 않는다.** 로컬에 가짜 노드 셋(죽은 유료 · 산 유료 · 공개)을 띄우고 어디로 몇 번 갔는지만 센다.
 *
 * 공개 노드 주소를 `0.0.0.0` 으로 둔다 — `127.0.0.1` 이면 "로컬 포크라 유료 RPC 를 무시한다" 는 분기에 걸려
 * 넘어가기를 시험할 수 없다. `0.0.0.0` 으로 연결하면 같은 기계에 닿는다.
 *
 *   pnpm check
 */
import http from "node:http";
import type {AddressInfo} from "node:net";

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

type Node = {url: string; hits: () => number; reset: () => void; close: () => void};

/** `block` 이 null 이면 503 을 낸다 (죽은 노드) */
async function fakeNode(block: number | null, host = "127.0.0.1"): Promise<Node> {
  let hits = 0;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      hits++;
      if (block === null) {
        res.writeHead(503);
        res.end("down");
        return;
      }
      const {id} = JSON.parse(body) as {id: number};
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({jsonrpc: "2.0", id, result: `0x${block.toString(16)}`}));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const {port} = server.address() as AddressInfo;
  return {url: `http://${host}:${port}`, hits: () => hits, reset: () => (hits = 0), close: () => server.close()};
}

const dead = await fakeNode(null);
const paid = await fakeNode(16);
const pub = await fakeNode(99, "0.0.0.0");

process.env.NEXT_PUBLIC_GIWA_RPC = pub.url;
const {createPublicClient} = await import("viem");
const {giwaTransport, paidRpcUrls} = await import("../lib/chain/rpc.js");

async function blockWith(urls: string): Promise<bigint> {
  process.env.GIWA_RPC_URLS = urls;
  for (const n of [dead, paid, pub]) n.reset();
  return createPublicClient({transport: giwaTransport()}).getBlockNumber({cacheTime: 0});
}

console.log("\n유료 RPC 넘어가기");

ok("비어 있으면 공개 노드만", (await blockWith("")) === 99n && pub.hits() === 1);
ok("유료 노드가 살아 있으면 공개 노드에 안 간다", (await blockWith(paid.url)) === 16n && pub.hits() === 0);
ok(
  "유료 노드가 죽으면 짧게 한 번 더 묻고 공개 노드로",
  (await blockWith(dead.url)) === 99n && dead.hits() === 2 && pub.hits() === 1,
  `dead=${dead.hits()} pub=${pub.hits()}`,
);
ok("적은 순서대로 — 죽은 것 다음 산 것", (await blockWith(`${dead.url}, ${paid.url}`)) === 16n && pub.hits() === 0);
{
  /* 로그 조회는 유료 노드에 안 간다 — Alchemy 무료는 getLogs 10블록까지라 매번 거절당한다 (2026-11-30) */
  process.env.GIWA_RPC_URLS = paid.url;
  for (const n of [dead, paid, pub]) n.reset();
  const t = giwaTransport()({});
  await t.request({method: "eth_getLogs", params: [{fromBlock: "0x0", toBlock: "0x10"}]});
  ok("eth_getLogs 는 공개 노드로", pub.hits() === 1 && paid.hits() === 0, `paid=${paid.hits()} pub=${pub.hits()}`);
  await t.request({method: "eth_call", params: [{to: "0x0000000000000000000000000000000000000000", data: "0x"}, "latest"]});
  ok("그 밖은 유료 노드로", paid.hits() === 1 && pub.hits() === 1, `paid=${paid.hits()} pub=${pub.hits()}`);
}
ok("공백·빈 칸은 버린다", (process.env.GIWA_RPC_URLS = ` ${paid.url} ,, `, paidRpcUrls()).length === 1);

for (const n of [dead, paid, pub]) n.close();

if (fail) {
  console.error(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 유료 RPC 넘어가기 전부 통과");
/* 요청 집계 타이머(1분)가 프로세스를 붙잡지 않게 */
process.exit(0);
