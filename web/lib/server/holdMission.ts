import {parseAbi, type Address} from "viem";
import type {Mission} from "@/lib/core/types";
import {chainClient} from "./txMission";

/**
 * 보유 미션의 판정 — 청구하는 순간 참여자 지갑의 `balanceOf(token)` 가 기준 이상인가.
 *
 * ERC-20 과 ERC-721 이 같은 함수 이름을 쓴다 (NFT 는 개수). 판정 근거가 체인이라 누구나 다시 읽을 수 있다.
 * ⚠️ 한 순간만 본다 — 빌려 와서 받고 돌려주는 걸 막지 못한다. 기준은 그걸 감안해 정한다 (화면이 밝힌다).
 */
const ABI = parseAbi(["function balanceOf(address) view returns (uint256)"]);

export type HoldVerdict = {ok: true; balance: bigint} | {ok: false; code: "hold_too_small" | "hold_unreadable"; balance?: bigint};

export async function checkHold(mission: Mission, who: Address): Promise<HoldVerdict> {
  const pub = chainClient(mission.params.chain);
  if (!pub) return {ok: false, code: "hold_unreadable"};
  let balance: bigint;
  try {
    balance = await pub.readContract({address: mission.params.token as Address, abi: ABI, functionName: "balanceOf", args: [who]});
  } catch {
    return {ok: false, code: "hold_unreadable"};
  }
  return balance >= BigInt(String(mission.params.minRaw)) ? {ok: true, balance} : {ok: false, code: "hold_too_small", balance};
}
