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
 *
 * 체인은 미션의 `chain` 이다 (없으면 GIWA). 돈은 GIWA 에스크로에서 나가고, 다른 체인은 읽기만 한다.
 *
 * 같은 tx 로 두 번 못 받는 건 체인이 막는다 (근거 열쇠 `tx:<해시>` · v2 `workKey`).
 * 요청은 영수증 · 블록 둘이다 — GIWA 쿼터가 요청 수에 걸린다 (`CLAUDE.md` §알려진 함정).
 */

export type TxVerdict =
  | {ok: true}
  /* 보낸 주소가 세션 지갑과 다를 땐 실제 보낸 주소도 같이 돌려준다 — 화면이 "이 tx 를 보낸 지갑 vs 로그인한 지갑" 을 나란히 보여 준다 */
  | {ok: false; code: "tx_not_sender"; sender: string}
  /* 받는 쪽 미션(`actorTopic`)에서 이 tx 가 다른 지갑에 준 것일 때 · `actorCall` 이 다른 지갑을 돌려줬을 때 — 그 지갑을 같이 돌려준다 */
  | {ok: false; code: "tx_not_actor"; sender: string}
  /* 받은 사람이 돈을 건 사람과 같다 (`actorNotCall`) */
  | {ok: false; code: "tx_self_paid"}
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
}

const HASH = /^0x[0-9a-fA-F]{64}$/;
export const isTxHash = (v: unknown): v is Hex => typeof v === "string" && HASH.test(v);

/** 체인을 읽지 않는 판정 — 테스트가 이걸 직접 부른다 */
export function judgeTx(facts: TxFacts, mission: Mission, recipient: string, deadline: number): TxVerdict {
  if (facts.status !== "success") return {ok: false, code: "tx_failed"};
  const actorTopic = mission.params.actorTopic as number | undefined;
  /* 참여자를 이벤트 인자(`actorTopic`)나 view 함수(`actorCall` — `checkTxMission` 이 체인을 물어 가린다)로 찾는 미션은 보낸 주소를 안 본다 */
  if (actorTopic === undefined && mission.params.actorCall === undefined && facts.from.toLowerCase() !== recipient.toLowerCase())
    return {ok: false, code: "tx_not_sender", sender: facts.from};
  const target = String(mission.params.to).toLowerCase();
  const fromTarget = facts.logs.filter((l) => l.address.toLowerCase() === target);
  if (facts.to?.toLowerCase() !== target && fromTarget.length === 0) return {ok: false, code: "tx_wrong_target"};
  if (typeof mission.params.event === "string") {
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
  return {ok: true};
}

/** 대상 컨트랙트가 남긴 그 이벤트 중 `topicIs` 를 채우는 것. 주소를 `|` 로 이은 칸은 그중 하나면 된다 */
export function matchedEvents(facts: TxFacts, mission: Mission): TxLog[] {
  if (typeof mission.params.event !== "string") return [];
  const target = String(mission.params.to).toLowerCase();
  const topic = keccak256(toHex(mission.params.event.replace(/\s+/g, "")));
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
