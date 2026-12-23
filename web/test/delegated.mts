/**
 * EIP-7702 위임 계정 미션의 체인 판정 회귀 테스트 (`actorEmitter` · `delegated_account`, 2026-12-22).
 *
 * **네트워크를 타지 않는다.** 로컬에 가짜 노드를 띄워 영수증 · 블록 · 계정 코드(`eth_getCode`)를 돌려주고,
 * `checkTxMission` · `checkDelegated` 가 그 코드로 가르는지 본다. 순수 판정(`judgeTx`)은 `mission.mts` 가 본다.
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

const USER = "0x" + "bb".repeat(20);
const RELAYER = "0x" + "ee".repeat(20);
const FAKE = "0x" + "dd".repeat(20);
const DELEGATE = "0x3b091a05ce72ef813f1d2c4ecba98b4c77ded611";
const DELEGATE_OLD = "0x8741e182a22271e0ed1c7c401cd6e2437e629353";
const EVIL = "0x" + "12".repeat(20);
const designator = (d: string) => "0xef0100" + d.slice(2);

const BLOCK = 1_000;
const BATCH = "BatchExecuted(bytes32,uint256,uint256,uint8,bool)";
const {keccak256, toHex} = await import("viem");
const topic0 = keccak256(toHex(BATCH));
const hash = (n: number) => "0x" + n.toString(16).padStart(64, "0");

/** 가짜 노드가 가진 것 — 주소(소문자) → 블록(`BLOCK` · `latest`)별 코드. 값이 `ERR` 면 JSON-RPC 오류 (옛 상태를 안 주는 노드) */
const ERR = Symbol("err");
const codes = new Map<string, {block?: string | typeof ERR; latest?: string | typeof ERR}>();
const txs = new Map<string, {from: string; to: string | null; status: "0x1" | "0x0"; logs: {address: string; topics: string[]}[]}>();

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const {id, method, params} = JSON.parse(body) as {id: number; method: string; params: unknown[]};
    const reply = (result: unknown) => res.end(JSON.stringify({jsonrpc: "2.0", id, result}));
    const error = () => res.end(JSON.stringify({jsonrpc: "2.0", id, error: {code: -32000, message: "missing trie node"}}));
    res.setHeader("content-type", "application/json");
    if (method === "eth_getTransactionReceipt") {
      const t = txs.get(String(params[0]));
      if (!t) return reply(null);
      return reply({
        blockHash: hash(BLOCK),
        blockNumber: "0x" + BLOCK.toString(16),
        contractAddress: null,
        cumulativeGasUsed: "0x5208",
        effectiveGasPrice: "0x1",
        from: t.from,
        gasUsed: "0x5208",
        logs: t.logs.map((l, i) => ({address: l.address, topics: l.topics, data: "0x", blockHash: hash(BLOCK), blockNumber: "0x" + BLOCK.toString(16), logIndex: "0x" + i.toString(16), removed: false, transactionHash: String(params[0]), transactionIndex: "0x0"})),
        logsBloom: "0x" + "00".repeat(256),
        status: t.status,
        to: t.to,
        transactionHash: String(params[0]),
        transactionIndex: "0x0",
        type: "0x2",
      });
    }
    if (method === "eth_getBlockByNumber")
      return reply({number: String(params[0]), hash: hash(BLOCK), parentHash: hash(BLOCK - 1), timestamp: "0x7d0", transactions: [], gasLimit: "0x1", gasUsed: "0x1", miner: RELAYER, nonce: "0x0000000000000000", difficulty: "0x0", totalDifficulty: "0x0", size: "0x1", extraData: "0x", logsBloom: "0x" + "00".repeat(256), sha3Uncles: hash(0), stateRoot: hash(0), transactionsRoot: hash(0), receiptsRoot: hash(0), mixHash: hash(0), uncles: []});
    if (method === "eth_getCode") {
      const c = codes.get(String(params[0]).toLowerCase());
      const v = params[1] === "latest" ? c?.latest : c?.block;
      if (v === ERR) return error();
      return reply(v ?? "0x");
    }
    return error();
  });
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
process.env.NEXT_PUBLIC_GIWA_RPC = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
process.env.NEXT_PUBLIC_RPC_RETRY_COUNT = "0";

