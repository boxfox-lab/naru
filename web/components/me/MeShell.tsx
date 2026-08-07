import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect} from "react";
import {cx} from "../ui";
import {currentSession} from "@/lib/identity/creatorSession";
import {useApp, useMe, won} from "@/lib/core/store";
import {useT} from "@/lib/i18n";
import LocaleSwitch from "../LocaleSwitch";

/**
 * 크리에이터 전용 레이아웃.
 *
 * 대부분 텔레그램 인앱 브라우저로 들어온다. 그래서 모바일이 기본이고,
 * 넓은 화면은 그 위에 얹는다 (반대로 하면 폭 380px에서 다 깨진다).
 * 하단 탭은 엄지로 닿는 자리에 고정하고, iOS 홈 인디케이터를 피해 여백을 준다.
 *
 * 폭은 모든 화면이 같은 값(max-w-5xl)을 쓴다. **한 화면만 넓히면 안 된다** —
 * 목록만 넓혀 봤더니 페이지를 옮길 때마다 로고와 탭이 좌우로 튀어서 다른
 * 사이트처럼 보였다. 넓히려면 헤더·본문·하단 탭을 같이 넓힌다.
 *
 * 3xl(768px)에서 5xl(1024px)로 올렸다. 광고 상세가 좌우 2열이 되면서 열마다
 * 356px밖에 안 남아 금액이 두 줄로 접혔다. 2열이 더 필요하면 이 폭 안에서
 * grid로 나눈다.
 */

interface Tab {
  href: string;
  /** 이름은 사전에 있다 (`t.me.shared.tabs`) */
  key: "home" | "find" | "earnings" | "profile";
  icon: React.ReactNode;
  exact?: boolean;
}

const S = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const TABS: Tab[] = [
  {
    href: "/me",
    key: "home",
    exact: true,
    icon: (
      <svg viewBox="0 0 20 20" className="size-[21px]" {...S}>
        <path d="M3 7.5 10 2.5l7 5V16a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 16z" />
        <path d="M7.5 17.5v-6h5v6" />
      </svg>
    ),
  },
  {
    href: "/me/find",
    key: "find",
    icon: (
      <svg viewBox="0 0 20 20" className="size-[21px]" {...S}>
        <circle cx="9" cy="9" r="5.5" />
        <path d="m13.5 13.5 3.5 3.5" />
      </svg>
    ),
  },
  {
    href: "/me/earnings",
    key: "earnings",
    icon: (
      <svg viewBox="0 0 20 20" className="size-[21px]" {...S}>
        <rect x="2.5" y="5" width="15" height="11" rx="2" />
        <path d="M2.5 9h15" />
      </svg>
    ),
  },
  {
    href: "/me/profile",
    key: "profile",
    icon: (
      <svg viewBox="0 0 20 20" className="size-[21px]" {...S}>
        <circle cx="10" cy="7" r="3.2" />
        <path d="M4 17c0-3 2.7-4.8 6-4.8s6 1.8 6 4.8" />
      </svg>
    ),
  },
];

