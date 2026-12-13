/**
 * Numen 미션 판정을 실제 GIWA tx 로 돌려 본다 — 미션마다 Numen 컨트랙트의 최근 tx 하나를 받아 맞는 지갑은 통과, 다른 지갑은 떨어지는지.
 * 기간(`since`)만 0 으로 풀고 나머지는 예치할 설정 그대로다(`numenDrafts`). 체인만 읽는다.
 *
 *   npx tsx tools/numen/checkLive.mts
 */
import {createPublicClient, http, type Address, type Hex} from "viem";
import {draftMission} from "../../lib/core/catalog";
import {ko} from "../../lib/i18n/ko";
import {checkTxMission} from "../../lib/server/txMission";
import {NUMEN, numenDrafts} from "./campaign.mjs";

const RPC = "https://sepolia-rpc.giwa.io";
const EXPLORER = "https://sepolia-explorer.giwa.io/api/v2";
const pub = createPublicClient({transport: http(RPC)});
const STRANGER = "0x000000000000000000000000000000000000dEaD" as Address;
const FAR = 4_102_444_800; // 2100년 — 마감에 안 걸리게

/** 그 컨트랙트가 남긴 최근 로그 중 이 이벤트를 남긴 tx */
async function sampleTx(contract: string, event: string): Promise<Hex> {
  const {keccak256, toHex} = await import("viem");
  const topic = keccak256(toHex(event));
  const r = (await (await fetch(`${EXPLORER}/addresses/${contract}/logs`)).json()) as {items: {topics: string[]; transaction_hash: Hex}[]};
  const hit = r.items.find((l) => l.topics[0]?.toLowerCase() === topic);
  if (!hit) throw new Error(`${event} 로그가 최근 50건에 없다`);
  return hit.transaction_hash;
}

let fail = 0;
for (const [i, d] of numenDrafts().entries()) {
  if (d.template !== "onchain_tx") continue;
  const mission = draftMission({...d, since: 1}, ko.project.admin.rule);
  const hash = await sampleTx(d.to, d.event!);
  const tx = await pub.getTransaction({hash});
  /* 받을 사람 — 졸업은 그 토큰을 만든 사람, 나머지는 보낸 사람 */
  let who: Address = tx.from;
  if (d.actorCall) {
    const r = await pub.getTransactionReceipt({hash});
    const {keccak256, toHex} = await import("viem");
    const log = r.logs.find((l) => l.address.toLowerCase() === d.to && l.topics[0] === keccak256(toHex(d.event!)))!;
    const ret = await pub.call({to: d.to as Address, data: `0x${"0".repeat(0)}${(await import("viem")).toFunctionSelector("curve(address)").slice(2)}${log.topics[1]!.slice(2)}` as Hex});
    who = `0x${ret.data!.slice(26, 66)}` as Address;
  }
  const good = await checkTxMission({hash, mission, recipient: who, deadline: FAR});
  const bad = await checkTxMission({hash, mission, recipient: STRANGER, deadline: FAR});
  const pass = good.ok && !bad.ok;
  if (!pass) fail++;
  console.log(`${pass ? "✅" : "❌"} ${i} ${d.title} · ${hash.slice(0, 12)}… · 받는 지갑 ${who.slice(0, 10)}… ${JSON.stringify(good)} · 남 ${JSON.stringify(bad)}`);
}
console.log(fail ? `실패 ${fail}건` : "전부 통과");
process.exit(fail ? 1 : 0);
