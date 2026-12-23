/**
 * `onchain_tx` 의 `distinctTopic` — 일의 단위를 tx 가 아니라 이벤트 indexed 인자 하나로 센다.
 *
 * **네트워크를 타지 않는다.** 판정(`judgeTx`)과 근거 열쇠(`eventEvidence` · `txEvidence`)만 본다.
 * 같은 일을 두 번 막는 것은 체인(에스크로 `workUsed`)이 하지만, 열쇠가 같은지 다른지가 곧 그 결과라서
 * 아래 `ledger` 가 에스크로처럼 열쇠 해시를 한 번만 받아 청구 순서를 흉내 낸다.
 *
 *   pnpm check
 */
import {keccak256, toHex} from "viem";
import {draftMission, draftProblem} from "../lib/core/catalog.js";
import {missionProblem, missionTermsProblem} from "../lib/core/mission.js";
import {distinctUnit, eventEvidence, judgeTx, txEvidence, type TxFacts} from "../lib/server/txMission.js";

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const pad = (a: string) => "0x" + a.slice(2).padStart(64, "0");
const num = (n: bigint | number) => "0x" + BigInt(n).toString(16).padStart(64, "0");
const code = (v: any) => (v.ok ? "ok" : v.code);

const GAME = "0x" + "c1".repeat(20);
const OTHER_CONTRACT = "0x" + "c2".repeat(20);
const ALICE = "0x" + "a1".repeat(20);
const BOB = "0x" + "b2".repeat(20);
const BET = "BetPlaced(uint256,address,uint256,uint256)";
const BET_TOPIC0 = "0x1b8a9031cb9351278d70a994f81536e9e08c91162e64f92b2fe4766fb7a891b4";
const bet = (round: number, player: string, address = GAME) => ({
  address,
  topics: [BET_TOPIC0, num(round), pad(player)],
  data: "0x" + "00".repeat(64),
});
const tx = (logs: any[], over: Partial<TxFacts> = {}): TxFacts => ({status: "success", from: ALICE, to: GAME, logs, time: 2_000, ...over});
const mission = (params: Record<string, unknown> = {}) =>
  ({template: "onchain_tx", params: {to: GAME, since: 1_000, event: BET, distinctTopic: 1, distinctActor: 2, ...params}, rules: []}) as any;

console.log("1) 근거 열쇠 모양");
ok("이벤트 서명이 실제 컨트랙트의 topic0 과 같다", keccak256(toHex(BET)) === BET_TOPIC0);
const m = mission();
const j1 = judgeTx(tx([bet(7, ALICE)]), m, ALICE, 3_000) as any;
ok("같은 지갑 · 같은 라운드 tx 가 통과하고 열쇠를 돌려준다", j1.ok && typeof j1.evidence === "string");
ok("열쇠 모양: ev:<컨트랙트>:<topic0>:<번호>:<값>:<지갑> (전부 소문자)", j1.evidence === `ev:${GAME}:${BET_TOPIC0}:1:${num(7)}:${ALICE}`, j1.evidence);
ok("tx 해시가 열쇠에 안 들어간다", !j1.evidence.includes("tx:"));
ok("열쇠는 `tx:` 로 시작하지 않는다 (옛 열쇠와 안 겹친다)", !j1.evidence.startsWith("tx:"));
const hashA = "0x" + "11".repeat(32);
ok("어떤 해시의 옛 열쇠와도 같지 않다", j1.evidence !== txEvidence(m, hashA, ALICE) && j1.evidence !== txEvidence({...m, params: {...m.params, actorTopic: 2}}, hashA, ALICE));
const j1b = judgeTx(tx([bet(7, ALICE)], {from: ALICE.toUpperCase().replace("0X", "0x")}), m, ALICE.toUpperCase().replace("0X", "0x"), 3_000) as any;
ok("지갑 대소문자가 달라도 같은 열쇠", j1b.ok && j1b.evidence === j1.evidence);
const upper = (l: any) => ({...l, topics: l.topics.map((t: string) => t.toUpperCase().replace("0X", "0x")), address: l.address.toUpperCase().replace("0X", "0x")});
const j1c = judgeTx(tx([upper(bet(7, ALICE))]), m, ALICE, 3_000) as any;
ok("노드가 대문자 topic · 주소를 줘도 같은 열쇠", j1c.ok && j1c.evidence === j1.evidence);
const long = j1.evidence.length;
ok("열쇠는 해시로 올라가므로 길이는 문제가 아니다 (keccak256 은 32바이트 고정)", long > 150 && /^0x[0-9a-f]{64}$/.test(keccak256(toHex(j1.evidence))), `${long}자`);

