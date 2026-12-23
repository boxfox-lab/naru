import {createPublicClient, keccak256, toFunctionSelector, toHex, TransactionReceiptNotFoundError, type Address, type Hex} from "viem";
import {GIWA_SEPOLIA} from "@/lib/chain";
import {evmChain} from "@/lib/chain/evmChains";
import {giwaTransport, rpcTransport} from "@/lib/chain/rpc";
import type {Mission} from "@/lib/core/types";

/**
 * 온체인 tx 미션의 판정 (USECASES.md R-C7).
 *
 * 참여자가 tx 해시를 내면 GIWA 영수증으로 본다. 판정 근거가 체인이라 누구나 같은 해시로 다시 확인할 수 있다.
 *
 * - 성공한 tx 여야 한다
 * - **보낸 주소가 참여자 지갑**이어야 한다. 남의 tx 해시를 주워 오면 여기서 걸린다 (`actorTopic` 미션은 아래처럼 이벤트 인자로 본다)
 * - 대상 컨트랙트를 직접 불렀거나(`to`), 그 컨트랙트가 로그를 남겼어야 한다 — 라우터 · 애그리게이터를
 *   거친 스왑은 `to` 가 라우터라서 로그로 본다
 * - 미션을 만든 뒤(`since`) · 시즌 마감 전에 들어간 블록이어야 한다. 시즌 전에 쓴 tx 로 받지 못한다
 * - (선택) `event`: 대상 컨트랙트가 그 이벤트를 남겼어야 한다 — "스왑했다" 를 "아무 함수나 불렀다" 와 가른다
 * - (선택) `spendToken` · `spendRaw`: 참여자가 그 토큰을 이만큼 이상 보냈어야 한다 (`Transfer(from = 참여자)` 합)
 * - (선택) `actorTopic`: 참여자를 보낸 주소 대신 **그 이벤트의 indexed 인자**(topic 번호 1~3)로 찾는다. 남이 보내 주는
 *   tx 로 받는 미션용이다 — 예: Mergit 바운티 지급(`BountySettled`)은 검증자가 보내고, 받은 개발자는 topic 2 에 있다
 * - (선택) `topicIs`: 그 이벤트의 indexed 인자가 이 주소여야 한다 (`["3:<검증자>"]` — 번호:소문자 주소). 아무나 검증자를 정할 수 있는
 *   컨트랙트에서 "공식 검증자가 승인한 것만" 으로 좁힌다. 주소를 `|` 로 이으면 그중 하나면 된다 (`"3:<검증자 A>|<검증자 B>"`)
 * - (선택) `actorNotCall`: 받은 사람이 **돈을 건 사람과 같으면** 떨어뜨린다 (`"getBounty(uint256):1:0"` — 대상 컨트랙트의 그 view 함수를
 *   이벤트 topic 1 값으로 부르고, 돌아온 0번째 칸 주소가 참여자면 탈락). 자기 바운티를 자기가 받아 포인트를 모으는 것을 막는다
 *   (Mergit 제안 2026-12-02). 못 읽으면 통과시키지 않는다 — `tx_unreadable`
 * - (선택) `actorCall`: 참여자를 보낸 주소 · 이벤트 인자 대신 **대상 컨트랙트의 view 함수**로 찾는다 (`"curve(address):1:0"` — 그 이벤트의
 *   topic 1 값으로 부르고, 돌아온 0번째 칸 주소가 참여자여야 한다). 이벤트에 사람이 안 적히는 일에 쓴다 — Numen 졸업
 *   (`Graduated(token, pool, …)`)은 누가 보냈든 그 토큰을 만든 사람(`curve(token).creator`)이 받는다(2026-12-13). 못 읽으면 `tx_unreadable`
 * - (선택) `distinctTopic`: **일의 단위를 tx 가 아니라 그 이벤트의 indexed 인자 하나**(topic 번호 1~3)로 센다. 한 지갑이 같은 라운드에
 *   여러 번 거는 게임처럼, tx 가 여럿이어도 같은 값이면 한 번이다. 근거 열쇠가 tx 해시가 아니라 `ev:…:<topic 값>:<지갑>` 이 된다
 *   (`eventEvidence`). 이벤트 로그가 있어야 열쇠를 만들 수 있어서 **판정이 통과한 뒤에** 열쇠가 나온다 (`TxVerdict.evidence`)
 * - (`distinctTopic` 과 함께) `distinctActor`: 세는 로그에서 **참여자가 들어 있는 indexed 칸**(1~3). 그 칸이 참여자 지갑인 로그만 센다 —
 *   누구나 부를 수 있는 함수(대리 베팅 · 정산)가 같은 이벤트를 남기는 컨트랙트에서 남이 한 일을 내 지갑으로 받지 못하게 한다.
 *   `actorTopic` 미션이면 그 칸이 같은 일을 하므로 `distinctActor` 는 쓰지 않는다. 판정 규칙은 **둘 다 맞아야 인정**이다:
 *   tx 를 보낸 사람이 참여자(`tx_not_sender`) + 세는 로그의 참여자 칸이 참여자. 보낸 사람 규칙을 풀지 않는 이유는 남의 tx 해시를 주워 오는
 *   일을 한 겹 더 막기 위해서다 (이 규칙이 풀리는 건 `actorTopic` 미션뿐이고, 그건 `topicIs` 로 이벤트를 남긴 쪽을 고정할 때다)
 * - (선택) `actorEmitter` + `delegates`: 참여자를 **그 이벤트를 남긴 컨트랙트 주소**로 찾는다 — `to` · 보낸 주소는 안 본다. EIP-7702 계정(Leviosa)은
 *   위임 코드가 사용자 주소에서 돌아 이벤트가 사용자 주소에서 나오고, tx 는 릴레이어가 보낸다. 그냥 두면 아무 컨트랙트나 가짜 이벤트를 낼 수 있어서,
 *   참여자 계정 코드가 **정확히 `0xef0100` + `delegates` 중 하나**여야 통과한다(EIP-3541 이 `0xef` 로 시작하는 코드의 배포를 막아, 이 코드는 그 주소의 키로
 *   서명한 위임으로만 생긴다). 코드는 **tx 가 들어간 블록의 값만** 본다 — 가짜 이벤트를 낸 뒤 위임을 Leviosa 로 바꿔 청구하는 길을 막는다. 청구 시점(latest)
 *   코드는 안 본다: Leviosa 가 위임 컨트랙트를 바꾸거나 사용자가 거래 뒤 위임을 풀어도 정상 거래의 청구가 막히면 안 되고, 거래 전 가짜 위임은 블록 시점 검사가 이미 막는다.
 *   ⚠️ 남는 위험: 같은 블록 안에서 위임을 바꿨다 되돌리는 것은 블록 끝 상태만 보는 이 검사로 못 막는다(보상이 작아 받아들인다). 못 읽으면 `tx_unreadable`.
 *   과거 블록 상태를 주는 RPC 가 필요하다 — GIWA 에서만 확인해서 검사(`missionProblem`)가 GIWA 가 아닌 체인을 막는다. 값 단위(`distinctTopic`)와도 같이 못 쓴다 (열쇠가 `tx:<해시>:<지갑>` 이어야 한다)
 *
 * 체인은 미션의 `chain` 이다 (없으면 GIWA). 돈은 GIWA 에스크로에서 나가고, 다른 체인은 읽기만 한다.
 *
 * 같은 일로 두 번 못 받는 건 체인이 막는다 (v2 `workKey` — 근거 열쇠). 열쇠는 기본 `tx:<해시>`(`txEvidence`),
 * `distinctTopic` 미션은 이벤트 값으로 `ev:…`(`eventEvidence` — tx 해시가 안 들어간다).
 * 요청은 영수증 · 블록 둘이다 — GIWA 쿼터가 요청 수에 걸린다 (`CLAUDE.md` §알려진 함정).
 */

