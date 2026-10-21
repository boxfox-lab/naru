import {createPublicClient, keccak256, toHex, TransactionReceiptNotFoundError, type Address, type Hex} from "viem";
import {GIWA_SEPOLIA} from "@/lib/chain";
import {evmChain} from "@/lib/chain/evmChains";
import {rpcTransport} from "@/lib/chain/rpc";
import type {Mission} from "@/lib/core/types";

/**
 * 온체인 tx 미션의 판정 (USECASES.md R-C7).
 *
 * 참여자가 tx 해시를 내면 GIWA 영수증으로 본다. 판정 근거가 체인이라 누구나 같은 해시로 다시 확인할 수 있다.
 *
 * - 성공한 tx 여야 한다
 * - **보낸 주소가 참여자 지갑**이어야 한다. 남의 tx 해시를 주워 오면 여기서 걸린다
 * - 대상 컨트랙트를 직접 불렀거나(`to`), 그 컨트랙트가 로그를 남겼어야 한다 — 라우터 · 애그리게이터를
 *   거친 스왑은 `to` 가 라우터라서 로그로 본다
 * - 미션을 만든 뒤(`since`) · 시즌 마감 전에 들어간 블록이어야 한다. 시즌 전에 쓴 tx 로 받지 못한다
 * - (선택) `event`: 대상 컨트랙트가 그 이벤트를 남겼어야 한다 — "스왑했다" 를 "아무 함수나 불렀다" 와 가른다
 * - (선택) `spendToken` · `spendRaw`: 참여자가 그 토큰을 이만큼 이상 보냈어야 한다 (`Transfer(from = 참여자)` 합)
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
  if (facts.from.toLowerCase() !== recipient.toLowerCase()) return {ok: false, code: "tx_not_sender", sender: facts.from};
  const target = String(mission.params.to).toLowerCase();
  const fromTarget = facts.logs.filter((l) => l.address.toLowerCase() === target);
  if (facts.to?.toLowerCase() !== target && fromTarget.length === 0) return {ok: false, code: "tx_wrong_target"};
  if (typeof mission.params.event === "string") {
    const topic = keccak256(toHex(mission.params.event.replace(/\s+/g, "")));
    if (!fromTarget.some((l) => l.topics[0]?.toLowerCase() === topic)) return {ok: false, code: "tx_no_event"};
  }
  if (typeof mission.params.spendToken === "string") {
    if (spentBy(facts.logs, mission.params.spendToken, recipient) < BigInt(String(mission.params.spendRaw))) return {ok: false, code: "tx_too_small"};
  }
  if (facts.time < (mission.params.since as number)) return {ok: false, code: "tx_too_early"};
  if (facts.time > deadline) return {ok: false, code: "tx_too_late"};
  return {ok: true};
}

const TRANSFER = keccak256(toHex("Transfer(address,address,uint256)"));

/** 참여자가 이 tx 에서 그 토큰을 보낸 합. ERC-721 `Transfer` 는 값이 topic 에 있어 data 가 비므로 0 으로 센다 */
export function spentBy(logs: TxLog[], token: string, who: string): bigint {
  const from = `0x${who.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
  let sum = 0n;
  for (const l of logs) {
    if (l.address.toLowerCase() !== token.toLowerCase() || l.topics[0]?.toLowerCase() !== TRANSFER) continue;
    if (l.topics[1]?.toLowerCase() !== from || l.data.length < 66) continue;
    sum += BigInt(l.data.slice(0, 66));
  }
  return sum;
}

/** GIWA 는 배포 설정(`NEXT_PUBLIC_GIWA_RPC` · 포크)을 따른다. 나머지는 공개 노드 */
const GIWA_RPC = (process.env.NEXT_PUBLIC_GIWA_RPC ?? "").trim() || GIWA_SEPOLIA.rpc;
const clients = new Map<number, ReturnType<typeof createPublicClient>>();
export function chainClient(chainId: unknown) {
  const c = evmChain(chainId);
  if (!c) return null;
  let client = clients.get(c.id);
  if (!client) {
    client = createPublicClient({transport: rpcTransport(c.id === GIWA_SEPOLIA.id ? GIWA_RPC : c.rpc)});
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
  return judgeTx(facts, input.mission, input.recipient, input.deadline);
}