console.log("2) 청구 순서 흉내 — 에스크로는 열쇠 해시를 한 번만 받는다");
const used = new Set<string>();
const claim = (facts: TxFacts, ms: any, who: string) => {
  const v = judgeTx(facts, ms, who, 3_000) as any;
  if (!v.ok) return v.code as string;
  const h = keccak256(toHex(v.evidence));
  if (used.has(h)) return "work_used";
  used.add(h);
  return "paid";
};
ok("라운드 7 첫 베팅 tx → 지급", claim(tx([bet(7, ALICE)]), m, ALICE) === "paid");
ok("같은 지갑 · 같은 라운드 · 다른 tx → 막힌다", claim(tx([bet(7, ALICE)]), m, ALICE) === "work_used");
ok("같은 지갑 · 다른 라운드 → 지급", claim(tx([bet(8, ALICE)]), m, ALICE) === "paid");
ok("다른 지갑 · 같은 라운드 → 지급", claim(tx([bet(7, BOB)], {from: BOB}), m, BOB) === "paid");
ok("그 지갑의 같은 라운드는 다시 막힌다", claim(tx([bet(7, BOB)], {from: BOB}), m, BOB) === "work_used");
ok("같은 컨트랙트 · 이벤트를 보는 다른 미션과 열쇠를 나눈다 (한 라운드를 두 미션에서 못 받는다)", claim(tx([bet(8, ALICE)]), mission({reward: 5, title: "다른 미션"}), ALICE) === "work_used");
ok("tx 해시 열쇠 미션과는 열쇠가 달라 같은 tx 로 둘 다 받을 수 있다", judgeTx(tx([bet(9, ALICE)]), {...m, params: {to: GAME, since: 1_000, event: BET}}, ALICE, 3_000).ok && (judgeTx(tx([bet(9, ALICE)]), {...m, params: {to: GAME, since: 1_000, event: BET}}, ALICE, 3_000) as any).evidence === undefined);

console.log("3) 한 tx 에 여러 로그");
ok("같은 라운드로 두 번 건 tx 는 한 건", (judgeTx(tx([bet(7, ALICE), bet(7, ALICE)]), m, ALICE, 3_000) as any).evidence === j1.evidence);
ok("두 라운드가 한 tx 에 있으면 tx_multi_topic", code(judgeTx(tx([bet(7, ALICE), bet(8, ALICE)]), m, ALICE, 3_000)) === "tx_multi_topic");
ok("남의 베팅(참여자 칸이 다른 지갑)은 세지 않는다 — 내 라운드 하나만 남는다", (judgeTx(tx([bet(7, ALICE), bet(8, BOB)]), m, ALICE, 3_000) as any).evidence === j1.evidence);
ok("내가 부른 tx 에 남의 베팅만 있으면(대리 호출) tx_no_event — 남의 라운드를 내 지갑으로 못 받는다", code(judgeTx(tx([bet(8, BOB)]), m, ALICE, 3_000)) === "tx_no_event");
ok("남의 베팅 + 내 베팅 두 라운드면 내 것이 둘이라 tx_multi_topic", code(judgeTx(tx([bet(8, BOB), bet(7, ALICE), bet(9, ALICE)]), m, ALICE, 3_000)) === "tx_multi_topic");
ok("다른 컨트랙트가 남긴 같은 이벤트 로그는 세지 않는다", (judgeTx(tx([bet(7, ALICE), bet(99, ALICE, OTHER_CONTRACT)]), m, ALICE, 3_000) as any).evidence === j1.evidence);
ok("다른 이벤트 로그는 세지 않는다", (judgeTx(tx([{address: GAME, topics: ["0x" + "ab".repeat(32), num(55)], data: "0x"}, bet(7, ALICE)]), m, ALICE, 3_000) as any).evidence === j1.evidence);
ok("대상 컨트랙트가 아닌 곳이 같은 이벤트만 남기면 tx_wrong_target", code(judgeTx(tx([bet(7, ALICE, OTHER_CONTRACT)], {to: OTHER_CONTRACT}), m, ALICE, 3_000)) === "tx_wrong_target");
ok("참여자가 만든 컨트랙트가 라우터로 불러도 열쇠는 대상(to) 컨트랙트 로그에서만 나온다", (judgeTx(tx([bet(3, ALICE, OTHER_CONTRACT), bet(7, ALICE)], {to: OTHER_CONTRACT}), m, ALICE, 3_000) as any).evidence === j1.evidence);

