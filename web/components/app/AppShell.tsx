import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useRef, useState} from "react";
import {Logo} from "../Header";
import {Tag, cx} from "../ui";
import {CHAIN_ENABLED, ESCROW_ADDRESS, addressUrl, shortHash} from "@/lib/chain";
import {useApp} from "@/lib/core/store";
import {useWallet} from "@/hooks/useWallet";
import {useT} from "@/lib/i18n";
import LocaleSwitch from "../LocaleSwitch";
import type {BrandAccount} from "@/lib/core/types";

/** 이름은 사전에서 꺼낸다 (`t.app.shared.nav`) */
const NAV: {href: string; key: "campaigns" | "billing" | "settings"; exact?: boolean}[] = [
  {href: "/app", key: "campaigns", exact: true},
  {href: "/app/billing", key: "billing"},
  {href: "/app/settings", key: "settings"},
];

/**
 * 계정 메뉴.
 *
 * 브랜드명·이메일·로그아웃을 헤더에 늘어놓고 있었다. 쓰는 사람은 하루에 한 번 볼까
 * 말까 한 것들이 캠페인 탭과 같은 높이에서 자리를 다퉜고, 옆에 `표본 리셋`까지
 * 붙어 있어서 화면 전체가 시연용으로 읽혔다. 계정에 딸린 것은 계정 안으로 넣는다.
 */
function AccountMenu({
  brand,
  onSignOut,
  onResetSample,
}: {
  brand: BrandAccount;
  onSignOut: () => void;
  onResetSample?: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const wallet = useWallet();

  /* 바깥을 누르거나 Esc를 누르면 닫는다. 열어 둔 채로 다른 걸 누르면 갇힌 느낌이 든다 */
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item =
    "flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[13px] text-muted transition-colors hover:bg-fg/5 hover:text-fg";

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cx(
          "flex items-center gap-2 rounded-full border py-1 pr-2.5 pl-1 transition-colors",
          open ? "border-fg/20 bg-fg/5" : "border-transparent hover:bg-fg/5",
        )}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-tide/15 text-[12px] font-bold text-tide">
          {brand.brandName.trim()[0] ?? "?"}
        </span>
        <span className="hidden max-w-[140px] truncate text-[13px] font-medium text-fg sm:block">
          {brand.brandName}
        </span>
        <span className={cx("text-[10px] text-dim transition-transform", open && "rotate-180")} aria-hidden>
          ▾
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-lg shadow-ink/5"
        >
          <div className="border-b border-line px-4 py-3">
            <div className="truncate text-[13px] font-semibold text-fg">{brand.brandName}</div>
            <div className="truncate text-[12px] text-dim">{brand.email}</div>

            {/*
              연결된 지갑을 끊을 데가 어디에도 없었다. 다른 주소로 바꾸려면
              메타마스크에서 사이트 연결을 직접 지워야 했다.
              헤더의 에스크로 뱃지는 컨트랙트 주소라 이 자리를 대신할 수 없다.
            */}
            {wallet.account ? (
              <div className="mt-2.5 border-t border-line pt-2.5">
                <div className="text-[11px] text-dim">{t.common.wallet.connected}</div>
                <div className="mt-0.5 truncate font-mono text-[12px] text-fg">
                  {shortHash(wallet.account, 10, 6)}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    void wallet.disconnect();
                  }}
                  className="mt-2 text-[12px] font-medium text-alert transition-opacity hover:opacity-70"
                >
                  {t.common.wallet.disconnect}
                </button>
              </div>
            ) : null}
          </div>

          <Link href="/app/settings" role="menuitem" className={item} onClick={() => setOpen(false)}>
            {t.common.action.settings}
          </Link>

          {/*
            반복 시연용 — 승인·지급을 한 번 누르면 되돌릴 방법이 없다 (UX.md §3.4).
            시드 캠페인을 들고 있는 계정에만 보인다. 직접 만든 계정에는 없다.
          */}
          {onResetSample ? (
            <button
              type="button"
              role="menuitem"
              className={cx(item, "border-t border-line")}
              onClick={() => {
                onResetSample();
                setOpen(false);
              }}
            >
              {t.app.shared.resetSample}
            </button>
          ) : null}

          <button
            type="button"
            role="menuitem"
            className={cx(item, "border-t border-line")}
            onClick={onSignOut}
          >
            {t.common.action.signOut}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 로그인한 광고주 전용 레이아웃.
 * 미로그인이면 가입으로, 온보딩 미완료면 온보딩으로 돌려보낸다.
 *
 * 폭은 모든 화면이 같다. 캠페인 상세만 넓게 쓰던 건 오른쪽 폰 프레임 때문이었는데
 * 그게 없어졌다 (UX.md §3.2). 페이지마다 폭이 다르면 로고와 탭이 좌우로 튄다.
 */
