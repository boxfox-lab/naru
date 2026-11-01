import {useEffect, useState, useSyncExternalStore} from "react";
import {Button, cx} from "@/components/ui";
import {useT} from "@/lib/i18n";
import {
  backToChoose,
  cancelSheet,
  chooseInjected,
  chooseWalletConnect,
  restartSheet,
  sheetStore,
  showNoWallet,
} from "@/lib/chain/walletSheet";
import {reopenWalletApp} from "@/lib/chain/walletConnect";

/**
 * 지갑 고르기 시트 — 피그마 `13 · 앱 · 지갑 연결 모달` 의 최종안 (node 83:82).
 *
 * 원칙은 레퍼런스(Uniswap · Privy · RainbowKit · thirdweb)의 공통 결론이다: 가장 많이 쓸 길 하나를 크게,
 * 다른 방법은 접는다. 휴대폰은 바텀시트, 데스크톱은 가운데 모달. 어느 화면인지는 `walletSheet.ts` 가 고른다.
 *
 * `_app.tsx` 에 한 번 놓는다. 열고 닫는 것은 `requestWallet()` 이 한다.
 */
export default function WalletSheet() {
  const s = useSyncExternalStore(sheetStore.subscribe, sheetStore.get, sheetStore.get);
  useLockScroll(s.open && !s.hidden);
  if (!s.open || s.hidden) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-fg/30 sm:items-center" onClick={cancelSheet}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full rounded-t-[22px] bg-surface px-6 pt-7 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_16px_40px_-12px_rgba(13,40,24,0.35)] sm:max-w-[400px] sm:rounded-[22px] sm:pb-6"
      >
        <span aria-hidden className="absolute top-2.5 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-fg/15 sm:hidden" />
        <CloseButton />
        {s.step === "choose" && s.env === "injected" && <InjectedChoice failed={s.failed} />}
        {s.step === "choose" && s.env === "desktop" && <DesktopChoice failed={s.failed} />}
        {s.step === "choose" && s.env === "mobile" && <MobileChoice failed={s.failed} />}
        {s.step === "waiting" && <Waiting />}
        {s.step === "nowallet" && <NoWallet />}
      </div>
    </div>
  );
}

/* ─────────────── 화면들 ─────────────── */

/** ① 브라우저에 지갑이 있다 — 그 지갑 하나를 크게, 휴대폰 지갑(QR)은 접어 둔다 */
function InjectedChoice({failed}: {failed: boolean}) {
  const W = useT().common.walletSheet;
  const wallet = injectedWallet();
  return (
    <>
      <Head title={W.title} sub={W.subInjected} />
      <Button size="lg" className="mt-5 w-full" onClick={chooseInjected}>
        <img src={wallet.icon ?? "/wallets/metamask.svg"} alt="" className={cx("size-5", !wallet.icon && "hidden")} />
        {W.continueWith(wallet.name ?? W.browserWallet)}
      </Button>
      <Failed show={failed} />
      <Divider label={W.otherWays} />
      <Row icon="/wallets/walletconnect.svg" name={W.phoneWallet} desc={W.phoneWalletDesc} onClick={() => chooseWalletConnect("modal")} />
    </>
  );
}

/** ② 데스크톱 · 지갑 없음 — 휴대폰 지갑으로 QR, 없으면 MetaMask 설치 */
function DesktopChoice({failed}: {failed: boolean}) {
  const W = useT().common.walletSheet;
  return (
    <>
      <Head title={W.title} sub={W.subDesktopNone} />
      <Button size="lg" className="mt-5 w-full" onClick={() => chooseWalletConnect("modal")}>
        <img src="/wallets/walletconnect.svg" alt="" className="h-3.5 w-5 brightness-0 invert" />
        {W.scanQr}
      </Button>
      <Failed show={failed} />
      <Divider label={W.noWalletQ} />
      <Row icon="/wallets/metamask.svg" name={W.installMetaMask} desc={W.installMetaMaskDesc} href="https://metamask.io/download/" />
    </>
  );
}

/** ③ 휴대폰 · 지갑 없음 (X · 텔레그램 앱 안) — 앱 왕복을 먼저 알리고 MetaMask 로 바로 */
function MobileChoice({failed}: {failed: boolean}) {
  const W = useT().common.walletSheet;
  return (
    <>
      <Head title={W.title} />
      <Steps active={-1} />
      <Button size="lg" className="mt-5 w-full" onClick={() => chooseWalletConnect("metamask")}>
        <img src="/wallets/metamask.svg" alt="" className="size-5" />
        {W.openMetaMask}
      </Button>
      <Button size="lg" variant="outline" className="mt-2.5 w-full" onClick={() => chooseWalletConnect("modal")}>
        <img src="/wallets/walletconnect.svg" alt="" className="h-3.5 w-5" />
        {W.otherApps}
      </Button>
      <Failed show={failed} />
      <Divider label={W.noWalletQ} />
      <button type="button" onClick={showNoWallet} className="mx-auto block text-[13px] font-bold text-tide">
        {W.howToMake}
      </button>
    </>
  );
}

/** ④ 지갑 앱으로 넘어갔다 돌아왔는데 아직 승인 전 */
function Waiting() {
  const W = useT().common.walletSheet;
  return (
    <>
      <Head title={W.waitingTitle} sub={W.waitingSub} />
      <Steps active={1} />
      <Button size="lg" className="mt-5 w-full" onClick={reopenWalletApp}>
        {W.reopen}
      </Button>
      <Button size="lg" variant="outline" className="mt-2.5 w-full" onClick={restartSheet}>
        {W.restart}
      </Button>
      <p className="mt-4 text-[12px] leading-relaxed text-fg/50">{W.iosNote}</p>
    </>
  );
}

