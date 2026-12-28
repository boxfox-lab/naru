/**
 * GiwaBets 미션 판정을 실제 GIWA 데이터로 돌려 본다 — 예치할 설정 그대로(`giwabets.drafts`)에 체인만 읽는다(아무것도 보내지 않는다).
 *
 * - 보유: GBETS 를 든 지갑은 통과, 빈 지갑은 `hold_too_small`
 * - 베팅: `GiwaBetsGames.latestBets` 로 같은 지갑이 서로 다른 라운드에 건 베팅 둘을 골라 그 tx 를 낸다. 기간(`since`)만 1 로 풀고 —
 *   맞는 지갑은 통과, 남은 `tx_not_sender`, `since` 를 먼 미래로 두면 `tx_too_early`(캠페인이 열린 뒤에 돌려도 같은 결과).
 *   첫 베팅 · 라운드 미션이 같은 라운드에 같은 열쇠를 내는지(한 라운드는 한 번만), 다른 라운드면 열쇠가 다른지도 본다.
 *
 *   OPENS_KST=2027-01-04T18:00 CLOSES_KST=2027-01-17 npx tsx tools/giwabets/checkLive.mts
 */
import {createPublicClient, http, keccak256, parseAbi, toHex, type Address, type Hex} from "viem";
import {draftMission} from "../../lib/core/catalog";
import {ko} from "../../lib/i18n/ko";
import {checkHold} from "../../lib/server/holdMission";
import {checkTxMission} from "../../lib/server/txMission";
import {GIWABETS, giwabets, kstAt, kstEnd} from "../partner/configs.mjs";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const pub = createPublicClient({transport: http(RPC)});
const STRANGER = "0x000000000000000000000000000000000000dEaD" as Address;
const FAR = 4_102_444_800; // 2100년 — 마감에 안 걸리게
const OPENS = kstAt(process.env.OPENS_KST ?? "2027-01-04T18:00");
const CLOSES = kstEnd(process.env.CLOSES_KST ?? "2027-01-17");

const drafts = giwabets.drafts({opensAt: OPENS, closesAt: CLOSES}, [], process.env);
const rule = ko.project.admin.rule;
const holdDraft = drafts.find((d) => d.template === "hold")!;
const [firstDraft, roundDraft] = drafts.filter((d) => d.template === "onchain_tx");
/* 기간만 푼 판정용 미션 — 나머지 칸은 예치할 것과 같다 */
const loose = (d: typeof firstDraft) => draftMission({...d, since: 1, opensAt: undefined, closesAt: undefined}, rule);

const GAMES = GIWABETS.games as Address;
const ABI = parseAbi([
  "function latestBets(uint256 skip, uint256 count) view returns ((uint256 number, address player, uint256 round, uint256 game, uint256 pick, uint256 placedAt, uint256 settleAt, uint256 target, uint256 line, uint8 state, uint256 result, uint256 payout)[])",
]);
const TOPIC0 = keccak256(toHex(GIWABETS.betEvent));
const num = (n: bigint) => `0x${n.toString(16).padStart(64, "0")}` as Hex;
const pad = (a: string) => `0x${a.slice(2).toLowerCase().padStart(64, "0")}` as Hex;

/** 그 베팅을 낸 tx — 라운드 · player 로 로그를 좁히고, 블록은 라운드 목표 블록 앞 9,000 안에서 찾는다(`eth_getLogs` 1만 블록 한도) */
async function betTx(b: {round: bigint; player: Address; target: bigint}): Promise<Hex> {
  const logs = (await pub.request({
    method: "eth_getLogs",
    params: [{address: GAMES, topics: [TOPIC0, num(b.round), pad(b.player)], fromBlock: toHex(b.target - 9_000n), toBlock: toHex(b.target)}],
  })) as {transactionHash: Hex}[];
  if (logs.length === 0) throw new Error(`라운드 ${b.round} · ${b.player} 의 BetPlaced 를 못 찾았다`);
  return logs[0].transactionHash;
}

