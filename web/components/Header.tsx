import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useRef, useState} from "react";
import {
  GIWA_SEPOLIA,
  addressUrl,
  getInjectedProvider,
  shortHash,
  switchToGiwa,
} from "@/lib/chain";
import {useWallet} from "@/hooks/useWallet";
import {useT} from "@/lib/i18n";
import LocaleSwitch from "./LocaleSwitch";
import {cx} from "./ui";

/** 주소만 여기 두고 이름은 사전에서 꺼낸다 — 순서는 두 언어가 같아야 한다 */
const NAV = [
  {href: "/influencer", key: "creator"},
  {href: "/brand", key: "advertiser"},
  {href: "/campaigns", key: "campaigns"},
  {href: "/intro-video", key: "introVideo"},
] as const;

export function Logo({className}: {className?: string}) {
  const t = useT();
  return (
    <span className={cx("inline-flex items-baseline gap-2", className)}>
      <span className="text-[17px] font-bold tracking-tight text-fg">NARU</span>
      {/* 한글 워드마크는 영어판에서도 그대로 둔다 — 번역이 아니라 로고의 일부다 */}
      <span className="text-[13px] font-medium text-dim" lang="ko">
        {t.common.logoSub}
      </span>
    </span>
  );
}

/*
 * 에스크로 컨트랙트 뱃지는 이 헤더에서 뺐다 (2026-08-05).
 *
 * 주소 두 개가 오른쪽에 나란히 떠 있으면 어느 쪽이 내 지갑인지 읽어 내야 한다.
 * 뒤에 `에스크로`를 붙여도 생김새가 같은 축약 주소라 구분이 늦다.
 * 배포 사실은 `/brand` 하단과 콘솔 헤더(`components/app/AppShell.tsx`)에 남아 있다.
 */

/**
 * 주소에서 뽑은 표식.
 *
 * 축약 주소(`0xb897…be7c`)만 있으면 계정을 바꿨는지 글자를 읽어야 안다.
 * 색이 다르면 읽기 전에 알아챈다. 주소 바이트만 재료로 쓰므로 같은 주소는
 * 어느 화면에서나 같은 색이 나온다 — 저장할 것도, 불러올 것도 없다.
 */
function Identicon({address, className}: {address: string; className?: string}) {
  const a = parseInt(address.slice(2, 6), 16) % 360;
  const b = (a + 40 + (parseInt(address.slice(-4), 16) % 140)) % 360;
  return (
    <span
      aria-hidden
      className={cx("block shrink-0 rounded-full ring-1 ring-fg/10", className)}
      style={{backgroundImage: `linear-gradient(135deg, hsl(${a} 58% 60%), hsl(${b} 62% 42%))`}}
    />
  );
}

