import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect} from "react";
import {Logo} from "../Header";
import {Button, Tag, cx} from "../ui";
import {CHAIN_ENABLED, ESCROW_ADDRESS, addressUrl, shortHash} from "@/lib/chain";
import {useApp} from "@/lib/demo/store";

const NAV = [
  {href: "/app", label: "캠페인", exact: true},
  {href: "/app/billing", label: "정산·증빙"},
  {href: "/app/settings", label: "설정"},
];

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
    return <div className="grid min-h-screen place-items-center text-[13px] text-dim">불러오는 중…</div>;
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
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {CHAIN_ENABLED ? (
              <a href={addressUrl(ESCROW_ADDRESS)} target="_blank" rel="noreferrer">
                <Tag tone="chain">{shortHash(ESCROW_ADDRESS)} ↗</Tag>
              </a>
            ) : null}
            <div className="hidden text-right sm:block">
              <div className="text-[12px] font-medium text-fg">{brand.brandName}</div>
              <div className="text-[11px] text-dim">{brand.email}</div>
            </div>
            {/* 반복 시연용 — 승인·지급을 한 번 누르면 되돌릴 방법이 없다 (UX.md §3.4) */}
            {state.campaigns.some((c) => c.id === "cmp_seed") ? (
              <Button size="sm" variant="ghost" onClick={() => dispatch({type: "SEED"})}>
                데모 리셋
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => dispatch({type: "SIGN_OUT"})}>
              로그아웃
            </Button>
          </div>
        </div>

        {/*
          좁은 화면 내비.
          한 줄에 다 넣으면 로고와 버튼이 서로 밀어낸다. 두 번째 줄로 내리고
          가로 스크롤을 허용한다. 이게 없으면 640px 아래에서 정산·설정으로
          갈 방법이 아예 없다 — 인플루언서 쪽엔 하단 탭이 있는데 여기만 빠져 있었다.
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
                {item.label}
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
