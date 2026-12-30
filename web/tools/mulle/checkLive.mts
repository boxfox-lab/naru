/**
 * Mulle 미션 판정을 실제 GIWA 거래로 돌려 본다 — 예치할 설정 그대로에 체인만 읽는다(아무것도 보내지 않는다).
 * 시니어 볼트에 실제로 남은 예치 요청 · 출금 요청 tx 를 하나씩 찾아, 기간만 풀고 판정한다.
 *
 *   npx tsx tools/mulle/checkLive.mts
 */
import {createPublicClient, http, keccak256, toHex, type Address, type Hex} from "viem";
import {draftMission} from "../../lib/core/catalog";
import {ko} from "../../lib/i18n/ko";
import {checkTxMission} from "../../lib/server/txMission";
import {MULLE, kstAt, kstEnd, mulle} from "../partner/configs.mjs";

const pub = createPublicClient({transport: http(process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io")});
const STRANGER = "0x000000000000000000000000000000000000dEaD" as Address;
const FAR = 4_102_444_800; // 2100년 — 마감에 안 걸리게
const zero = "0x" + "0".repeat(64);
const drafts = mulle.drafts({opensAt: kstAt("2027-01-04T18:00"), closesAt: kstEnd("2027-01-17")}, [zero, zero], {});
const txs = drafts.filter((d) => d.template === "onchain_tx");
const rule = ko.project.admin.rule;
/* 예치 도구처럼 설정의 판정 칸(`patch`)까지 싣고 기간만 푼다 */
const loose = (d: (typeof txs)[number], since = 1) => {
  const m = draftMission({...d, since, opensAt: undefined, closesAt: undefined}, rule);
  return {...m, params: mulle.patch!(txs.indexOf(d), m.params) as typeof m.params};
};
const WRAPPER = "0x338b2327c5bd11208fbde5ef24f23ee651a37430"; // 이 볼트를 감싼 다른 서비스의 컨트랙트

/** 최근 블록부터 거슬러 그 이벤트가 있는 tx 하나 (`eth_getLogs` 1만 블록 한도, 최대 50번) */
async function sample(event: string, wrapped = false): Promise<{hash: Hex; from: Address}> {
  const head = (await pub.getBlockNumber()) - 20n; // 노드마다 최신 블록이 조금씩 달라 여유를 둔다
  for (let i = 0n; i < 50n; i++) {
    const logs = (await pub.request({
      method: "eth_getLogs",
      params: [{address: MULLE.seniorVault as Address, topics: [keccak256(toHex(event))], fromBlock: toHex(head - (i + 1n) * 9_999n), toBlock: toHex(head - i * 9_999n)}],
    })) as {transactionHash: Hex; topics: Hex[]}[];
    const hits = logs.filter((l) => (`0x${l.topics[2].slice(-40)}` === WRAPPER) === wrapped);
    if (hits.length > 0) {
      const hash = hits[hits.length - 1].transactionHash;
      return {hash, from: (await pub.getTransaction({hash})).from};
    }
  }
  throw new Error(`${event} 를 최근 50만 블록에서 못 찾았다`);
}

let fail = 0;
const check = (label: string, pass: boolean, extra: unknown) => {
  if (!pass) fail++;
  console.log(`${pass ? "✅" : "❌"} ${label} · ${JSON.stringify(extra)}`);
};
const [dep, red] = txs.map((t) => loose(t));
const [d, r, w] = await Promise.all([sample(MULLE.depositEvent), sample(MULLE.redeemEvent), sample(MULLE.depositEvent, true)]);
console.log(`   예치 ${d.hash} · ${d.from}\n   출금 ${r.hash} · ${r.from}`);
const run = (hash: Hex, mission: typeof dep, recipient: Address) => checkTxMission({hash, mission, recipient, deadline: FAR});
const a = await run(d.hash, dep, d.from);
check("예치 · 예치한 지갑", a.ok, a);
const b = await run(r.hash, red, r.from);
check("출금 요청 · 요청한 지갑", b.ok, b);
const c = await run(d.hash, red, d.from);
check("예치 tx 로 출금 미션", !c.ok && c.code === "tx_no_event", c);
const e = await run(r.hash, dep, r.from);
check("출금 tx 로 예치 미션", !e.ok && e.code === "tx_no_event", e);
const f = await run(d.hash, dep, STRANGER);
check("남의 지갑", !f.ok && f.code === "tx_not_actor", f);
const h = await run(w.hash, dep, w.from);
check("래퍼를 거친 예치", !h.ok && h.code === "tx_not_actor", h);
const g = await run(d.hash, loose(txs[0], FAR - 1), d.from);
check("시작 전 예치", !g.ok && g.code === "tx_too_early", g);
console.log(fail ? `실패 ${fail}건` : "전부 통과");
process.exit(fail ? 1 : 0);
