import {createPublicClient, TransactionReceiptNotFoundError, type Address, type Hex} from "viem";
import {GIWA_SEPOLIA} from "@/lib/chain";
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
 *
 * 같은 tx 로 두 번 못 받는 건 체인이 막는다 (근거 열쇠 `tx:<해시>` · v2 `workKey`).
 * 요청은 영수증 · 블록 둘이다 — GIWA 쿼터가 요청 수에 걸린다 (`CLAUDE.md` §알려진 함정).
 */

export type TxVerdict =
  | {ok: true}
  | {ok: false; code: "tx_not_found" | "tx_failed" | "tx_not_sender" | "tx_wrong_target" | "tx_too_early" | "tx_too_late" | "tx_unreadable"};

export interface TxFacts {
  status: "success" | "reverted";
  from: string;
  to: string | null;
  /** 로그를 남긴 컨트랙트들 */
  logAddresses: string[];
  /** 블록 시각 (초) */
  time: number;
}

const HASH = /^0x[0-9a-fA-F]{64}$/;
export const isTxHash = (v: unknown): v is Hex => typeof v === "string" && HASH.test(v);

/** 체인을 읽지 않는 판정 — 테스트가 이걸 직접 부른다 */
export function judgeTx(facts: TxFacts, mission: Mission, recipient: string, deadline: number): TxVerdict {
  if (facts.status !== "success") return {ok: false, code: "tx_failed"};
  if (facts.from.toLowerCase() !== recipient.toLowerCase()) return {ok: false, code: "tx_not_sender"};
  const target = String(mission.params.to).toLowerCase();
  const touched = facts.to?.toLowerCase() === target || facts.logAddresses.some((a) => a.toLowerCase() === target);
  if (!touched) return {ok: false, code: "tx_wrong_target"};
  if (facts.time < (mission.params.since as number)) return {ok: false, code: "tx_too_early"};
  if (facts.time > deadline) return {ok: false, code: "tx_too_late"};
  return {ok: true};
}

const RPC = (process.env.NEXT_PUBLIC_GIWA_RPC ?? "").trim() || GIWA_SEPOLIA.rpc;
let client: ReturnType<typeof createPublicClient> | null = null;
const pub = () => (client ??= createPublicClient({transport: rpcTransport(RPC)}));

/** 영수증 · 블록을 읽는다. 없는 tx 와 못 읽은 것을 가른다 — 못 읽은 것을 "없다" 로 바꾸지 않는다 */
export async function readTxFacts(hash: Hex): Promise<TxFacts | "not_found" | "unreadable"> {
  try {
    const receipt = await pub().getTransactionReceipt({hash});
    const block = await pub().getBlock({blockNumber: receipt.blockNumber});
    return {
      status: receipt.status,
      from: receipt.from,
      to: receipt.to,
      logAddresses: receipt.logs.map((l) => l.address),
      time: Number(block.timestamp),
    };
  } catch (err) {
    if (err instanceof TransactionReceiptNotFoundError) return "not_found";
    return "unreadable";
  }
}

export async function checkTxMission(input: {hash: Hex; mission: Mission; recipient: Address; deadline: number}): Promise<TxVerdict> {
  const facts = await readTxFacts(input.hash);
  if (facts === "not_found") return {ok: false, code: "tx_not_found"};
  if (facts === "unreadable") return {ok: false, code: "tx_unreadable"};
  return judgeTx(facts, input.mission, input.recipient, input.deadline);
}