const {checkTxMission} = await import("../lib/server/txMission.js");
const {checkDelegated} = await import("../lib/server/delegatedMission.js");

const lev: any = {
  template: "onchain_tx",
  params: {since: 1_000, chain: 91342, event: BATCH, actorEmitter: true, delegates: [DELEGATE, DELEGATE_OLD]},
  rules: [],
};
const run = (h: string, m = lev, who = USER) => checkTxMission({hash: h as `0x${string}`, mission: m, recipient: who as `0x${string}`, deadline: 3_000});
const code = (v: any) => (v.ok ? "ok" : v.code);
const addTx = (n: number, over: Partial<{from: string; to: string | null; status: "0x1" | "0x0"; emitter: string; topic: string}> = {}) => {
  txs.set(hash(n), {
    from: over.from ?? RELAYER,
    to: over.to === undefined ? USER : over.to,
    status: over.status ?? "0x1",
    logs: [{address: over.emitter ?? USER, topics: [over.topic ?? topic0, hash(99)]}],
  });
  return hash(n);
};

console.log("\n이벤트를 남긴 주소 = 참여자 · 계정 코드(7702)");
codes.set(USER, {block: designator(DELEGATE), latest: designator(DELEGATE)});
ok("릴레이어가 보낸 Leviosa 이벤트 — 위임된 계정이면 통과", code(await run(addTx(1))) === "ok");
codes.set(USER, {block: designator(DELEGATE_OLD), latest: designator(DELEGATE_OLD)});
ok("옛 위임 컨트랙트여도 통과", code(await run(addTx(2))) === "ok");

codes.set(USER, {block: designator(DELEGATE), latest: designator(DELEGATE)});
ok("tx 의 이벤트 서명이 다르면 tx_no_event", code(await run(addTx(3, {topic: hash(7)}))) === "tx_no_event");
ok("남의 주소가 남긴 이벤트는 tx_not_actor", code(await run(addTx(4, {emitter: FAKE}))) === "tx_not_actor");
ok("실패한 tx 는 tx_failed", code(await run(addTx(5, {status: "0x0"}))) === "tx_failed");
ok("없는 tx 는 tx_not_found", code(await run(hash(404))) === "tx_not_found");

/* 가짜 이벤트: 참여자 주소가 위임이 아닌 컨트랙트 코드면 (예: 위임 전 · 다른 컨트랙트) 통과 못 한다 */
codes.set(USER, {block: "0x6080604052348015600f57600080fd5b50", latest: "0x6080604052348015600f57600080fd5b50"});
ok("일반 컨트랙트 코드면 tx_not_delegated", code(await run(addTx(6))) === "tx_not_delegated");
codes.set(USER, {block: "0x", latest: "0x"});
ok("코드가 없는 지갑이면 tx_not_delegated", code(await run(addTx(7))) === "tx_not_delegated");
codes.set(USER, {block: designator(EVIL), latest: designator(EVIL)});
ok("다른 위임 컨트랙트면 tx_not_delegated", code(await run(addTx(8))) === "tx_not_delegated");
codes.set(USER, {block: designator(DELEGATE) + "00", latest: designator(DELEGATE) + "00"});
ok("위임 표시 뒤에 바이트가 더 붙으면 tx_not_delegated", code(await run(addTx(9))) === "tx_not_delegated");