export type TxVerdict =
  /* `evidence` 는 `distinctTopic` 미션만 채운다 — 이 값이 있으면 이 열쇠로 지급하고, 없으면 tx 해시 열쇠(`txEvidence`)다 */
  | {ok: true; evidence?: string}
  /* 보낸 주소가 세션 지갑과 다를 땐 실제 보낸 주소도 같이 돌려준다 — 화면이 "이 tx 를 보낸 지갑 vs 로그인한 지갑" 을 나란히 보여 준다 */
  | {ok: false; code: "tx_not_sender"; sender: string}
  /* 받는 쪽 미션(`actorTopic`)에서 이 tx 가 다른 지갑에 준 것일 때 · `actorCall` 이 다른 지갑을 돌려줬을 때 — 그 지갑을 같이 돌려준다 */
  | {ok: false; code: "tx_not_actor"; sender: string}
  /* 받은 사람이 돈을 건 사람과 같다 (`actorNotCall`) */
  | {ok: false; code: "tx_self_paid"}
  /* `distinctTopic` 미션인데 한 tx 에 서로 다른 값의 이벤트가 둘 이상이다 — 어느 것으로 셀지 정하지 않고 떨어뜨린다 */
  | {ok: false; code: "tx_multi_topic"}
  /* 참여자 계정 코드가 허용한 위임(`delegates`)이 아니다 (`actorEmitter`) */
  | {ok: false; code: "tx_not_delegated"}
  | {
      ok: false;
      code: "tx_not_found" | "tx_failed" | "tx_wrong_target" | "tx_no_event" | "tx_too_small" | "tx_too_early" | "tx_too_late" | "tx_unreadable";
    };

