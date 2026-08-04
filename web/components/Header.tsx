import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useRef, useState} from "react";
import {CHAIN_ENABLED, ESCROW_ADDRESS, addressUrl, shortHash} from "@/lib/chain";
import {useWallet} from "@/hooks/useWallet";
import {Tag, cx} from "./ui";

const NAV = [
  {href: "/influencer", label: "크리에이터"},
  {href: "/brand", label: "광고주"},
  {href: "/tour", label: "둘러보기"},
  {href: "/intro-video", label: "소개 영상"},
];

export function Logo({className}: {className?: string}) {
  return (
    <span className={cx("inline-flex items-baseline gap-2", className)}>
      <span className="text-[17px] font-bold tracking-tight text-fg">NARU</span>
      <span className="text-[13px] font-medium text-dim">나루</span>
    </span>
  );
}

/**
 * 컨트랙트 뱃지는 어느 화면에서든 1클릭 거리에 있어야 한다 (UX.md §2).
 * 아직 배포 전이면 아무것도 띄우지 않는다 — 상태 라벨은 방문자에게 값이 없다.
 *
 * ⚠️ **이건 내 지갑이 아니라 에스크로 컨트랙트다.** 주소만 떠 있으면 연결된 지갑으로
 * 읽혀서, 눌렀을 때 익스플로러로 튀는 게 고장처럼 보인다. 그래서 `에스크로`를 앞에
 * 붙이고, 지갑 칩(`WalletChip`)과 생김새를 다르게 둔다.
 */
function ContractBadge() {
  if (!CHAIN_ENABLED) return null;
  return (
    <a href={addressUrl(ESCROW_ADDRESS)} target="_blank" rel="noreferrer">
      <Tag tone="chain" className="hover:bg-tide/20 transition-colors">
        <span className="size-1.5 rounded-full bg-tide" />
        에스크로 {shortHash(ESCROW_ADDRESS)}
        <span className="opacity-50">↗</span>
      </Tag>
    </a>
  );
}

/**
 * 연결된 지갑. 누르면 끊는다.
 *
 * 지갑을 연결해 놓고 끊을 데가 어디에도 없었다. 다른 주소로 바꾸려면 메타마스크에서
 * 사이트 연결을 직접 지워야 했는데, 그걸 아는 사람은 별로 없다.
 *
 * 연결 버튼은 여기 두지 않는다 — 연결은 예치처럼 지갑이 필요한 자리에서 그 맥락과
 * 함께 물어야 한다. 헤더에 놓으면 랜딩만 보러 온 사람에게 지갑부터 들이민다.
 */
function WalletChip() {
  const {account, disconnect} = useWallet();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  /* 바깥을 누르면 닫는다. 열어 둔 채로 다른 걸 누르면 남아 있어서 길을 막는다 */
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  if (!account) return null;

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-mono text-[12px] text-muted transition-colors hover:border-fg/30 hover:text-fg"
      >
        {shortHash(account)}
        <span className={cx("text-[9px] transition-transform", open && "rotate-180")} aria-hidden>
          ▾
        </span>
      </button>

      {open ? (
        <div className="absolute right-0 z-50 mt-1.5 w-56 rounded-xl border border-line bg-surface p-3 shadow-lg">
          <div className="text-[11px] text-dim">연결된 지갑</div>
          <div className="mt-0.5 font-mono text-[12px] break-all text-fg">{account}</div>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void disconnect();
            }}
            className="mt-3 w-full rounded-lg border border-alert/40 py-1.5 text-[12px] font-medium text-alert transition-colors hover:bg-alert/10"
          >
            연결 끊기
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function Header() {
  const {pathname} = useRouter();
  return (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-ink/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
        <Link href="/" className="shrink-0">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cx(
                "rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
                /* startsWith만 쓰면 /intro-video에서 "둘러보기"까지 켜진다.
                   정확히 같거나 그 하위 경로일 때만 활성으로 본다 */
                pathname === item.href || pathname.startsWith(`${item.href}/`)
                  ? "text-tide"
                  : "text-muted hover:text-fg",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        {/* 체인 이름·체인 ID는 방문자에게 아무 의미가 없다. 배포 후 컨트랙트 링크만 남긴다 */}
        <div className="ml-auto flex items-center gap-2.5">
          <ContractBadge />
          <WalletChip />
        </div>
      </div>
    </header>
  );
}
