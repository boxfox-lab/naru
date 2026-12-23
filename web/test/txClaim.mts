/**
 * `POST /api/mission/tx` 의 입구 검사 뒤 몫(`runTxClaim`) — 중복 검사 · 판정 · 지급의 순서와 지급에 넘어가는 근거 열쇠.
 *
 * **네트워크를 타지 않는다.** 체인을 읽는 `workUsed` · `checkTxMission` · `payClaim` 을 스텁으로 갈아 끼워 불린 순서와 넘어간 열쇠를 본다.
 * 스텁 `payClaim` 은 진짜처럼 이미 쓴 열쇠면 `work_used` 를 낸다 (에스크로가 열쇠 해시를 한 번만 받는 것을 흉내).
 *
 *   pnpm check
 */
import {keccak256, toHex} from "viem";
import {runTxClaim, type TxClaimDeps} from "../lib/server/txClaim.js";
import {eventEvidence, judgeTx, type TxFacts, type TxVerdict} from "../lib/server/txMission.js";

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const GAME = "0x" + "c1".repeat(20);
const ALICE = "0x" + "a1".repeat(20);
const BET_TOPIC0 = "0x1b8a9031cb9351278d70a994f81536e9e08c91162e64f92b2fe4766fb7a891b4";
const num = (n: number) => "0x" + n.toString(16).padStart(64, "0");
const pad = (a: string) => "0x" + a.slice(2).padStart(64, "0");
const bet = (round: number) => ({address: GAME, topics: [BET_TOPIC0, num(round), pad(ALICE)], data: "0x"});
const H1 = ("0x" + "11".repeat(32)) as `0x${string}`;
const H2 = ("0x" + "22".repeat(32)) as `0x${string}`;

const ctxOf = (params: Record<string, unknown>): any => ({
  chain: {id: 1000029, deadline: 3_000},
  termId: 0,
  mission: {template: "onchain_tx", params: {to: GAME, since: 1_000, ...params}, rules: []},
  recipient: ALICE,
  claimed: 0,
  body: {},
});
const valueMission = {event: "BetPlaced(uint256,address,uint256,uint256)", distinctTopic: 1, distinctActor: 2};
const plainMission = {};

/** 판정은 진짜 `judgeTx` 로 — 영수증만 가짜다. `rounds` 가 이 tx 가 남긴 라운드들 */
function harness(rounds: Record<string, number[]>) {
  const calls: string[] = [];
  const used = new Set<string>();
  const paid: string[] = [];
  const deps: TxClaimDeps = {
    workUsed: async (_id, key) => (calls.push(`workUsed:${key}`), used.has(keccak256(toHex(key)))),
    checkTxMission: async ({hash, mission, recipient, deadline}) => {
      calls.push("check");
      const facts: TxFacts = {status: "success", from: ALICE, to: GAME, logs: (rounds[hash] ?? []).map(bet), time: 2_000};
      return judgeTx(facts, mission, recipient, deadline);
    },
    payClaim: async (res, _ctx, evidence) => {
      calls.push(`pay:${evidence}`);
      const h = keccak256(toHex(evidence));
      if (used.has(h)) return res.status(200).json({status: "used", code: "work_used"});
      used.add(h);
      paid.push(evidence);
      return res.status(200).json({status: "paid"});
    },
  };
  return {calls, deps, paid};
}
const run = async (ctx: any, hash: `0x${string}`, deps: TxClaimDeps) => {
  let out: any;
  const res: any = {status: () => ({json: (b: unknown) => ((out = b), res)})};
  await runTxClaim(res, ctx, hash, deps);
  return out;
};

console.log("1) 값 단위 미션 — 같은 값을 두 번 내면 두 번째는 work_used");
{
  const h = harness({[H1]: [7], [H2]: [7]});
  const ctx = ctxOf(valueMission);
  const a = await run(ctx, H1, h.deps);
  const b = await run(ctx, H2, h.deps);
  ok("첫 tx 는 지급", a.status === "paid");
  ok("같은 값의 다른 tx 는 work_used", b.status === "used" && b.code === "work_used", JSON.stringify(b));
  ok("지급은 한 번뿐", h.paid.length === 1);
}

console.log("2) 판정이 ok 인데 evidence 가 없으면 tx_unreadable · 지급 함수는 안 불린다");
{
  const h = harness({});
  h.deps.checkTxMission = async () => ({ok: true}) as TxVerdict;
  const out = await run(ctxOf(valueMission), H1, h.deps);
  ok("unavailable · tx_unreadable", out.status === "unavailable" && out.code === "tx_unreadable", JSON.stringify(out));
  ok("payClaim 이 불리지 않았다", !h.calls.some((c) => c.startsWith("pay:")), h.calls.join(" "));
}

console.log("3) 옛 미션 — 중복 검사가 체인 읽기 전에 불리고 지급에 tx:<해시> 가 넘어간다");
{
  const h = harness({[H1]: [7]});
  const out = await run(ctxOf(plainMission), H1, h.deps);
  const first = h.calls.findIndex((c) => c.startsWith("workUsed:"));
  const check = h.calls.indexOf("check");
  ok("workUsed 가 판정(체인 읽기)보다 먼저", first >= 0 && check > first, h.calls.join(" "));
  ok("workUsed 에 tx:<해시> 가 넘어간다", h.calls[first] === `workUsed:tx:${H1}`);
  ok("지급에 tx:<해시> 가 넘어간다", h.paid[0] === `tx:${H1}` && out.status === "paid", String(h.paid[0]));
  const again = await run(ctxOf(plainMission), H1, h.deps);
  h.calls.length = 0;
  const again2 = await run(ctxOf(plainMission), H1, h.deps);
  ok("이미 쓴 tx 는 체인을 읽지 않고 work_used", again.status === "used" && again2.status === "used" && !h.calls.includes("check"), h.calls.join(" "));
  const hA = harness({});
  hA.deps.checkTxMission = async () => ({ok: true});
  await run(ctxOf({event: "Settled(uint256,address,address)", actorTopic: 2}), H2, hA.deps);
  ok("받는 쪽 미션은 `tx:<해시>:<지갑>` (옛 열쇠 그대로)", hA.paid[0] === `tx:${H2}:${ALICE}`, String(hA.paid[0]));
  const hC = harness({});
  hC.deps.checkTxMission = async () => ({ok: true});
  await run(ctxOf({chain: 8453}), H2, hC.deps);
  ok("다른 체인 미션은 `tx:<체인>:<해시>`", hC.paid[0] === `tx:8453:${H2}`, String(hC.paid[0]));
}

console.log("4) 값 단위 미션 — 판정이 준 evidence 가 그대로 지급에 넘어간다");
{
  const h = harness({[H1]: [7]});
  const ctx = ctxOf(valueMission);
  await run(ctx, H1, h.deps);
  const want = eventEvidence(ctx.mission, num(7), ALICE);
  ok("지급 열쇠 = eventEvidence(…)", h.paid[0] === want, h.paid[0]);
  ok("tx 해시 열쇠는 한 번도 조회되지 않았다", !h.calls.some((c) => c.startsWith("workUsed:")), h.calls.join(" "));
  ok("판정이 거절하면 지급이 불리지 않는다", await (async () => {
    const h2 = harness({[H1]: []});
    const out = await run(ctx, H1, h2.deps);
    return out.status === "rejected" && out.code === "tx_no_event" && !h2.calls.some((c) => c.startsWith("pay:"));
  })());
}

if (fail) {
  console.error(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ tx 청구 순서 전부 통과");
