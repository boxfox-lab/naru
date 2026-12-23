import type {Address} from "viem";
import type {Mission} from "@/lib/core/types";
import {chainClient, isDelegatedTo} from "./txMission";

/** 위임 계정 미션의 근거 열쇠 — 한 지갑이 한 번만 받는다. ⚠️ 모양을 바꾸지 말 것 (tx 미션의 열쇠는 `txMission.ts` 의 `txEvidence`) */
export const delegatedEvidence = (wallet: string) => `delegated:${wallet.toLowerCase()}`;

/**
 * 위임 계정 미션의 판정 — 청구하는 순간 참여자 지갑의 계정 코드가 `0xef0100` + 허용한 위임 컨트랙트(EIP-7702)인가.
 *
 * 예: Leviosa 지갑을 만들었다 = 내 주소가 Leviosa 위임 컨트랙트로 위임돼 있다. 판정 근거가 체인이라 누구나 다시 읽을 수 있다.
 * ⚠️ 한 순간만 본다 — 위임을 걸었다가 풀어도 받은 것은 그대로다. 위임은 그 주소의 키로 서명해야 걸리므로 남의 지갑으로는 못 받는다.
 */
export type DelegatedVerdict = {ok: true} | {ok: false; code: "not_delegated" | "account_unreadable"};

export async function checkDelegated(mission: Mission, who: Address): Promise<DelegatedVerdict> {
  const pub = chainClient(mission.params.chain);
  if (!pub) return {ok: false, code: "account_unreadable"};
  let code: string | undefined;
  try {
    code = await pub.getCode({address: who});
  } catch {
    return {ok: false, code: "account_unreadable"};
  }
  return isDelegatedTo(code, mission.params.delegates as string[]) ? {ok: true} : {ok: false, code: "not_delegated"};
}
