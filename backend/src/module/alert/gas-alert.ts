import {formatEther} from "viem";

/**
 * 어테스터 잔고 경보의 판단만 — Nest 도 RPC 도 안 딸려 오게 따로 둔다 (`gas-alert.spec.ts`).
 *
 * 같은 고장은 세 번만 말한다: 떨어졌을 때(#봇-로그) · 하루 넘게 안 풀렸을 때 하루 한 번(#업무) · 풀렸을 때(#봇-로그).
 * 10분마다 같은 경고를 쏟으면 #업무를 아무도 안 보게 된다 (2026-11-18, 사흘 반에 300건).
 */

export interface AlertState {
  /** 떨어진 시각(ms). 괜찮으면 null */
  lowSince: number | null;
  /** #업무에 마지막으로 올린 시각(ms) */
  lastWorkPost: number | null;
}

export interface AlertPost {
  channel: "log" | "work";
  text: string;
}

export const INITIAL_STATE: AlertState = {lowSince: null, lastWorkPost: null};

const DAY_MS = 86_400_000;
/** 지급 한 건의 가스(ETH wei). 2026-11-15 실측 평균 0.0000004 */
const FEE_PER_TX_WEI = 400_000_000_000n;

export function nextAlert(
  state: AlertState,
  balance: bigint,
  threshold: bigint,
  now: number,
  address: string,
): {state: AlertState; post: AlertPost | null} {
  const eth = formatEther(balance);
  const left = balance / FEE_PER_TX_WEI;
  if (balance >= threshold) {
    if (state.lowSince === null) return {state, post: null};
    return {
      state: INITIAL_STATE,
      post: {channel: "log", text: `✅ NARU 어테스터 가스 복구 — ${eth} ETH (지급 약 ${left}건 분량)`},
    };
  }
  const body =
    `어테스터 \`${address}\` 잔고 ${eth} ETH · 기준 ${formatEther(threshold)} · 지급 약 ${left}건 분량.\n` +
    `바닥나면 참여 · 출석 · 미션 지급 · 받기가 전부 \`attest reverted\` 로 실패한다.\n` +
    `채우기: \`eval "$(script/env-keychain.sh project)" && cast send ${address} --value 0.001ether --private-key $PRIVATE_KEY --rpc-url https://sepolia-rpc.giwa.io\``;
  if (state.lowSince === null) {
    return {state: {lowSince: now, lastWorkPost: null}, post: {channel: "log", text: `⛽ NARU 어테스터 가스 부족\n${body}`}};
  }
  const stale = now - state.lowSince >= DAY_MS;
  const due = state.lastWorkPost === null || now - state.lastWorkPost >= DAY_MS;
  if (stale && due) {
    const hours = Math.floor((now - state.lowSince) / 3_600_000);
    return {
      state: {...state, lastWorkPost: now},
      post: {channel: "work", text: `⛽ NARU 어테스터 가스가 ${hours}시간째 부족하다 — 채워야 한다\n${body}`},
    };
  }
  return {state, post: null};
}