console.log("4) 받는 쪽 미션(actorTopic)과 같이 쓸 때");
const SETTLED = "Settled(uint256,address,address)";
const VERIFIER = "0x" + "c3".repeat(20);
const settle = (id: number, dev: string, ver = VERIFIER) => ({address: GAME, topics: [keccak256(toHex(SETTLED)), num(id), pad(dev), pad(ver)], data: "0x"});
const ms = mission({event: SETTLED, actorTopic: 2, topicIs: [`3:${VERIFIER}`], distinctTopic: 1, distinctActor: undefined});
ok("actorTopic(2) + distinctTopic(1) 은 검사를 통과", missionProblem(ms) === null);
const jActor = judgeTx(tx([settle(5, BOB), settle(6, ALICE)], {from: VERIFIER}), ms, ALICE, 3_000) as any;
ok("참여자가 받은 로그의 값만 열쇠가 된다 (남의 것은 무시)", jActor.ok && jActor.evidence === `ev:${GAME}:${keccak256(toHex(SETTLED))}:1:${num(6)}:${ALICE}`, jActor.evidence);
ok("참여자가 받은 로그가 둘이고 값이 다르면 tx_multi_topic", code(judgeTx(tx([settle(5, ALICE), settle(6, ALICE)], {from: VERIFIER}), ms, ALICE, 3_000)) === "tx_multi_topic");

console.log("5) 값 · 번호가 어긋날 때");
ok("indexed 가 둘뿐인 이벤트에 값 칸 3 → tx_no_event", code(judgeTx(tx([bet(7, ALICE)]), mission({distinctTopic: 3}), ALICE, 3_000)) === "tx_no_event");
ok("칸이 없는 미션(검사를 못 지난 모양)은 아무것도 세지 않는다", code(judgeTx(tx([bet(7, ALICE)]), mission({distinctActor: undefined}), ALICE, 3_000)) === "tx_no_event");
ok("참여자 칸을 엉뚱한 번호로 적으면(값 칸 2 · 참여자 칸 1) 그 칸이 지갑이 아니라 tx_no_event", code(judgeTx(tx([bet(7, ALICE)]), mission({distinctTopic: 2, distinctActor: 1}), ALICE, 3_000)) === "tx_no_event");
ok("값 칸 번호가 다르면 같은 값이어도 열쇠가 다르다", eventEvidence(mission({distinctTopic: 1}), num(5), ALICE) !== eventEvidence(mission({distinctTopic: 2}), num(5), ALICE));
ok("참여자 칸 번호는 열쇠에 안 들어간다", eventEvidence(mission({distinctActor: 2}), num(5), ALICE) === eventEvidence(mission({distinctActor: 3}), num(5), ALICE));
ok("32바이트가 아닌 topic 은 이벤트로 치지 않는다", code(judgeTx(tx([{...bet(7, ALICE), topics: [BET_TOPIC0, "0x07", pad(ALICE)]}]), m, ALICE, 3_000)) === "tx_no_event");
ok("이벤트 로그가 없으면 tx_no_event", code(judgeTx(tx([]), m, ALICE, 3_000)) === "tx_no_event");
ok("남이 보낸 tx 는 값을 보기 전에 tx_not_sender", code(judgeTx(tx([bet(7, ALICE)]), m, BOB, 3_000)) === "tx_not_sender");
ok("실패 tx · 시즌 전 · 마감 뒤 tx 는 열쇠 전에 떨어진다", code(judgeTx(tx([bet(7, ALICE)], {status: "reverted"}), m, ALICE, 3_000)) === "tx_failed" && code(judgeTx(tx([bet(7, ALICE)], {time: 999}), m, ALICE, 3_000)) === "tx_too_early" && code(judgeTx(tx([bet(7, ALICE)], {time: 3_001}), m, ALICE, 3_000)) === "tx_too_late");
ok("distinctUnit 은 값이 없는 로그만 있으면 tx_no_event", code(distinctUnit(tx([{...bet(7, ALICE), topics: [BET_TOPIC0]}]), m, ALICE)) === "tx_no_event");