export interface TxLog {
  address: string;
  topics: readonly string[];
  data: string;
}

export interface TxFacts {
  status: "success" | "reverted";
  from: string;
  to: string | null;
  logs: TxLog[];
  /** 블록 시각 (초) */
  time: number;
  /** 들어간 블록 — `actorEmitter` 가 그 블록의 계정 코드를 읽는다. 체인을 안 읽는 판정(`judgeTx`)은 안 쓴다 */
  blockNumber?: bigint;
}

const HASH = /^0x[0-9a-fA-F]{64}$/;
export const isTxHash = (v: unknown): v is Hex => typeof v === "string" && HASH.test(v);

/** 체인을 읽지 않는 판정 — 테스트가 이걸 직접 부른다 */
export function judgeTx(facts: TxFacts, mission: Mission, recipient: string, deadline: number): TxVerdict {
  if (facts.status !== "success") return {ok: false, code: "tx_failed"};
  const actorTopic = mission.params.actorTopic as number | undefined;
  const byEmitter = mission.params.actorEmitter === true;
  /* 참여자를 이벤트 인자(`actorTopic`) · view 함수(`actorCall` — `checkTxMission` 이 체인을 물어 가린다) · 이벤트를 남긴 주소(`actorEmitter`)로 찾는 미션은 보낸 주소를 안 본다 */
  if (actorTopic === undefined && mission.params.actorCall === undefined && !byEmitter && facts.from.toLowerCase() !== recipient.toLowerCase())
    return {ok: false, code: "tx_not_sender", sender: facts.from};
  if (byEmitter) {
    /* 대상 컨트랙트는 없다 — 그 이벤트가 있고, 남긴 주소가 참여자여야 한다. 계정 코드는 `checkTxMission` 이 체인에서 읽어 가린다 */
    const sig = eventLogs(facts, mission);
    if (sig.length === 0) return {ok: false, code: "tx_no_event"};
    if (!sig.some((l) => l.address.toLowerCase() === recipient.toLowerCase())) return {ok: false, code: "tx_not_actor", sender: sig[0].address};
  } else {
    const target = String(mission.params.to).toLowerCase();
    const fromTarget = facts.logs.filter((l) => l.address.toLowerCase() === target);
    if (facts.to?.toLowerCase() !== target && fromTarget.length === 0) return {ok: false, code: "tx_wrong_target"};
  }
  if (!byEmitter && typeof mission.params.event === "string") {
    const events = matchedEvents(facts, mission);
    if (events.length === 0) return {ok: false, code: "tx_no_event"};
    if (actorTopic !== undefined && !events.some((l) => l.topics[actorTopic]?.toLowerCase() === padTopic(recipient))) {
      /* 받은 주소가 다르면 그 주소를 보여 준다 — 화면의 "이 tx 의 지갑 vs 로그인한 지갑" 패널이 쓴다 */
      const actor = events[0].topics[actorTopic];
      return {ok: false, code: "tx_not_actor", sender: actor ? `0x${actor.slice(-40)}` : ""};
    }
  }
  if (typeof mission.params.spendToken === "string") {
    if (spentBy(facts.logs, mission.params.spendToken, recipient) < BigInt(String(mission.params.spendRaw))) return {ok: false, code: "tx_too_small"};
  }
  if (facts.time < (mission.params.since as number)) return {ok: false, code: "tx_too_early"};
  if (facts.time > deadline) return {ok: false, code: "tx_too_late"};
  if (mission.params.distinctTopic !== undefined) {
    const unit = distinctUnit(facts, mission, recipient);
    if (!unit.ok) return unit;
    return {ok: true, evidence: eventEvidence(mission, unit.value, recipient)};
  }
  return {ok: true};
}

