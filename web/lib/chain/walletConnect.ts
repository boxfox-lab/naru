import type {EthereumProvider} from "./index";
import {GIWA_SEPOLIA, getInjectedProvider, WC_WINDOW_KEY} from "./index";

/**
 * WalletConnect — 지갑이 심어지지 않은 브라우저(X · 텔레그램 앱 안 브라우저, 모바일 사파리)에서 쓰는 지갑 연결.
 *
 * 바이럴 유입은 대부분 X 앱 안에서 링크를 눌러 들어온다. 거기엔 `window.ethereum` 이 없어서 전에는
 * "지갑이 있는 브라우저로 열어 주세요" 에서 멈췄다. WalletConnect 는 그 자리에서 지갑 앱(MetaMask 등)을
 * 열어 연결 · 서명을 받고 돌아온다 — 페이지를 옮기지 않으므로 초대 정보(`?ref=`)도 그대로 남는다.
 *
 * - 라이브러리는 **연결을 누를 때만** 들여온다 (모달까지 들어 있어 무겁다)
 * - 한 번 연결하면 이 모듈이 그 연결을 들고 있고, `getInjectedProvider()` 가 그것을 돌려준다 —
 *   기존 서명 · 전송 코드(로그인 · 받기 · 예치)는 그대로 돈다
 * - 프로젝트 ID(`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, dashboard.reown.com)가 없으면 꺼진다
 *
 * ⚠️ GIWA(91342)는 지갑에 기본으로 없는 체인이다. 세션은 이더리움 메인넷을 같이 열어 둬서 어떤 지갑이든
 * 연결은 되게 하고, GIWA 가 필요한 순간(받기 서명 · 예치) `switchToGiwa` 가 체인을 더하고 바꾼다.
 * 로그인 서명(`personal_sign`)은 체인과 무관하다.
 */

const PROJECT_ID = (process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "").trim();
export const WALLETCONNECT_ENABLED = PROJECT_ID.length > 0;

/** 다시 왔을 때 세션을 되살릴지. 라이브러리를 매 페이지 들여오지 않으려고 표시만 남긴다 */
const RESTORE_KEY = "naru:wc";
/** 연결 · 끊김을 화면 훅(`useWallet`)에 알린다 */
export const WALLET_EVENT = "naru:wallet-changed";

type WcProvider = EthereumProvider & {
  session?: unknown;
  accounts: string[];
  enable(): Promise<string[]>;
  disconnect(): Promise<void>;
};

let active: WcProvider | null = null;

/**
 * 연결을 `window` 에도 걸어 둔다 — `getInjectedProvider()`(`index.ts`)가 이 모듈을 들여오지 않고 읽게.
 * 들여오면 서로 들여오는 고리가 생기고, 모든 페이지가 이 모듈까지 싣게 된다.
 */
function setActive(p: WcProvider | null) {
  active = p;
  if (typeof window !== "undefined") (window as unknown as Record<string, unknown>)[WC_WINDOW_KEY] = p ?? undefined;
}
let initializing: Promise<WcProvider> | null = null;

const notify = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(WALLET_EVENT));
};

const remember = (on: boolean) => {
  try {
    if (on) localStorage.setItem(RESTORE_KEY, "1");
    else localStorage.removeItem(RESTORE_KEY);
  } catch {
    /* 저장소가 막힌 브라우저다. 다음에 다시 연결하면 된다 */
  }
};

/** 지금 연결돼 있는 WalletConnect. 없으면 null */
export function activeWalletConnect(): EthereumProvider | null {
  return active;
}

function init(): Promise<WcProvider> {
  if (initializing) return initializing;
  initializing = (async () => {
    const {EthereumProvider} = await import("@walletconnect/ethereum-provider");
    const origin = window.location.origin;
    const p = (await EthereumProvider.init({
      projectId: PROJECT_ID,
      optionalChains: [GIWA_SEPOLIA.id, 1],
      rpcMap: {[GIWA_SEPOLIA.id]: GIWA_SEPOLIA.rpc},
      showQrModal: true,
      metadata: {
        name: "NARU",
        description: "Ads that pay out only for verified results",
        url: origin,
        icons: [`${origin}/favicon.ico`],
      },
    })) as unknown as WcProvider;
    p.on?.("disconnect", () => {
      setActive(null);
      remember(false);
      notify();
    });
    return p;
  })();
  /* 들여오기 · 초기화가 실패하면 다음 클릭에서 다시 시도할 수 있게 비운다 */
  initializing.catch(() => {
    initializing = null;
  });
  return initializing;
}

/**
 * 지갑 앱을 연결한다 — 모달(지갑 목록 · QR)이 뜬다. 이미 연결돼 있으면 그대로 준다.
 * 취소하면 던진다 (EIP-1193 의 4001 처럼 다룬다).
 */
export async function connectWalletConnect(): Promise<EthereumProvider> {
  if (!WALLETCONNECT_ENABLED) throw new Error("WalletConnect is not configured");
  const p = await init();
  if (!p.session) {
    try {
      await p.enable();
    } catch (err) {
      /* 모달을 닫았다 — 화면이 "취소" 로 다루게 4001 을 붙인다 */
      throw Object.assign(new Error((err as Error)?.message || "User rejected the request."), {code: 4001});
    }
  }
  setActive(p);
  remember(true);
  notify();
  return p;
}

/**
 * 지난번에 연결했으면 조용히 되살린다 (모달 없이). 화면이 처음 뜰 때 한 번 부른다.
 * 세션이 만료됐으면 아무것도 안 한다.
 */
export async function restoreWalletConnect(): Promise<void> {
  if (!WALLETCONNECT_ENABLED || active || typeof window === "undefined") return;
  try {
    if (localStorage.getItem(RESTORE_KEY) !== "1") return;
  } catch {
    return;
  }
  try {
    const p = await init();
    if (p.session && p.accounts.length > 0) {
      setActive(p);
      notify();
    } else {
      remember(false);
    }
  } catch {
    /* 되살리지 못했다. 사용자가 다시 연결하면 된다 */
  }
}

export async function disconnectWalletConnect(): Promise<void> {
  const p = active;
  setActive(null);
  remember(false);
  notify();
  try {
    await p?.disconnect();
  } catch {
    /* 이미 끊겼다 */
  }
}

/**
 * 서명 · 전송에 쓸 지갑. 브라우저에 심어진 지갑이 먼저고, 없으면 WalletConnect — 연결 전이면 모달을 띄운다.
 * 둘 다 없으면 null (화면이 "지갑 없음" 을 그린다).
 *
 * 로그인 · 받기 · 연결 버튼처럼 **사용자가 누른 자리**에서만 부른다. 그냥 읽는 자리는 `getInjectedProvider()`.
 */
export async function ensureWalletProvider(): Promise<EthereumProvider | null> {
  const existing = getInjectedProvider();
  if (existing) return existing;
  if (!WALLETCONNECT_ENABLED) return null;
  return connectWalletConnect();
}