console.log("6) 체인 · 컨트랙트 · 이벤트가 다르면 열쇠가 다르다");
const base = eventEvidence(m, num(7), ALICE);
ok("GIWA(체인 91342)를 적어도 체인 칸 없는 미션과 같은 열쇠", eventEvidence(mission({chain: 91342}), num(7), ALICE) === base);
ok("다른 체인이면 `ev:<체인>:` 로 갈린다", eventEvidence(mission({chain: 8453}), num(7), ALICE) === `ev:8453:${base.slice(3)}`);
ok("다른 컨트랙트 · 다른 이벤트 · 다른 지갑 · 다른 값은 열쇠가 다르다", new Set([base, eventEvidence(mission({to: OTHER_CONTRACT}), num(7), ALICE), eventEvidence(mission({event: "Other(uint256,address)"}), num(7), ALICE), eventEvidence(m, num(7), BOB), eventEvidence(m, num(8), ALICE)]).size === 5);
ok("이벤트 서명의 공백은 같은 이벤트로 본다", eventEvidence(mission({event: "BetPlaced(uint256, address, uint256, uint256)"}), num(7), ALICE) === base);

console.log("7) 예치 전 검사 (missionProblem · draftProblem)");
ok("정상 미션은 통과", missionProblem(m) === null);
for (const bad of [0, 4, -1, 1.5, "1", null, NaN, [1], {}]) ok(`번호 ${Number.isNaN(bad) ? "NaN" : JSON.stringify(bad)} 는 거부`, missionProblem(mission({distinctTopic: bad})) !== null);
ok("이벤트가 없으면 거부", missionProblem(mission({event: undefined})) !== null);
ok("actorTopic 과 같은 번호는 거부", missionProblem(mission({event: SETTLED, actorTopic: 1, topicIs: [`3:${VERIFIER}`], distinctTopic: 1, distinctActor: undefined})) !== null);
ok("topicIs 가 잡은 번호는 거부", missionProblem(mission({event: SETTLED, actorTopic: 2, topicIs: [`3:${VERIFIER}`], distinctTopic: 3, distinctActor: undefined})) !== null);
ok("actorCall 과는 같이 못 쓴다", missionProblem(mission({actorCall: "curve(address):1:0"})) !== null);
ok("actorNotCall 은 actorTopic 짝으로 같이 쓸 수 있다", missionProblem(mission({event: SETTLED, actorTopic: 2, topicIs: [`3:${VERIFIER}`], actorNotCall: "getBounty(uint256):1:0", distinctTopic: 1, distinctActor: undefined})) === null);
ok("참여자 칸이 없으면 거부 (actorTopic 도 distinctActor 도 없다)", missionProblem(mission({distinctActor: undefined})) !== null);
for (const bad of [0, 4, "2", null, 1.5]) ok(`distinctActor ${JSON.stringify(bad)} 는 거부`, missionProblem(mission({distinctActor: bad})) !== null);
ok("참여자 칸이 값 칸과 같으면 거부", missionProblem(mission({distinctActor: 1})) !== null);
ok("distinctActor 만 있고 distinctTopic 이 없으면 거부", missionProblem(mission({distinctTopic: undefined})) !== null);
ok("actorTopic 과 distinctActor 를 같이 쓰면 거부", missionProblem(mission({event: SETTLED, actorTopic: 2, topicIs: [`3:${VERIFIER}`], distinctTopic: 1, distinctActor: 3})) !== null);
ok("참여자 칸이 topicIs 로 주소가 고정된 칸이면 거부", missionProblem(mission({event: SETTLED, topicIs: [`2:${VERIFIER}`], distinctTopic: 1, distinctActor: 2})) !== null);
ok("topicIs 는 다른 칸이면 distinctActor 와 같이 쓸 수 있다", missionProblem(mission({event: SETTLED, topicIs: [`3:${VERIFIER}`], distinctTopic: 1, distinctActor: 2})) === null);
ok("보낸 양 조건과 같이 쓸 수 있다", missionProblem(mission({spendToken: "0x" + "ee".repeat(20), spendRaw: "1"})) === null);
const draft = (o: Record<string, unknown> = {}) => ({template: "onchain_tx", reward: 10, slots: 5, perPerson: 3, to: GAME, since: 1_000, chain: 91342, event: BET, distinctTopic: 1, distinctActor: 2, ...o}) as any;
ok("초안: 정상은 통과하고 params 에 실린다", draftProblem(draft()) === null && draftMission(draft(), {} as any).params.distinctTopic === 1 && draftMission(draft(), {} as any).params.distinctActor === 2);
ok("초안: 참여자 칸이 없거나 값 칸과 같으면 tx_distinct_topic", draftProblem(draft({distinctActor: undefined})) === "tx_distinct_topic" && draftProblem(draft({distinctActor: 1})) === "tx_distinct_topic");
ok("초안: distinctActor 만 있으면 tx_distinct_topic", draftProblem(draft({distinctTopic: undefined})) === "tx_distinct_topic");
ok("초안: 번호가 범위 밖이면 tx_distinct_topic", draftProblem(draft({distinctTopic: 0})) === "tx_distinct_topic" && draftProblem(draft({distinctTopic: 4})) === "tx_distinct_topic");
ok("초안: 이벤트가 없으면 tx_distinct_topic", draftProblem(draft({event: undefined})) === "tx_distinct_topic" && draftProblem(draft({event: "  "})) === "tx_distinct_topic");
ok("초안: actorCall 과 같이 쓰면 tx_distinct_topic", draftProblem(draft({actorCall: "curve(address):1:0"})) === "tx_distinct_topic");
ok("초안: 엉뚱한 값(문자열 · NaN · 객체 · 배열 · null · 소수)은 던지지 않고 tx_distinct_topic", ["x", NaN, {}, [], null, 2.5].every((g) => draftProblem(draft({distinctTopic: g})) === "tx_distinct_topic" && draftProblem(draft({distinctActor: g})) === "tx_distinct_topic"));
ok("distinctTopic 이 없는 초안은 params 에 칸이 생기지 않는다", !("distinctTopic" in draftMission(draft({distinctTopic: undefined, distinctActor: undefined}), {} as any).params) && !("distinctActor" in draftMission(draft({distinctTopic: undefined, distinctActor: undefined}), {} as any).params));