let fail = 0;
const check = (label: string, pass: boolean, extra: unknown) => {
  if (!pass) fail++;
  console.log(`${pass ? "✅" : "❌"} ${label} · ${typeof extra === "string" ? extra : JSON.stringify(extra, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
};

/* 1) 보유 */
/* 같은 지갑 · 다른 라운드 한 쌍이 나올 때까지 최근 베팅을 50건씩 넘겨 본다(최대 500건). 지갑이 다르면 열쇠가 지갑 때문에 갈려 대조가 안 된다 */
type Bet = {player: Address; round: bigint; target: bigint};
const recent: Bet[] = [];
let pair: [Bet, Bet] | null = null;
for (let skip = 0n; skip < 500n && !pair; skip += 50n) {
  const page = await pub.readContract({address: GAMES, abi: ABI, functionName: "latestBets", args: [skip, 50n]});
  recent.push(...page);
  for (const x of recent) {
    const y = recent.find((z) => z.player === x.player && z.round !== x.round);
    if (y) {
      pair = [x, y];
      break;
    }
  }
  if (page.length < 50) break;
}
if (recent.length === 0) throw new Error("베팅이 아직 없다");
const holder = recent[0].player;
const holdMission = draftMission(holdDraft, rule);
const h1 = await checkHold(holdMission, holder);
check(`보유 · GBETS 를 든 지갑 ${holder}`, h1.ok, h1);
const h2 = await checkHold(holdMission, STRANGER);
check("보유 · 빈 지갑", !h2.ok && h2.code === "hold_too_small", h2);

/* 2) 베팅 — 서로 다른 라운드 둘 */
if (!pair) {
  console.log(`표본 없음 — 최근 베팅 ${recent.length}건에 같은 지갑이 서로 다른 라운드에 건 것이 없다`);
  process.exit(1);
}
const [a, b] = pair;
const [txA, txB] = [await betTx(a), await betTx(b)];
console.log(`   베팅 A 라운드 ${a.round} · ${a.player} · ${txA}\n   베팅 B 라운드 ${b.round} · ${b.player} · ${txB}`);
const first = loose(firstDraft);
const round = loose(roundDraft);
const fA = await checkTxMission({hash: txA, mission: first, recipient: a.player, deadline: FAR});
check("첫 베팅 · 베팅 A 를 건 지갑", fA.ok && !!fA.evidence, fA);
const rA = await checkTxMission({hash: txA, mission: round, recipient: a.player, deadline: FAR});
check("라운드 · 같은 베팅 A → 첫 베팅과 같은 열쇠(체인이 두 번째를 막는다)", rA.ok && fA.ok && rA.evidence === fA.evidence, rA.ok ? rA.evidence ?? "" : rA);
const rB = await checkTxMission({hash: txB, mission: round, recipient: b.player, deadline: FAR});
check("라운드 · 다른 라운드 베팅 B → 다른 열쇠", rB.ok && fA.ok && rB.evidence !== fA.evidence, rB.ok ? rB.evidence ?? "" : rB);
const s = await checkTxMission({hash: txA, mission: first, recipient: STRANGER, deadline: FAR});
check("첫 베팅 · 남의 지갑", !s.ok && s.code === "tx_not_sender", s);
const early = await checkTxMission({hash: txA, mission: draftMission({...firstDraft, since: FAR - 1, opensAt: undefined, closesAt: undefined}, rule), recipient: a.player, deadline: FAR});
check("첫 베팅 · since 보다 앞선 베팅", !early.ok && early.code === "tx_too_early", early);
const real = draftMission(firstDraft, rule);
check(`설정의 since = 공개 시각(${process.env.OPENS_KST ?? "2027-01-04T18:00"} KST)`, real.params.since === OPENS, String(real.params.since));

console.log(fail ? `실패 ${fail}건` : "전부 통과");
process.exit(fail ? 1 : 0);