/**
 * 근거 열쇠 — 같은 일로 두 번 받는 것을 체인이 막는 열쇠 (`workKey`). **이 모양을 바꾸면 이미 받은 사람이 다시 받는다.**
 * `distinctTopic` 이 없는 미션은 tx 해시로 정한다:
 * - GIWA(체인 칸이 없는 옛 미션 포함): `tx:<해시>`, 다른 체인: `tx:<체인>:<해시>` — 체인마다 해시 공간이 따로다
 * - `actorTopic` · `actorEmitter` 미션은 한 tx 에 여러 명이 받을 수 있어 뒤에 `:<받은 지갑>`
 * `distinctTopic` 미션은 이 함수의 열쇠를 쓰지 않는다 — 판정이 돌려주는 `evidence`(`eventEvidence`)를 쓴다.
 */
export function txEvidence(mission: Mission, hash: string, recipient: string): string {
  const chainId = mission.params.chain;
  const txKey = chainId === undefined || chainId === 91342 ? `tx:${hash.toLowerCase()}` : `tx:${chainId}:${hash.toLowerCase()}`;
  const perWallet = mission.params.actorTopic !== undefined || mission.params.actorEmitter === true;
  return perWallet ? `${txKey}:${recipient.toLowerCase()}` : txKey;
}

/** 대상 컨트랙트 이벤트의 topic0 — `matchedEvents` 와 같은 계산 (공백은 뺀다) */
const eventTopic0 = (event: string) => keccak256(toHex(event.replace(/\s+/g, "")));

/**
 * `distinctTopic` 미션이 일 하나로 세는 이벤트 값. 센 로그는 판정이 통과시킨 이벤트(`matchedEvents` — 대상 컨트랙트 · 이벤트 서명 ·
 * `topicIs`) 중 **참여자 칸(`actorTopic`, 없으면 `distinctActor`)이 참여자 지갑인 것**뿐이다. 칸이 없으면(검사를 못 지난 미션) 아무것도 세지 않는다.
 * 그런 로그가 가리키는 값이 **정확히 하나**여야 한다 — 같은 값이 여러 로그(한 tx 에 같은 라운드로 두 번 건 것)면 하나로 치고,
 * 값이 둘 이상이면 `tx_multi_topic` 이다(첫 로그를 고르면 값을 골라 내는 tx 를 만들 수 있다). 그 칸이 없거나 32바이트가 아닌 로그는 이벤트가 아닌 것으로 본다.
 */
