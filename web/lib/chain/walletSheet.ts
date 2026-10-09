import type {EthereumProvider} from "./index";
import {abortWalletConnect, connectWalletConnect, isMobileBrowser, type ConnectMode} from "./walletConnect";

/**
 * 지갑 고르기 시트의 상태 (피그마 `13 · 앱 · 지갑 연결 모달` 의 최종안).
 *
 * 화면(`components/WalletSheet.tsx`)과 부르는 쪽(`ensureWalletProvider`)을 잇는 작은 저장소다. 부르는 쪽은
 * `requestWallet()` 을 기다리고, 사용자가 시트에서 고르면 그 지갑으로 풀린다. 닫으면 4001 로 던진다 —
 * 기존 로그인 · 받기 코드가 이미 4001 을 "취소" 로 다룬다.
 *
 * 어느 화면을 보일지는 **사용자가 아니라 우리가 고른다** (규칙 01):
 * 브라우저에 지갑이 있으면 `injected`, 없고 데스크톱이면 `desktop`, 휴대폰이면 `mobile`.
 */

export type SheetStep = "choose" | "waiting" | "nowallet";
export type SheetEnv = "injected" | "desktop" | "mobile";

export interface SheetState {
  open: boolean;
  step: SheetStep;
  env: SheetEnv;
  /** WalletConnect 자체 모달이 떠 있는 동안 우리 시트는 숨는다 */
  hidden: boolean;
  /** 방금 시도가 실패했다 (취소 말고) */
  failed: boolean;
}

const CLOSED: SheetState = {open: false, step: "choose", env: "desktop", hidden: false, failed: false};
let state: SheetState = CLOSED;
const listeners = new Set<() => void>();
let pending: {promise: Promise<EthereumProvider>; resolve: (p: EthereumProvider) => void; reject: (e: unknown) => void} | null = null;

const set = (next: Partial<SheetState>) => {
  state = {...state, ...next};
  listeners.forEach((l) => l());
};

export const sheetStore = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

const injected = (): EthereumProvider | null =>
  typeof window === "undefined" ? null : ((window as unknown as {ethereum?: EthereumProvider}).ethereum ?? null);

/** 시트를 띄우고 사용자가 고른 지갑을 기다린다. 이미 떠 있으면 같은 약속을 돌려준다 */
export function requestWallet(): Promise<EthereumProvider> {
  if (pending) return pending.promise;
  let resolve!: (p: EthereumProvider) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<EthereumProvider>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  pending = {promise, resolve, reject};
  const env: SheetEnv = injected() ? "injected" : isMobileBrowser() ? "mobile" : "desktop";
  set({open: true, step: "choose", env, hidden: false, failed: false});
  return promise;
}

function finish(provider: EthereumProvider) {
  const p = pending;
  pending = null;
  state = CLOSED;
  listeners.forEach((l) => l());
  p?.resolve(provider);
}

/** 닫기 — 부르는 쪽에는 "사용자가 취소" 로 간다 */
export function cancelSheet() {
  const p = pending;
  pending = null;
  state = CLOSED;
  listeners.forEach((l) => l());
  p?.reject(Object.assign(new Error("User rejected the request."), {code: 4001}));
}

/** ① 브라우저 지갑으로 계속 */
export function chooseInjected() {
  const p = injected();
  if (p) finish(p);
}

/**
 * WalletConnect 로 연결. `metamask` 는 휴대폰에서 앱으로 바로 넘기고 "승인 기다리는 중" 을 보인다.
 * `modal` 은 자체 모달(QR · 지갑 목록)이 뜨는 동안 우리 시트를 숨긴다.
 */
export async function chooseWalletConnect(mode: ConnectMode) {
  set(mode === "metamask" ? {step: "waiting", failed: false} : {hidden: true, failed: false});
  try {
    finish(await connectWalletConnect(mode));
  } catch (err) {
    /* 자체 모달을 닫았거나 지갑에서 거절했다 — 시트로 돌아와 다시 고르게 한다 */
    const rejected = (err as {code?: number})?.code === 4001;
    set({step: "choose", hidden: false, failed: !rejected});
  }
}

/** ④ "처음부터 다시" — 걸려 있는 시도를 버리고 고르는 화면으로 */
export function restartSheet() {
  void abortWalletConnect();
  set({step: "choose", failed: false});
}

export const showNoWallet = () => set({step: "nowallet", failed: false});
export const backToChoose = () => set({step: "choose", failed: false});
