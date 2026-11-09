import http from "node:http";
import type {AddressInfo} from "node:net";

/*
 * 유료 RPC → 공개 노드 넘어가기 (2026-11-09 · DEPLOY.md §유료 RPC).
 * 네트워크를 타지 않는다 — 로컬에 가짜 노드를 띄우고 어디로 몇 번 갔는지 센다.
 *
 * `@config/env` 는 들여오는 순간 값을 굳히므로 경우마다 환경을 바꾸고 모듈을 새로 들여온다.
 * 공개 노드는 `0.0.0.0` 으로 둔다 — `127.0.0.1` 이면 "로컬 포크라 유료 RPC 를 무시" 분기에 걸린다.
 */

type FakeNode = {url: (host?: string) => string; hits: () => number; close: () => Promise<void>};

/** `block` 이 null 이면 503 을 낸다 (죽은 노드) */
async function fakeNode(block: number | null): Promise<FakeNode> {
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
  return {
    url: (host = "127.0.0.1") => `http://${host}:${port}`,
    hits: () => hits,
    close: () => new Promise((r) => server.close(() => r())),
  };
}

function freshService(env: {GIWA_RPC: string; GIWA_RPC_URLS: string}) {
  Object.assign(process.env, env);
  let Svc!: typeof import("./rpc.service").RpcService;
  jest.isolateModules(() => {
    Svc = (require("./rpc.service") as typeof import("./rpc.service")).RpcService;
  });
  return new Svc();
}

/*
 * 경우마다 모듈을 새로 들여와서 첫 번은 viem 을 컴파일하느라 느리다. 다른 스펙과 같이 돌면 기본 5초를
 * 넘길 수 있다 — 배포 관문(`pnpm test`)이 가끔 막히지 않게 넉넉히 둔다.
 */
jest.setTimeout(30_000);

describe("RpcService transport", () => {
  beforeAll(() => {
    /* viem · 설정 모듈을 한 번 데워 둔다 */
    jest.isolateModules(() => require("./rpc.service"));
  });

  let dead: FakeNode;
  let paid: FakeNode;
  let pub: FakeNode;

  beforeEach(async () => {
    [dead, paid, pub] = await Promise.all([fakeNode(null), fakeNode(16), fakeNode(99)]);
  });

  afterEach(async () => {
    await Promise.all([dead, paid, pub].map((n) => n.close()));
    process.env.GIWA_RPC = "";
    process.env.GIWA_RPC_URLS = "";
  });

  it("should use only the public node when GIWA_RPC_URLS is empty", async () => {
    const rpc = freshService({GIWA_RPC: pub.url("0.0.0.0"), GIWA_RPC_URLS: ""});
    expect(await rpc.head()).toBe(99n);
    expect(pub.hits()).toBe(1);
  });

  it("should not touch the public node while a paid node answers", async () => {
    const rpc = freshService({GIWA_RPC: pub.url("0.0.0.0"), GIWA_RPC_URLS: paid.url()});
    expect(await rpc.head()).toBe(16n);
    expect(pub.hits()).toBe(0);
  });

  it("should retry a dead paid node once, then fall back to the public node", async () => {
    const rpc = freshService({GIWA_RPC: pub.url("0.0.0.0"), GIWA_RPC_URLS: dead.url()});
    expect(await rpc.head()).toBe(99n);
    expect(dead.hits()).toBe(2);
    expect(pub.hits()).toBe(1);
  });

  it("should try paid nodes in the order written", async () => {
    const rpc = freshService({GIWA_RPC: pub.url("0.0.0.0"), GIWA_RPC_URLS: ` ${dead.url()} ,, ${paid.url()} `});
    expect(await rpc.head()).toBe(16n);
    expect(dead.hits()).toBe(2);
    expect(pub.hits()).toBe(0);
  });

  it("should ignore paid nodes when GIWA_RPC is a local fork", async () => {
    const rpc = freshService({GIWA_RPC: pub.url("127.0.0.1"), GIWA_RPC_URLS: paid.url()});
    expect(await rpc.head()).toBe(99n);
    expect(paid.hits()).toBe(0);
  });
});