export function distinctUnit(facts: TxFacts, mission: Mission, recipient: string): {ok: true; value: string} | {ok: false; code: "tx_no_event" | "tx_multi_topic"} {
  const index = mission.params.distinctTopic as number;
  const who = (mission.params.actorTopic ?? mission.params.distinctActor) as number | undefined;
  const values = new Set<string>();
  if (who === undefined) return {ok: false, code: "tx_no_event"};
  for (const l of matchedEvents(facts, mission)) {
    if (l.topics[who]?.toLowerCase() !== padTopic(recipient)) continue;
    const v = String(l.topics[index] ?? "").toLowerCase();
    if (/^0x[0-9a-f]{64}$/.test(v)) values.add(v);
  }
  if (values.size === 0) return {ok: false, code: "tx_no_event"};
  if (values.size > 1) return {ok: false, code: "tx_multi_topic"};
  return {ok: true, value: [...values][0]};
}

/**
 * `distinctTopic` 미션의 근거 열쇠 — `ev:[<체인>:]<컨트랙트>:<topic0>:<topic 번호>:<값>:<지갑>` (모두 소문자, 값은 32바이트 `0x…`).
 * - **tx 해시가 안 들어간다**: 같은 지갑이 같은 값을 다른 tx 로 다시 내도 같은 열쇠라 체인이 막는다. 값이 다르면 열쇠가 달라 1인 상한(`perPerson`)까지 받는다
 * - **미션이 안 들어간다**: 같은 컨트랙트 · 이벤트 · 번호를 보는 미션끼리는 한 캠페인 안에서 열쇠를 나눠 쓴다 — 한 값을 두 미션에서 못 받는다.
 *   (에스크로가 열쇠를 캠페인마다 따로 기억하므로 다른 캠페인은 서로 막지 않는다. 시즌이 이어지면 `since` 로 지난 값을 자른다)
 * - **`tx:` 와 안 겹친다**: 접두사가 `ev:` 다. `tx:` 미션과는 열쇠가 달라 같은 tx 로 둘 다 받을 수 있다
 * - **지갑이 들어간다**: 다른 지갑이 같은 값으로 받는 것은 막지 않는다 (각자 그 값에 참여한 것이다)
 * - 체인은 GIWA(체인 칸 없는 미션 포함)면 빼고, 다른 체인이면 `<체인>:` 을 붙인다 (`txEvidence` 와 같은 규칙) — 같은 주소가 다른 체인에 있어도 안 겹친다
 * 열쇠는 `keccak256(toHex(열쇠))` 한 값으로 체인에 오르므로 길이는 문제가 아니다.
 */
export function eventEvidence(mission: Mission, value: string, recipient: string): string {
  const chainId = mission.params.chain;
  const chain = chainId === undefined || chainId === 91342 ? "" : `${chainId}:`;
  const topic0 = eventTopic0(String(mission.params.event));
  return `ev:${chain}${String(mission.params.to).toLowerCase()}:${topic0}:${mission.params.distinctTopic}:${value.toLowerCase()}:${recipient.toLowerCase()}`;
}

/** 이벤트 서명이 맞는 로그 — 누가 남겼는지는 안 본다 (`actorEmitter`) */
function eventLogs(facts: TxFacts, mission: Mission): TxLog[] {
  if (typeof mission.params.event !== "string") return [];
  const topic = keccak256(toHex(mission.params.event.replace(/\s+/g, "")));
  return facts.logs.filter((l) => l.topics[0]?.toLowerCase() === topic);
}

/**
 * 계정 코드가 EIP-7702 위임 표시(`0xef0100` + 20바이트 주소) 그대로이고 그 주소가 `delegates` 에 있는가.
 * 길이가 다르거나 뒤에 더 붙은 코드 · 일반 컨트랙트 코드 · 빈 코드는 모두 아니다. 대소문자는 가리지 않는다
 */