/* 가짜 이벤트를 낸 뒤 위임을 바꿔서 청구하는 길 — tx 가 들어간 블록의 코드도 본다 */
codes.set(USER, {block: designator(EVIL), latest: designator(DELEGATE)});
ok("tx 때는 다른 위임이었다가 지금만 Leviosa 면 tx_not_delegated", code(await run(addTx(10))) === "tx_not_delegated");
codes.set(USER, {block: designator(DELEGATE), latest: designator(EVIL)});
ok("tx 때는 Leviosa 였지만 지금 위임이 바뀌었으면 tx_not_delegated", code(await run(addTx(11))) === "tx_not_delegated");
codes.set(USER, {block: designator(DELEGATE), latest: "0x"});
ok("tx 뒤에 위임을 풀었으면 tx_not_delegated", code(await run(addTx(12))) === "tx_not_delegated");

/* 못 읽으면 통과시키지도 탈락시키지도 않는다 */
codes.set(USER, {block: ERR, latest: designator(DELEGATE)});
ok("옛 블록의 상태를 못 읽으면 tx_unreadable", code(await run(addTx(13))) === "tx_unreadable");
codes.set(USER, {block: designator(DELEGATE), latest: ERR});
ok("지금 코드를 못 읽으면 tx_unreadable", code(await run(addTx(14))) === "tx_unreadable");

/* 코드는 참여자 주소의 것이다 — 다른 주소가 위임돼 있다고 통과하지 않는다 */
codes.set(USER, {block: "0x", latest: "0x"});
codes.set(FAKE, {block: designator(DELEGATE), latest: designator(DELEGATE)});
ok("남의 주소가 Leviosa 여도 내 주소가 아니면 통과 못 한다", code(await run(addTx(15, {emitter: FAKE}))) === "tx_not_actor");
ok("그 남이 청구하면 통과 (이벤트도 코드도 그 주소의 것)", code(await run(addTx(16, {emitter: FAKE}), lev, FAKE)) === "ok");

/* emitter 가 아닌 옛 미션은 계정 코드를 묻지 않는다 */
const legacy: any = {template: "onchain_tx", params: {to: USER, since: 1_000, chain: 91342, event: BATCH}, rules: []};
ok("emitter 없는 옛 미션은 보낸 주소로 본다 (릴레이어 tx 는 탈락)", code(await run(addTx(17), legacy)) === "tx_not_sender");

console.log("\n지갑을 만들었다 (delegated_account)");
const wallet: any = {template: "delegated_account", params: {chain: 91342, delegates: [DELEGATE, DELEGATE_OLD]}, rules: []};
codes.set(USER, {latest: designator(DELEGATE)});
ok("Leviosa 위임이 걸려 있으면 통과", (await checkDelegated(wallet, USER as `0x${string}`)).ok);
codes.set(USER, {latest: designator(DELEGATE_OLD).toUpperCase().replace("0X", "0x")});
ok("옛 위임 · 대문자 코드도 통과", (await checkDelegated(wallet, USER as `0x${string}`)).ok);
codes.set(USER, {latest: "0x"});
ok("일반 지갑이면 not_delegated", code(await checkDelegated(wallet, USER as `0x${string}`)) === "not_delegated");
codes.set(USER, {latest: designator(EVIL)});
ok("다른 위임이면 not_delegated", code(await checkDelegated(wallet, USER as `0x${string}`)) === "not_delegated");
codes.set(USER, {latest: "0x6080604052"});
ok("일반 컨트랙트 코드면 not_delegated", code(await checkDelegated(wallet, USER as `0x${string}`)) === "not_delegated");
codes.set(USER, {latest: ERR});
ok("코드를 못 읽으면 account_unreadable", code(await checkDelegated(wallet, USER as `0x${string}`)) === "account_unreadable");
ok("체인 번호가 틀리면 account_unreadable", code(await checkDelegated({...wallet, params: {...wallet.params, chain: 999}}, USER as `0x${string}`)) === "account_unreadable");

server.close();
if (fail > 0) {
  console.error(`\n${fail}건 실패`);
  process.exit(1);
}
console.log("\n통과");
