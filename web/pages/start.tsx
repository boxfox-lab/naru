import Head from "next/head";
import Link from "next/link";
import {Logo} from "@/components/Header";
import {cx} from "@/components/ui";
import {useT} from "@/lib/i18n";

/**
 * 시작하기 — 어느 쪽으로 들어올지 고르는 자리.
 *
 * 헤더의 `시작하기`가 여기로 온다. 지갑을 바로 띄우지 않는 이유는 연결한 다음이
 * 양쪽에서 다르기 때문이다. 크리에이터는 서명 한 번으로 로그인하고, 광고주는
 * 그 지갑으로 예치까지 서명한다. 무엇에 쓰는 지갑인지 말하기 전에 지갑 창부터
 * 띄우면, 취소한 사람은 왜 물었는지 모른 채로 남는다.
 *
 * 둘러보기(`/tour`)는 여기 카드와 나란히 두지 않는다 — 그건 표본 데이터로 화면만
 * 보는 길이라, 실제로 들어오는 두 길과 무게가 다르다. 아래에 한 줄로 둔다.
 */

/** 주소와 사전 키만 여기 둔다. 순서가 곧 화면 순서다 */
const ROLES = [
  {href: "/me/login", key: "creator"},
  {href: "/signup", key: "advertiser"},
] as const;

export default function StartPage() {
  const st = useT().landing.misc.start;
  return (
    <>
      <Head>
        <title>{st.pageTitle}</title>
        <meta name="description" content={st.pageDescription} />
      </Head>

      <div className="tide-bg grid min-h-screen place-items-center px-5 py-12">
        <div className="w-full max-w-[680px]">
          <Link href="/" className="mb-8 inline-block">
            <Logo />
          </Link>

          <h1 className="text-[28px] leading-tight font-bold tracking-tight">{st.title}</h1>
          <p className="mt-3 text-[14px] leading-relaxed text-muted">{st.lead}</p>

          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            {ROLES.map((r) => (
              <Link
                key={r.href}
                href={r.href}
                className={cx(
                  "card group flex flex-col p-6 transition-colors",
                  "hover:border-fg/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tide",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[18px] font-bold tracking-tight text-fg">
                    {st[r.key].label}
                  </span>
                  <span className="text-[15px] text-dim transition-transform group-hover:translate-x-0.5">
                    →
                  </span>
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{st[r.key].lead}</p>

                <ul className="mt-5 space-y-2 border-t border-line pt-4 text-[12px] leading-relaxed text-dim">
                  {st[r.key].points.map((p) => (
                    <li key={p} className="flex gap-1.5">
                      <span aria-hidden>·</span>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </Link>
            ))}
          </div>

          <p className="mt-8 text-center text-[12px] leading-relaxed text-dim">
            {st.peekPrefix}
            <Link href="/tour" className="font-medium text-muted underline underline-offset-2">
              {st.peekLink}
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