export function isDelegatedTo(code: string | undefined, delegates: readonly string[]): boolean {
  const c = (code ?? "").toLowerCase();
  return /^0xef0100[0-9a-f]{40}$/.test(c) && delegates.some((d) => c === `0xef0100${d.toLowerCase().replace(/^0x/, "")}`);
}

/** 대상 컨트랙트가 남긴 그 이벤트 중 `topicIs` 를 채우는 것. 주소를 `|` 로 이은 칸은 그중 하나면 된다 */
export function matchedEvents(facts: TxFacts, mission: Mission): TxLog[] {
  if (typeof mission.params.event !== "string") return [];
  const target = String(mission.params.to).toLowerCase();
  const topic = eventTopic0(mission.params.event);
  const required = ((mission.params.topicIs ?? []) as string[]).map((s) => {
    const [i, addrs] = s.split(":");
    return [Number(i), addrs.split("|").map(padTopic)] as const;
  });
  return facts.logs.filter(
    (l) => l.address.toLowerCase() === target && l.topics[0]?.toLowerCase() === topic && required.every(([i, any]) => any.includes(l.topics[i]?.toLowerCase() ?? "")),
  );
}

/** `actorNotCall` 을 풀어 준다 — `"getBounty(uint256):1:0"` → 함수 · 인자로 쓸 topic 번호 · 돌아온 값의 몇 번째 칸 */
export function parseActorNotCall(v: unknown): {fn: string; arg: number; word: number} | null {
  const m = typeof v === "string" ? /^([A-Za-z_][A-Za-z0-9_]*\(uint256\)):([123]):(\d{1,2})$/.exec(v) : null;
  return m ? {fn: m[1], arg: Number(m[2]), word: Number(m[3])} : null;
}

/** `actorCall` 을 풀어 준다 — `"curve(address):1:0"` → 함수 · 인자로 쓸 topic 번호 · 돌아온 값의 몇 번째 칸. 인자는 32바이트 한 칸(주소 · 번호) */
export function parseActorCall(v: unknown): {fn: string; arg: number; word: number} | null {
  const m = typeof v === "string" ? /^([A-Za-z_][A-Za-z0-9_]*\((?:uint256|address)\)):([123]):(\d{1,2})$/.exec(v) : null;
  return m ? {fn: m[1], arg: Number(m[2]), word: Number(m[3])} : null;
}

/**
 * `actorCall` 로 물어볼 call data — 그 이벤트마다 하나 (체인을 읽지 않는다). 인자 topic 이 없는 이벤트가 있거나 상한을 넘으면 null
 */
export function actorCalls(facts: TxFacts, mission: Mission): Hex[] | null {
  const spec = parseActorCall(mission.params.actorCall);
  if (!spec) return [];
  const events = matchedEvents(facts, mission);
  if (events.some((l) => !/^0x[0-9a-fA-F]{64}$/.test(String(l.topics[spec.arg] ?? "")))) return null;
  const selector = toFunctionSelector(spec.fn);
  const calls = [...new Set(events.map((l) => `${selector}${l.topics[spec.arg].slice(2).toLowerCase()}` as Hex))];
  return calls.length > ACTOR_NOT_CALL_MAX ? null : calls;
}

/** 한 tx 에서 물어보는 call 수 상한 — 넘으면 못 읽은 것으로 친다 (RPC 쿼터를 지킨다) */
export const ACTOR_NOT_CALL_MAX = 5;

/**
 * 참여자가 받은 이벤트마다 물어볼 call data (체인을 읽지 않는다 — 테스트가 직접 부른다).
 * 인자로 쓸 topic 이 없는 이벤트가 있거나 상한을 넘으면 null — 0 번을 대신 묻지 않는다(없는 번호에 빈 값을 주는 컨트랙트면 통과로 샌다).
 */