export default function MeShell({
  children,
  title,
  back,
}: {
  children: React.ReactNode;
  title?: string;
  back?: {href: string; label: string};
}) {
  const T = useT();
  const {state, ready, dispatch} = useApp();
  const {me, balance} = useMe();
  const router = useRouter();

  useEffect(() => {
    if (ready && !state.session) void router.replace("/me/login");
  }, [ready, state.session, router]);

  /*
   * 서버가 아는 X 인증을 프로필로 가져온다.
   *
   * 참여 자격 판정은 프로필의 `followers`를 본다. 지갑 로그인으로 만든 프로필은
   * 0으로 시작하므로, 서버가 읽어 둔 값을 가져오지 않으면 조건을 채운 사람에게도
   * 광고가 잠긴다.
   *
   * ⚠️ 이걸 `/me/profile`에만 두면 안 된다 — 로그인하고 바로 `광고 찾기`로 가는
   * 사람은 내 기록을 열지 않아서 영영 0으로 남는다. 모든 `/me` 화면이 이 셸을
   * 지나므로 여기서 한 번 맞춘다.
   */
  useEffect(() => {
    if (!ready || !me) return;
    void currentSession().then((s) => {
      if (!s?.xHandle) return;
      const handle = s.xHandle.replace(/^@/, "");
      const followers = s.followers ?? null;
      /* 같은 값이면 건드리지 않는다. 매 화면 이동마다 상태를 갈아 쓰지 않게 */
      if (me.xHandle === handle && (followers === null || me.followers === followers)) return;
      dispatch({type: "LINK_X", handle, followers});
    });
  }, [ready, me, dispatch]);

  /*
   * 서버 세션이 끊겼으면 다시 로그인시킨다.
   *
   * 화면 로그인은 브라우저 저장소에 남지만 서버 쿠키는 만료되거나(2주),
   * `SESSION_SECRET`이 없는 배포에서는 재시작 때 풀린다. 그러면 화면은 로그인한
   * 것처럼 보이는데 정산 단계에서 401을 맞는다. 조용히 되살릴 방법은 없다 —
   * 세션은 서명으로만 나오기 때문이다. 그래서 로그인 화면으로 돌려보낸다.
   */
  useEffect(() => {
    if (!ready || !state.session) return;
    void currentSession().then((s) => {
      if (!s) {
        dispatch({type: "SIGN_OUT"});
        void router.replace("/me/login");
      }
    });
  }, [ready, state.session, dispatch, router]);

  if (!ready || !me) {
    return (
      <div className="grid min-h-screen place-items-center text-[13px] text-dim">
        {T.common.loading}
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-5">
          <Link href="/me" className="text-[15px] font-bold tracking-tight">
            NARU
          </Link>

          {/* 넓은 화면에서는 하단 탭 대신 여기로 올린다 */}
          <nav className="ml-2 hidden items-center gap-1 sm:flex">
            {TABS.map((t) => {
              const on = t.exact ? router.pathname === t.href : router.pathname.startsWith(t.href);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className={cx(
                    "rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                    on ? "bg-fg/6 text-fg" : "text-muted hover:text-fg",
                  )}
                >
                  {T.me.shared.tabs[t.key]}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <LocaleSwitch />
            {/* 표본 데이터 초기화는 `/me/profile` 계정 칸으로 내렸다 — 헤더에 두면
                모든 화면 맨 위에 시연 도구가 붙어 있는 앱이 된다 (UX.md §3.4) */}

            {/* 홈에서는 큰 숫자가 바로 아래 있다. 같은 금액을 두 번 쓰지 않는다 */}
            {router.pathname === "/me" ? null : (
              <Link href="/me/earnings" className="text-right">
                <div className="text-[10px] text-dim">{T.me.shared.balanceLabel}</div>
                <div className="tnum text-[14px] leading-tight font-bold text-tide">
                  {won(balance)}
                </div>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pt-5 pb-[calc(76px+env(safe-area-inset-bottom))] sm:pb-12">
        {back ? (
          <Link href={back.href} className="mb-3 inline-block text-[13px] text-muted hover:text-tide">
            ← {back.label}
          </Link>
        ) : null}
        {title ? <h1 className="mb-5 text-[24px] font-bold tracking-tight">{title}</h1> : null}
        {children}
      </main>

      {/* 하단 탭 — 엄지가 닿는 자리 */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden">
        <div className="mx-auto flex max-w-5xl">
          {TABS.map((t) => {
            const on = t.exact ? router.pathname === t.href : router.pathname.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={cx(
                  "flex flex-1 flex-col items-center gap-1 py-2.5 transition-colors",
                  on ? "text-tide" : "text-dim",
                )}
              >
                {t.icon}
                <span className="text-[10px] font-medium">{T.me.shared.tabs[t.key]}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