function Chevron({open}: {open: boolean}) {
  return (
    <svg
      viewBox="0 0 12 12"
      className={cx("size-3 text-dim transition-transform", open && "rotate-180")}
      fill="none"
      aria-hidden
    >
      <path d="m3 4.75 3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** 메뉴 한 줄. 버튼이든 링크든 생김새가 같아야 목록으로 읽힌다 */
function MenuRow({
  as = "button",
  tone = "normal",
  hint,
  children,
  ...rest
}: {
  as?: "button" | "a";
  tone?: "normal" | "alert";
  hint?: React.ReactNode;
  children: React.ReactNode;
} & React.AnchorHTMLAttributes<HTMLAnchorElement> &
  React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const Tag = as as "button";
  return (
    <Tag
      {...(as === "button" ? {type: "button"} : {})}
      {...rest}
      className={cx(
        "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors",
        tone === "alert" ? "text-alert hover:bg-alert/8" : "text-fg hover:bg-fg/5",
      )}
    >
      <span>{children}</span>
      {hint ? <span className="text-[11px] font-normal text-dim">{hint}</span> : null}
    </Tag>
  );
}

/**
 * 연결된 지갑.
 *
 * 지갑을 연결해 놓고 끊을 데가 어디에도 없었다. 다른 주소로 바꾸려면 메타마스크에서
 * 사이트 연결을 직접 지워야 했는데, 그걸 아는 사람은 별로 없다.
 *
 * 주소 전체를 그냥 흘려 놓지 않는다 (2026-08-05). 42자가 두 줄로 접히면 카드의
 * 절반을 먹는데, 정작 그걸 눈으로 읽는 사람은 없다 — 필요한 건 복사와 익스플로러다.
 * 그래서 앞뒤만 보이고, 전체 주소는 `title`과 복사 버튼으로 가져간다.
 *
 * 네트워크도 같이 적는다. 다른 체인에 붙어 있으면 예치가 실패하는데, 그때 화면에는
 * 실패한 트랜잭션만 남고 원인이 안 보인다.
 */
function WalletChip() {
  const t = useT();
  const {account, onGiwa, disconnect} = useWallet();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  /* 바깥을 누르거나 Esc를 누르면 닫는다. 열어 둔 채로 다른 걸 누르면 길을 막는다 */
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  /* 눌렀다는 표시는 잠깐만 남긴다. 메뉴를 닫았다 열면 초기 상태여야 한다 */
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  if (!account) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(account);
      setCopied(true);
    } catch {
      /* 클립보드를 막아 둔 브라우저다. title에 전체 주소가 있으니 손으로 집을 수 있다 */
    }
  };

  const toGiwa = async () => {
    const provider = getInjectedProvider();
    if (!provider) return;
    try {
      await switchToGiwa(provider);
    } catch {
      /* 사용자가 지갑에서 취소했다. 훅이 chainChanged를 듣고 있으니 상태는 알아서 맞는다 */
    }
  };

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={account}
        className={cx(
          "flex items-center gap-2 rounded-full border py-1 pr-2.5 pl-1.5 transition-colors",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tide",
          open ? "border-fg/30 bg-fg/5" : "border-line bg-surface hover:border-fg/30",
        )}
      >
        <Identicon address={account} className="size-[22px]" />
        <span className="font-mono text-[12px] tracking-tight text-fg">{shortHash(account)}</span>
        <Chevron open={open} />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-[264px] rounded-2xl border border-line bg-surface p-1.5 shadow-[0_16px_40px_-16px_rgba(13,40,24,0.45)]"
        >
          <div className="flex items-center gap-3 px-2.5 pt-2 pb-3">
            <Identicon address={account} className="size-9" />
            <div className="min-w-0">
              <div className="text-[11px] text-dim">{t.common.wallet.connected}</div>
              <div className="font-mono text-[13px] tracking-tight text-fg">
                {shortHash(account, 8, 6)}
              </div>
            </div>
          </div>

          <div className="mx-1 mb-1.5 flex items-center gap-2 rounded-lg bg-fg/4 px-2.5 py-1.5 text-[12px]">
            <span className={cx("size-1.5 rounded-full", onGiwa ? "bg-tide" : "bg-lantern")} />
            <span className={onGiwa ? "text-muted" : "text-lantern"}>
              {onGiwa ? GIWA_SEPOLIA.name : t.common.wallet.otherNetwork}
            </span>
            {onGiwa ? null : (
              <button
                type="button"
                onClick={toGiwa}
                className="ml-auto text-[11px] font-semibold text-tide hover:underline"
              >
                {t.common.wallet.switchNetwork}
              </button>
            )}
          </div>

          <MenuRow onClick={copy} hint={copied ? t.common.action.copied : null}>
            {t.common.wallet.copyAddress}
          </MenuRow>
          <MenuRow
            as="a"
            href={addressUrl(account)}
            target="_blank"
            rel="noreferrer"
            hint="↗"
            onClick={() => setOpen(false)}
          >
            {t.common.wallet.viewOnExplorer}
          </MenuRow>

          <div className="my-1.5 h-px bg-line" />

          <MenuRow
            tone="alert"
            onClick={() => {
              setOpen(false);
              void disconnect();
            }}
          >
            {t.common.wallet.disconnect}
          </MenuRow>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 지갑이 없을 때의 자리.
 *
 * 여기서 바로 `eth_requestAccounts`를 부르지 않는다. 헤더의 연결 버튼은 무엇에
 * 쓰는 지갑인지 말하지 않은 채 지갑부터 띄우고, 크리에이터와 광고주는 연결한 뒤에
 * 가는 곳이 서로 다르다. 그래서 먼저 어느 쪽인지 고르게 하고(`/start`),
 * 연결은 그 화면에서 맥락과 함께 묻는다.
 */
function StartButton() {
  const t = useT();
  const {account} = useWallet();
  const {pathname} = useRouter();
  if (account || pathname === "/start") return null;
  return (
    <Link
      href="/start"
      className="rounded-full bg-fg px-4 py-1.5 text-[13px] font-semibold whitespace-nowrap text-ink transition-colors hover:bg-fg/90"
    >
      {t.common.action.start}
    </Link>
  );
}

export default function Header() {
  const t = useT();
  const {pathname} = useRouter();
  return (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-ink/85 backdrop-blur-md">
      {/*
        ⚠️ **좁은 화면에서 잘리던 것** (2026-09-30). 한 줄 flex 에 모바일 대응이
        없어서, 폭이 모자라면 메뉴 글자가 두 줄로 접히고 오른쪽 `시작하기` 가
        화면 밖으로 밀려 눌리지 않았다.

        메뉴를 숨기지 않고 **가로로 넘겨 보게** 둔다 — 숨기면 모바일에서 그 화면에
        닿을 길이 사라진다. 오른쪽(언어·시작하기·지갑)은 `shrink-0` 으로 고정해
        먼저 줄어들지 않게 한다.
      */}
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-5">
        <Link href="/" className="shrink-0">
          <Logo />
        </Link>
        <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cx(
                "rounded-md px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors",
                /* startsWith만 쓰면 /intro-video에서 "둘러보기"까지 켜진다.
                   정확히 같거나 그 하위 경로일 때만 활성으로 본다 */
                pathname === item.href || pathname.startsWith(`${item.href}/`)
                  ? "text-tide"
                  : "text-muted hover:text-fg",
              )}
            >
              {t.common.nav[item.key]}
            </Link>
          ))}
        </nav>
        {/* 오른쪽은 지갑 자리다. 연결돼 있으면 칩, 아니면 시작하기 — 둘이 같이 뜨지 않는다 */}
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-2.5">
          <LocaleSwitch />
          <StartButton />
          <WalletChip />
        </div>
      </div>
    </header>
  );
}