export function actorNotCalls(facts: TxFacts, mission: Mission, recipient: string): Hex[] | null {
  const spec = parseActorNotCall(mission.params.actorNotCall);
  const actorTopic = mission.params.actorTopic as number | undefined;
  if (!spec || actorTopic === undefined) return [];
  const mine = matchedEvents(facts, mission).filter((l) => l.topics[actorTopic]?.toLowerCase() === padTopic(recipient));
  if (mine.some((l) => !/^0x[0-9a-fA-F]{64}$/.test(String(l.topics[spec.arg] ?? "")))) return null;
  const selector = toFunctionSelector(spec.fn);
  const calls = [...new Set(mine.map((l) => `${selector}${l.topics[spec.arg].slice(2).toLowerCase()}` as Hex))];
  return calls.length > ACTOR_NOT_CALL_MAX ? null : calls;
}

/**
 * 돌아온 값의 그 칸이 참여자 주소인가. 값이 모자라거나 0 주소면 null — 못 읽은 것으로 친다(지워진 기록을 "남" 으로 보지 않는다).
 * 주소는 뒤 20바이트만 본다 — 앞 12바이트에 다른 값이 섞여 와도 같은 주소다.
 */
export function returnsActor(data: string | undefined, word: number, recipient: string): boolean | null {
  const hex = (data ?? "").replace(/^0x/, "");
  if (hex.length < (word + 1) * 64) return null;
  const addr = hex.slice(word * 64 + 24, (word + 1) * 64).toLowerCase();
  if (/^0+$/.test(addr)) return null;
  return addr === recipient.toLowerCase().replace(/^0x/, "");
}

const TRANSFER = keccak256(toHex("Transfer(address,address,uint256)"));

