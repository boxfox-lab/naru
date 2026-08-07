/**
 * 로그인 · 가입 화면 공용 조각.
 *
 * 광고주(`/signup`)와 크리에이터(`/me/login`)는 **같은 틀에 다른 내용**을 넣는다.
 * 틀을 여기 모아 두는 이유는 두 화면이 따로 흘러가지 않게 하려는 것이다 —
 * 예전에 광고주 화면에 크리에이터용 문구("크리에이터는 수수료 없이 참여합니다")가
 * 섞여 있었다. 가입하는 사람에게 남의 혜택을 읽히는 화면이었다.
 *
 * 두 화면 다 **지갑 하나로만 들어온다.** SSO 자리를 비활성 버튼으로 잡아 두던
 * 것(`SsoPending`)은 걷어냈다 (2026-08-07) — 어느 화면도 그리지 않은 지 오래고,
 * 못 쓰는 버튼을 남겨 두면 "곧 열립니다" 가 화면에 없는데 사전에만 남는다.
 */

import React from "react";
import Link from "next/link";
import {Logo} from "@/components/Header";
import {Card} from "@/components/ui";

/**
 * 지갑이 없는 브라우저에서 보는 것.
 *
 * 크리에이터 대부분이 텔레그램 링크를 타고 들어오는데 인앱 브라우저에는 주입된
 * 지갑이 없다. 전에는 눌리지 않는 버튼에 `브라우저 지갑을 찾을 수 없습니다` 만
 * 떠서, 할 수 있는 게 아무것도 없는 화면이었다 (2026-08-07).
 *
 * 여기서 실제로 도움이 되는 건 **주소를 지갑이 있는 브라우저로 옮기는 것**이다.
 * 그래서 복사 버튼을 준다. `navigator.share` 가 있으면 그걸 먼저 쓴다 — 모바일에서는
 * 복사보다 공유가 한 단계 짧다.
 */
export function NoWallet({
  title,
  body,
  copyLabel,
  copiedLabel,
}: {
  title: string;
  body: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) return await navigator.share({url});
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      /* 취소했거나 클립보드가 막혀 있다. 주소창에서 직접 복사하면 된다 */
    }
  };

  return (
    <div className="rounded-xl border border-lantern/30 bg-lantern/6 p-4">
      <p className="text-[13px] font-semibold text-lantern">{title}</p>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{body}</p>
      <button
        type="button"
        onClick={share}
        className="mt-3 h-10 w-full rounded-full border border-lantern/40 text-[13px] font-semibold text-lantern transition-colors hover:bg-lantern/10"
      >
        {copied ? copiedLabel : copyLabel}
      </button>
    </div>
  );
}

/**
 * 카드 아래 확인 문구. **읽는 사람 본인에게 해당하는 것만** 적는다.
 * 상대편 혜택은 여기가 아니라 랜딩(`/brand`, `/influencer`)에서 말한다.
 */
export function AuthPoints({items}: {items: React.ReactNode[]}) {
  return (
    <ul className="mt-6 space-y-2 text-[12px] leading-relaxed text-dim">
      {items.map((item, i) => (
        <li key={i} className="flex gap-1.5">
          <span aria-hidden>✓</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** 두 화면이 쓰는 뼈대. 로고 → 제목 → 설명 → 카드 → 확인 문구 → 다른 쪽으로 가는 길 */
export function AuthLayout({
  title,
  lead,
  points,
  children,
  footer,
}: {
  title: string;
  lead: React.ReactNode;
  points: React.ReactNode[];
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="tide-bg grid min-h-screen place-items-center px-5 py-12">
      <div className="w-full max-w-[420px]">
        <Link href="/" className="mb-8 inline-block">
          <Logo />
        </Link>

        <h1 className="text-[28px] leading-tight font-bold tracking-tight">{title}</h1>
        <p className="mt-3 text-[14px] leading-relaxed text-muted">{lead}</p>

        <Card className="mt-7 p-6">{children}</Card>

        <AuthPoints items={points} />

        <p className="mt-8 text-center text-[12px] leading-relaxed text-dim">{footer}</p>
      </div>
    </div>
  );
}