console.log("7b) 한 캠페인 안의 조합 (`missionTermsProblem`)");
const termOf = (params: Record<string, unknown>) => ({mission: {template: "onchain_tx", params: {to: GAME, since: 1_000, ...params}, rules: []} as any, requirePreApproval: false, perPerson: 3});
const evTerm = termOf({event: BET, distinctTopic: 1, distinctActor: 2});
ok("값 단위 미션 하나만 있는 캠페인은 통과", missionTermsProblem([evTerm]) === null);
ok("같은 컨트랙트를 이벤트 없이 보는 tx 미션과 같이 두면 거부 (한 tx 가 둘 다 지급)", missionTermsProblem([termOf({}), evTerm]) !== null && missionTermsProblem([evTerm, termOf({})]) !== null);
ok("같은 이벤트를 보는 tx 미션과 같이 두면 거부", missionTermsProblem([termOf({event: "BetPlaced(uint256, address, uint256, uint256)"}), evTerm]) !== null);
ok("다른 이벤트를 보는 tx 미션은 통과", missionTermsProblem([termOf({event: "Claimed(uint256,address)"}), evTerm]) === null);
ok("다른 컨트랙트 · 다른 체인의 tx 미션은 통과", missionTermsProblem([termOf({to: OTHER_CONTRACT}), evTerm]) === null && missionTermsProblem([termOf({chain: 8453}), evTerm]) === null);
ok("GIWA 를 적은 tx 미션과 체인 칸 없는 값 단위 미션은 같은 체인으로 본다", missionTermsProblem([termOf({chain: 91342}), evTerm]) !== null);
ok("값 칸이 다른 값 단위 미션끼리는 막지 않는다 (인정된 한계)", missionTermsProblem([evTerm, termOf({event: BET, distinctTopic: 2, distinctActor: 1})]) === null);
ok("값 단위 미션이 없으면 tx 미션끼리는 예전처럼 통과", missionTermsProblem([termOf({}), termOf({event: BET})]) === null);

