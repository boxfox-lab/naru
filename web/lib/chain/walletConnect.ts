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
 * - 프로젝트 ID 는 아래 기본값(Reown 프로젝트, boxfoxsg619 계정). `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` 를 공백으로 주면 꺼진다
 *
 * ⚠️ GIWA(91342)는 지갑에 기본으로 없는 체인이다. 세션은 이더리움 메인넷을 같이 열어 둬서 어떤 지갑이든
 * 연결은 되게 하고, GIWA 가 필요한 순간(받기 서명 · 예치) `switchToGiwa` 가 체인을 더하고 바꾼다.
 * 로그인 서명(`personal_sign`)은 체인과 무관하다.
 */

/**
 * Reown 프로젝트 ID. 비밀이 아니다 — 브라우저가 릴레이에 그대로 싣는 값이고, 남이 가져다 쓰는 건
 * 대시보드의 도메인 허용 목록(narupay.com · narupay.app · naru.compounding.co.kr)이 막는다.
 * 그래서 Jenkins 에 따로 넣지 않고 기본값으로 둔다. 비우려면 env 를 공백으로 준다.
 */
const DEFAULT_PROJECT_ID = "9f7c9b9e26f83a3eadc27c0f62f17fab";
const PROJECT_ID = (process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? DEFAULT_PROJECT_ID).trim();
export const WALLETCONNECT_ENABLED = PROJECT_ID.length > 0;

/** 다시 왔을 때 세션을 되살릴지. 라이브러리를 매 페이지 들여오지 않으려고 표시만 남긴다 */
const RESTORE_KEY = "naru:wc";
/** 연결 · 끊김을 화면 훅(`useWallet`)에 알린다 */
export const WALLET_EVENT = "naru:wallet-changed";

type WcProvider = EthereumProvider & {
  session?: {peer?: {metadata?: {name?: string; redirect?: {native?: string; universal?: string}}}};
  accounts: string[];
  enable(): Promise<string[]>;
  disconnect(): Promise<void>;
  /** 라이브러리 내부 설정. `showQrModal` 을 연결 직전에 읽으므로 경로마다 바꿔 끼운다 */
  rpc: {showQrModal: boolean};
};

/** 연결 방식 — 자체 모달(지갑 목록 · QR) 또는 MetaMask 앱으로 바로 (휴대폰) */
export type ConnectMode = "modal" | "metamask";

/** MetaMask 범용 링크. 앱이 있으면 앱이, 없으면 설치 안내가 열린다 */
const METAMASK_LINK = "https://metamask.app.link";
const metamaskConnectLink = (uri: string) => `${METAMASK_LINK}/wc?uri=${encodeURIComponent(uri)}`;

/** 서명 · 전송처럼 지갑 앱에서 승인해야 하는 요청 — 휴대폰이면 요청을 보낸 뒤 그 앱을 연다 */
const NEEDS_APPROVAL = new Set([
  "personal_sign",
  "eth_signTypedData_v4",
  "eth_sendTransaction",
  "wallet_switchEthereumChain",
  "wallet_addEthereumChain",
]);

export const isMobileBrowser = () =>
  typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** 연결 중에 연 지갑 링크 — "지갑 앱 다시 열기" 가 같은 링크를 다시 연다 */
let lastWalletLink: string | null = null;

function openWalletApp(link: string) {
  lastWalletLink = link;
  window.location.href = link;
}

/** 지갑 앱을 다시 연다 (승인 기다리는 화면의 버튼). 연결 전이면 연결 링크, 연결 뒤면 그 지갑의 앱 */
export function reopenWalletApp(): void {
  const link = lastWalletLink ?? walletHomeLink(active);
  if (link) openWalletApp(link);
}