export default function AppShell({
  children,
  title,
  back,
  action,
}: {
  children: React.ReactNode;
  title?: string;
  back?: {href: string; label: string};
  action?: React.ReactNode;
}) {
  const t = useT();
  const {state, ready, dispatch} = useApp();
  const router = useRouter();
  const brand = state.brand;

  useEffect(() => {
    if (!ready) return;
    if (!brand) void router.replace("/signup");
    else if (!brand.onboarded && !router.pathname.startsWith("/onboarding")) {
      void router.replace("/onboarding");
    }
  }, [ready, brand, router]);

  if (!ready || !brand) {
    return (
      <div className="grid min-h-screen place-items-center text-[13px] text-dim">
        {t.common.loading}
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
          <Link href="/app">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-1 sm:flex">
            {NAV.map((item) => {
              const on = item.exact ? router.pathname === item.href : router.pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cx(
                    "rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                    on ? "bg-fg/6 text-fg" : "text-muted hover:text-fg",
                  )}
                >
                  {t.app.shared.nav[item.key]}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <LocaleSwitch className="hidden sm:flex" />
            {/* 에스크로가 실재한다는 증거는 1클릭 거리에 둔다 (UX.md §2) */}
            {CHAIN_ENABLED ? (
              <a
                href={addressUrl(ESCROW_ADDRESS)}
                target="_blank"
                rel="noreferrer"
                title={t.common.wallet.escrowTitle(ESCROW_ADDRESS)}
                className="hidden md:block"
              >
                <Tag tone="chain" className="transition-colors hover:bg-tide/20">
                  <span className="size-1.5 rounded-full bg-tide" />
                  {t.common.wallet.escrow(shortHash(ESCROW_ADDRESS))}
                  <span className="opacity-50">↗</span>
                </Tag>
              </a>
            ) : null}
            <AccountMenu
              brand={brand}
              onSignOut={() => dispatch({type: "SIGN_OUT"})}
              onResetSample={
                state.campaigns.some((c) => c.id === "cmp_seed")
                  ? () => dispatch({type: "SEED"})
                  : undefined
              }
            />
          </div>
        </div>

        {/*
          좁은 화면 내비.
          한 줄에 다 넣으면 로고와 버튼이 서로 밀어낸다. 두 번째 줄로 내리고
          가로 스크롤을 허용한다. 이게 없으면 640px 아래에서 정산·설정으로
          갈 방법이 아예 없다 — 크리에이터 쪽엔 하단 탭이 있는데 여기만 빠져 있었다.
        */}
        <nav className="flex gap-1 overflow-x-auto border-t border-line px-5 pb-2 sm:hidden">
          {NAV.map((item) => {
            const on = item.exact ? router.pathname === item.href : router.pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cx(
                  "shrink-0 rounded-md px-3 py-2 text-[13px] font-medium transition-colors",
                  on ? "bg-fg/6 text-fg" : "text-muted",
                )}
              >
                {t.app.shared.nav[item.key]}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8">
        {back ? (
          <Link href={back.href} className="mb-4 inline-block text-[13px] text-muted hover:text-tide">
            ← {back.label}
          </Link>
        ) : null}
        {title ? (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-[26px] font-bold tracking-tight">{title}</h1>
            {action}
          </div>
        ) : null}
        {children}
      </main>
    </div>
  );
}