console.log("8) 옛 미션의 근거 열쇠는 그대로다");
/** 바꾸기 전 `pages/api/mission/tx.ts` 에 있던 계산을 그대로 옮긴 것 */
const oldKey = (ms: any, hash: string, recipient: string) => {
  const chainId = ms.params.chain;
  const txKey = chainId === undefined || chainId === 91342 ? `tx:${hash.toLowerCase()}` : `tx:${chainId}:${hash.toLowerCase()}`;
  return ms.params.actorTopic === undefined ? txKey : `${txKey}:${recipient.toLowerCase()}`;
};
const hashes = ["0x" + "ab".repeat(32), "0x" + "AB".repeat(32), "0x" + "0f".repeat(32)];
const wallets = [ALICE, ALICE.toUpperCase().replace("0X", "0x"), BOB];
let combos = 0;
let same = 0;
let legacyOk = 0;
for (const chain of [undefined, 91342, 8453, 1, 42161])
  for (const actorTopic of [undefined, 1, 2, 3])
    for (const extra of [{}, {event: BET}, {event: SETTLED, topicIs: [`3:${VERIFIER}`]}, {spendToken: "0x" + "ee".repeat(20), spendRaw: "5"}, {actorCall: "curve(address):1:0"}, {actorNotCall: "f(uint256):1:0"}])
      for (const h of hashes)
        for (const w of wallets) {
          const ms = {template: "onchain_tx", params: {to: GAME, since: 1_000, ...(chain === undefined ? {} : {chain}), ...(actorTopic === undefined ? {} : {actorTopic}), ...extra}, rules: []} as any;
          combos++;
          if (txEvidence(ms, h, w) === oldKey(ms, h, w)) same++;
        }
ok(`열쇠 계산이 바꾸기 전과 같다 (${combos}가지 조합)`, same === combos, `${same}/${combos}`);
/* distinctTopic 이 없는 미션의 판정은 `{ok: true}` 그대로 — evidence 칸이 생기지 않는다 */
for (const ms of [{to: GAME, since: 1_000}, {to: GAME, since: 1_000, event: BET}, {to: GAME, since: 1_000, chain: 8453, event: BET}])
  if (JSON.stringify(judgeTx(tx([bet(7, ALICE)]), {template: "onchain_tx", params: ms, rules: []} as any, ALICE, 3_000)) === '{"ok":true}') legacyOk++;
ok("distinctTopic 이 없는 미션의 통과 판정은 {ok:true} 뿐이다", legacyOk === 3);
ok("distinctTopic 이 없는 미션은 tx 해시 열쇠를 쓴다", txEvidence({...m, params: {to: GAME, since: 1_000}} as any, hashes[0], ALICE) === `tx:${hashes[0]}`);

if (fail) {
  console.error(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ distinctTopic 전부 통과");
