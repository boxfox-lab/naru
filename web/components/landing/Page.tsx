import React from "react";
import Link from "next/link";
import {Logo} from "@/components/Header";
import {cx} from "@/components/ui";
import {useT} from "@/lib/i18n";

/**
 * 랜딩 세 장(`/` · `/brand` · `/influencer`)이 나눠 쓰는 레이아웃 조각.
 *
 * 전에는 세 페이지가 각자 `Section`·`Label`·`H2`·`Lead`·`Footer` 를 정의하고 있었다.
 * 구조는 같은데 값이 갈렸다 — 폭이 `5xl`/`6xl` 로, 여백이 `py-24 md:py-36`/`py-20
 * md:py-28` 로, 제목이 38/44/46px 로. `scroll-mt-20` 은 그게 필요한 한 벌에만 들어가
 * 있었다.
 *
 * 갈릴 수 있는 건 prop 으로 남기고 나머지는 하나로 묶는다. 페이지마다 폭과 여백이
 * 다른 건 의도였을 수 있어서 지우지 않았다.
 */

const WIDTH = {
  /** 메인 · 크리에이터 랜딩 */
  wide: "max-w-6xl",
  /** 광고주 랜딩 — 읽을 글이 길어서 한 단 좁다 */
  narrow: "max-w-5xl",
};

/* 빌드 시점에 고정한다. new Date() 를 쓰면 SSR/CSR 이 갈려 하이드레이션이 깨진다 */
const COPYRIGHT_YEAR = 2026;

const SPACE = {
  normal: "py-20 md:py-28",
  roomy: "py-24 md:py-36",
};

export interface SectionProps {
  id?: string;
  width?: keyof typeof WIDTH;
  space?: keyof typeof SPACE;
  className?: string;
  children: React.ReactNode;
}

export function Section({id, width = "wide", space = "normal", className, children}: SectionProps) {
  return (
    /*
     * 헤더가 sticky다. `scroll-mt` 가 없으면 앵커로 뛴 자리의 제목이 헤더 밑에 깔린다.
     * 전에는 앵커를 쓰는 한 페이지에만 들어 있었다 — 나머지 두 곳에 앵커가 생기면
     * 같은 데서 또 막힌다. 세 장이 한 벌을 쓰는 지금은 그 일이 안 생긴다.
     */
    <section id={id} className={cx("mx-auto scroll-mt-20 px-6", WIDTH[width], SPACE[space], className)}>
      {children}
    </section>
  );
}

export function Label({children}: {children: React.ReactNode}) {
  return (
    <div className="mb-5 text-[12px] font-semibold tracking-[0.14em] text-tide uppercase">
      {children}
    </div>
  );
}

const H2_SIZE = {
  /** 절 제목 */
  section: "text-[30px] md:text-[44px]",
  /** 메인 랜딩 — 캠페인 목록이 주인공이라 제목이 한 단 작다 */
  compact: "text-[26px] md:text-[38px]",
};

export interface H2Props {
  size?: keyof typeof H2_SIZE;
  children: React.ReactNode;
}

export function H2({size = "section", children}: H2Props) {
  return <h2 className={cx("display max-w-3xl text-fg", H2_SIZE[size])}>{children}</h2>;
}

export function Lead({children}: {children: React.ReactNode}) {
  return (
    <p className="mt-6 max-w-2xl text-[16px] leading-[1.7] text-muted md:text-[19px]">{children}</p>
  );
}

/* ─────────────────────────────── 푸터 ─────────────────────────────── */

export interface FooterLink {
  href: string;
  label: string;
  /** 새 탭으로 연다. 라벨 뒤에 ↗ 가 붙는다 */
  external?: boolean;
}

/**
 * 소셜 채널. 페이지가 아니라 회사에 붙는 것이라 `links` 로 받지 않는다 —
 * 페이지마다 넘기게 하면 한 곳에서 빠져도 아무도 모른다.
 *
 * 라벨은 번역하지 않는다 (상호).
 */
const SOCIALS: FooterLink[] = [
  {href: "https://x.com/narupay_com", label: "X", external: true},
  {href: "https://t.me/+v7UsTRF2viczYmY1", label: "Telegram", external: true},
];

/**
 * 페이지마다 나가는 곳이 다르다 — 그래서 링크를 받는다.
 * 폭은 그 페이지의 `Section` 과 맞춘다. 어긋나면 본문과 푸터의 왼쪽 끝이 안 맞는다.
 */
export function Footer({
  width = "wide",
  note,
  links,
}: {
  width?: keyof typeof WIDTH;
  /** 왼쪽에 붙는 한 줄 (지원 이력 등). 없으면 안 그린다 */
  note?: string;
  links: FooterLink[];
}) {
  const b = useT().common.business;

  return (
    <footer className="border-t border-line-soft">
      <div className={cx("mx-auto px-6 py-12", WIDTH[width])}>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <Logo />
          {note ? <p className="text-[12px] text-dim">{note}</p> : null}
          <div className="ml-auto flex gap-6 text-[13px]">
            {[...links, ...SOCIALS].map((l) =>
              l.external ? (
                <a
                  key={l.href}
                  href={l.href}
                  target="_blank"
                  rel="noreferrer"
                  className="text-muted hover:text-tide"
                >
                  {l.label} ↗
                </a>
              ) : (
                <Link key={l.href} href={l.href} className="text-muted hover:text-tide">
                  {l.label}
                </Link>
              ),
            )}
          </div>
        </div>

        {/*
         * 사업자 정보. NARU 를 누가 만들고 운영하는지 페이지에서 확인할 수 있어야 한다.
         * 회사를 특정하지 못해 외부 심사에서 막힌 적이 있어서 넣었다.
         */}
        <div className="mt-8 border-t border-line-soft pt-6 text-[12px] leading-[1.8] text-dim">
          <p>
            {/* 법인명 자체를 본진으로 링크한다 — 아래 도메인 링크보다 앵커
                텍스트("주식회사 컴파운딩")가 엔티티 신호로 훨씬 강하다. */}
            <a
              href="https://compounding.co.kr"
              target="_blank"
              rel="noreferrer"
              className="text-muted hover:text-tide"
            >
              {b.company}
            </a>
            <span className="mx-2 text-line-soft">|</span>
            {b.registration}
          </p>
          <p>{b.address}</p>
          <p>
            <a href={`mailto:${b.email}`} className="hover:text-tide">
              {b.email}
            </a>
            <span className="mx-2 text-line-soft">|</span>
            <a
              href={`https://${b.site}`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-tide"
            >
              {b.site} ↗
            </a>
          </p>
          <p className="mt-2">{b.copyright(COPYRIGHT_YEAR)}</p>
        </div>
      </div>
    </footer>
  );
}