/** ⑤ 지갑이 없나요? — 설치 안내와, 지갑 앱 브라우저로 옮길 링크(초대 정보 포함) */
function NoWallet() {
  const W = useT().common.walletSheet;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(linkWithInvite());
      setCopied(true);
    } catch {
      /* 클립보드를 막은 브라우저다. 주소창에서 직접 복사하면 된다 */
    }
  };
  return (
    <>
      <button type="button" onClick={backToChoose} className="mb-3 text-[13px] font-semibold text-fg/55">
        ← {W.back}
      </button>
      <Head title={W.noWalletTitle} sub={W.noWalletSub} />
      <div className="mt-5 space-y-2.5">
        <Row icon="/wallets/metamask.svg" name="MetaMask" desc={W.storeDesc} href="https://metamask.io/download/" />
        <Row icon="/wallets/rainbow.svg" name="Rainbow" desc={W.storeDesc} href="https://rainbow.me/download" />
      </div>
      <Button size="lg" variant="outline" className="mt-4 w-full" onClick={copy}>
        {copied ? W.copied : W.copyLink}
      </Button>
      <p className="mt-3 text-[12px] leading-relaxed text-fg/50">{W.copyNote}</p>
    </>
  );
}

/* ─────────────── 조각 ─────────────── */

function Head({title, sub}: {title: string; sub?: string}) {
  return (
    <div className="pr-8">
      <h2 className="text-[20px] font-bold text-fg">{title}</h2>
      {sub ? <p className="mt-1 text-[13px] leading-relaxed text-fg/60">{sub}</p> : null}
    </div>
  );
}

function CloseButton() {
  const W = useT().common.walletSheet;
  return (
    <button
      type="button"
      aria-label={W.close}
      onClick={cancelSheet}
      className="absolute top-5 right-5 flex size-8 items-center justify-center rounded-full text-fg/45 hover:bg-fg/5 hover:text-fg"
    >
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
        <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </button>
  );
}

function Divider({label}: {label: string}) {
  return (
    <div className="my-5 flex items-center gap-3 text-[12px] text-fg/50">
      <span className="h-px flex-1 bg-fg/10" />
      {label}
      <span className="h-px flex-1 bg-fg/10" />
    </div>
  );
}

function Row({icon, name, desc, onClick, href}: {icon: string; name: string; desc: string; onClick?: () => void; href?: string}) {
  const body = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-fg/8 bg-surface">
        <img src={icon} alt="" className="max-h-6 max-w-6" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[15px] font-bold text-fg">{name}</span>
        <span className="block truncate text-[12px] text-fg/55">{desc}</span>
      </span>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden className="text-fg/35">
        <path d="m9 18 6-6-6-6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  );
  const cls = "flex w-full items-center gap-3 rounded-2xl bg-fg/[0.04] px-3.5 py-3 transition-colors hover:bg-fg/[0.07]";
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {body}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  );
}

function Steps({active}: {active: number}) {
  const W = useT().common.walletSheet;
  return (
    <ol className="mt-4 space-y-2.5">
      {W.steps.map((label, i) => (
        <li key={label} className="flex items-center gap-2.5">
          <span
            className={cx(
              "flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-[12px]",
              i < active ? "bg-tide text-surface" : i === active ? "bg-lime text-fg" : "bg-fg/6 text-fg",
            )}
          >
            {i < active ? "✓" : i + 1}
          </span>
          <span className={cx("text-[14px] text-fg", i === active ? "font-bold" : "font-medium", active >= 0 && i > active && "text-fg/50")}>
            {label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Failed({show}: {show: boolean}) {
  const W = useT().common.walletSheet;
  return show ? <p className="mt-2 text-[12px] text-alert">{W.failed}</p> : null;
}

/* ─────────────── 도움 ─────────────── */

/** 브라우저에 심어진 지갑의 이름 · 아이콘. 모르는 지갑이면 이름만 비운다 ("브라우저 지갑") */
function injectedWallet(): {name: string | null; icon: string | null} {
  const e = (typeof window === "undefined" ? undefined : (window as unknown as {ethereum?: Record<string, unknown>}).ethereum) ?? {};
  if (e.isRabby) return {name: "Rabby", icon: null};
  if (e.isCoinbaseWallet) return {name: "Coinbase Wallet", icon: null};
  if (e.isRainbow) return {name: "Rainbow", icon: "/wallets/rainbow.svg"};
  if (e.isMetaMask) return {name: "MetaMask", icon: "/wallets/metamask.svg"};
  return {name: null, icon: null};
}

/**
 * 지금 주소 + 초대 정보. 프로젝트 페이지는 `?ref=` 를 sessionStorage(`naru:ref:<slug>`)에 옮겨 두고 주소에서
 * 지울 수 있어, 지갑 앱 브라우저로 옮기면 초대가 끊겼다. 복사할 때 다시 싣는다.
 */
function linkWithInvite(): string {
  const url = new URL(window.location.href);
  if (!url.searchParams.get("ref")) {
    const slug = url.pathname.split("/").filter(Boolean).filter((p) => p !== "ko" && p !== "en")[0];
    try {
      const ref = slug ? sessionStorage.getItem(`naru:ref:${slug}`) : null;
      if (ref) url.searchParams.set("ref", ref);
    } catch {
      /* 저장소를 막은 브라우저다 */
    }
  }
  return url.toString();
}

/* 시트가 떠 있는 동안 뒤 화면이 스크롤되지 않게 */
function useLockScroll(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
}