/** 주소를 indexed 인자 모양(32바이트)으로 */
const padTopic = (addr: string) => `0x${addr.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;

/** 참여자가 이 tx 에서 그 토큰을 보낸 합. ERC-721 `Transfer` 는 값이 topic 에 있어 data 가 비므로 0 으로 센다 */
export function spentBy(logs: TxLog[], token: string, who: string): bigint {
  const from = padTopic(who);
  let sum = 0n;
  for (const l of logs) {
    if (l.address.toLowerCase() !== token.toLowerCase() || l.topics[0]?.toLowerCase() !== TRANSFER) continue;
    if (l.topics[1]?.toLowerCase() !== from || l.data.length < 66) continue;
    sum += BigInt(l.data.slice(0, 66));
  }
  return sum;
}

/** GIWA 는 유료 RPC → 공개 노드 순서로 묻는다 (`giwaTransport`). 나머지 체인은 공개 노드 */
const clients = new Map<number, ReturnType<typeof createPublicClient>>();
export function chainClient(chainId: unknown) {
  const c = evmChain(chainId);
  if (!c) return null;
  let client = clients.get(c.id);
  if (!client) {
    client = createPublicClient({transport: c.id === GIWA_SEPOLIA.id ? giwaTransport() : rpcTransport(c.rpc)});
    clients.set(c.id, client);
  }
  return client;
}

/** 영수증 · 블록을 읽는다. 없는 tx 와 못 읽은 것을 가른다 — 못 읽은 것을 "없다" 로 바꾸지 않는다 */
export async function readTxFacts(hash: Hex, chainId?: unknown): Promise<TxFacts | "not_found" | "unreadable"> {
  const pub = chainClient(chainId);
  if (!pub) return "unreadable";
  try {
    const receipt = await pub.getTransactionReceipt({hash});
    const block = await pub.getBlock({blockNumber: receipt.blockNumber});
    return {
      status: receipt.status,
      blockNumber: receipt.blockNumber,
      from: receipt.from,
      to: receipt.to,
      logs: receipt.logs.map((l) => ({address: l.address, topics: l.topics, data: l.data})),
      time: Number(block.timestamp),
    };
  } catch (err) {
    if (err instanceof TransactionReceiptNotFoundError) return "not_found";
    return "unreadable";
  }
}

/** 막 보낸 tx 는 영수증 · 블록이 아직 없는 노드에 걸린다 — 없거나 못 읽으면 몇 초 간격으로 다시 본다 */
const TX_READ_TRIES = 4;

export async function checkTxMission(input: {hash: Hex; mission: Mission; recipient: Address; deadline: number}): Promise<TxVerdict> {
  let facts = await readTxFacts(input.hash, input.mission.params.chain);
  for (let i = 1; i < TX_READ_TRIES && typeof facts === "string"; i++) {
    await new Promise((f) => setTimeout(f, 1_500));
    facts = await readTxFacts(input.hash, input.mission.params.chain);
  }
  if (facts === "not_found") return {ok: false, code: "tx_not_found"};
  if (facts === "unreadable") return {ok: false, code: "tx_unreadable"};
  const verdict = judgeTx(facts, input.mission, input.recipient, input.deadline);
  if (!verdict.ok) return verdict;
  /* 이벤트를 남긴 주소가 참여자인 미션 — 그 주소의 계정 코드가 tx 가 들어간 블록에서 허용한 위임이어야 한다. 지금(latest) 코드는 안 본다 (위 설명) */
  if (input.mission.params.actorEmitter === true) {
    const pub = chainClient(input.mission.params.chain);
    if (!pub || facts.blockNumber === undefined) return {ok: false, code: "tx_unreadable"};
    const delegates = input.mission.params.delegates as string[];
    let atTx: string | undefined;
    try {
      atTx = await pub.getCode({address: input.recipient, blockNumber: facts.blockNumber});
    } catch {
      return {ok: false, code: "tx_unreadable"};
    }
    return isDelegatedTo(atTx, delegates) ? verdict : {ok: false, code: "tx_not_delegated"};
  }
  /* 이벤트에 사람이 없는 미션 — view 함수가 돌려준 주소가 참여자여야 한다. 하나라도 맞으면 통과 */
  const who = parseActorCall(input.mission.params.actorCall);
  if (who) {
    const pub = chainClient(input.mission.params.chain);
    const calls = actorCalls(facts, input.mission);
    if (!pub || calls === null || calls.length === 0) return {ok: false, code: "tx_unreadable"};
    let other = "";
    for (const data of calls) {
      let ret: string | undefined;
      try {
        ret = (await pub.call({to: String(input.mission.params.to) as Address, data})).data;
      } catch {
        return {ok: false, code: "tx_unreadable"};
      }
      const same = returnsActor(ret, who.word, input.recipient);
      if (same === null) return {ok: false, code: "tx_unreadable"};
      if (same) return verdict;
      other = `0x${(ret ?? "").replace(/^0x/, "").slice(who.word * 64 + 24, (who.word + 1) * 64)}`;
    }
    return {ok: false, code: "tx_not_actor", sender: other};
  }
  /* 받은 사람이 돈을 건 사람인지 — 판정이 통과한 뒤에만 묻는다(요청 수를 아낀다) */
  const spec = parseActorNotCall(input.mission.params.actorNotCall);
  if (spec) {
    const pub = chainClient(input.mission.params.chain);
    if (!pub) return {ok: false, code: "tx_unreadable"};
    /* 지금(latest) 상태로 묻는다 — Mergit 에스크로는 프록시가 아니고 funder 를 바꾸는 함수가 없다(2026-12-02 ABI 확인).
       funder 가 바뀔 수 있는 컨트랙트에 이 칸을 쓰려면 tx 가 들어간 블록 기준으로 물어야 한다 */
    const calls = actorNotCalls(facts, input.mission, input.recipient);
    if (calls === null) return {ok: false, code: "tx_unreadable"};
    for (const data of calls) {
      let same: boolean | null = null;
      try {
        same = returnsActor((await pub.call({to: String(input.mission.params.to) as Address, data})).data, spec.word, input.recipient);
      } catch {
        same = null;
      }
      if (same === null) return {ok: false, code: "tx_unreadable"};
      if (same) return {ok: false, code: "tx_self_paid"};
    }
  }
  return verdict;
}