/** 연결된 지갑 앱을 여는 링크 — 지갑이 세션에 실어 준 주소, 없으면 MetaMask */
function walletHomeLink(p: WcProvider | null): string | null {
  const r = p?.session?.peer?.metadata?.redirect;
  return r?.universal || r?.native || (p?.session ? METAMASK_LINK : null);
}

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
    /*
     * 휴대폰에서는 서명 요청을 보내도 지갑 앱이 저절로 열리지 않는다 — 사용자는 아무 일도 안 일어나는 화면을 본다.
     * 승인이 필요한 요청을 보낸 직후 그 지갑 앱을 연다. 요청은 이미 릴레이에 실렸으므로 앱이 열리면 바로 뜬다.
     */
    const send = p.request.bind(p);
    p.request = (args) => {
      const pending = send(args);
      if (isMobileBrowser() && NEEDS_APPROVAL.has(args.method)) {
        const link = walletHomeLink(p);
        if (link) setTimeout(() => openWalletApp(link), 300);
      }
      return pending;
    };
    return p;
  })();
  /* 들여오기 · 초기화가 실패하면 다음 클릭에서 다시 시도할 수 있게 비운다 */
  initializing.catch(() => {
    initializing = null;
  });
  return initializing;
}

/**
 * 지갑 앱을 연결한다. 이미 연결돼 있으면 그대로 준다. 취소하면 던진다 (EIP-1193 의 4001 처럼 다룬다).
 *
 * - `modal`: WalletConnect 자체 모달(지갑 목록 · QR). 데스크톱 QR · "다른 지갑 앱 고르기"
 * - `metamask`: 모달 없이 MetaMask 앱으로 바로 넘긴다 (휴대폰 · 가장 많이 쓸 길). 세션 주소(`display_uri`)를
 *   MetaMask 링크에 실어 연다 — 사용자가 지갑 목록에서 한 번 더 고르지 않게
 */
export async function connectWalletConnect(mode: ConnectMode = "modal"): Promise<EthereumProvider> {
  if (!WALLETCONNECT_ENABLED) throw new Error("WalletConnect is not configured");
  const p = await init();
  if (!p.session) {
    const showModal = p.rpc.showQrModal;
    const onUri = (...args: never[]) => openWalletApp(metamaskConnectLink(args[0] as string));
    if (mode === "metamask") {
      p.rpc.showQrModal = false;
      p.on?.("display_uri", onUri);
    }
    try {
      await p.enable();
    } catch (err) {
      /* 모달을 닫았거나 지갑에서 거절했다 — 화면이 "취소" 로 다루게 4001 을 붙인다 */
      throw Object.assign(new Error((err as Error)?.message || "User rejected the request."), {code: 4001});
    } finally {
      p.rpc.showQrModal = showModal;
      p.removeListener?.("display_uri", onUri);
    }
  }
  lastWalletLink = null;
  setActive(p);
  remember(true);
  notify();
  return p;
}

/** 진행 중인 연결 시도를 버린다 ("처음부터 다시"). 기다리던 `connectWalletConnect` 가 4001 로 끝난다 */
export async function abortWalletConnect(): Promise<void> {
  lastWalletLink = null;
  if (!initializing) return;
  try {
    const p = (await initializing) as WcProvider & {signer?: {abortPairingAttempt?: () => void}};
    p.signer?.abortPairingAttempt?.();
  } catch {
    /* 초기화부터 실패했다 — 버릴 시도가 없다 */
  }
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
 * 서명 · 전송에 쓸 지갑 (로그인 · 받기 · 연결 버튼처럼 **사용자가 누른 자리**에서만 부른다).
 *
 * - WalletConnect 로 이미 연결돼 있으면 그것
 * - WalletConnect 가 꺼져 있으면(프로젝트 ID 없음) 전처럼 브라우저 지갑을 바로 — 고를 것이 없다
 * - 그 밖에는 지갑 고르기 시트(`WalletSheet`)를 띄우고 사용자가 고른 지갑을 돌려준다. 닫으면 4001 로 던진다
 *
 * 그냥 읽는 자리는 `getInjectedProvider()`.
 */
export async function ensureWalletProvider(): Promise<EthereumProvider | null> {
  if (active) return active;
  if (!WALLETCONNECT_ENABLED) return getInjectedProvider();
  const {requestWallet} = await import("./walletSheet");
  return requestWallet();
}
