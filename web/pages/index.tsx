import Link from "next/link";
import Header, {Logo} from "@/components/Header";
import CampaignGrid from "@/components/landing/CampaignGrid";
import HowItWorks from "@/components/landing/HowItWorks";
import {Button, cx} from "@/components/ui";
import {GIWA_SEPOLIA} from "@/lib/chain";
import {CAMPAIGNS, totalLocked, totalSeats} from "@/lib/landing/campaigns";
import {won} from "@/lib/demo/store";

/**
 * 메인 랜딩 — 캠페인이 주인공이다.
 *
 * 설득문은 역할별 페이지로 보낸다(/influencer, /brand). 첫 화면은
 * "지금 참여할 수 있는 게 있는지"에 답한다. 그게 이 제품의 유동성 증거다.
 */

function Section({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={cx("mx-auto max-w-6xl px-6 py-20 md:py-28", className)}>
      {children}
    </section>
  );
}

function H2({children}: {children: React.ReactNode}) {
  return <h2 className="display max-w-3xl text-[26px] text-fg md:text-[38px]">{children}</h2>;
}

/* ─────────────────────────────── 히어로 ─────────────────────────────── */

function Hero() {
  const locked = totalLocked();
  const seats = totalSeats();

  return (
    <div className="tide-bg relative overflow-hidden">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-6xl px-6 pt-10 pb-8 md:pt-12 md:pb-10">
        {/* 화면에는 안 보이지만 문서에는 남긴다 — h1 없는 페이지가 되지 않게 */}
        <h1 className="sr-only">
          Naru · 돈이 먼저 잠긴 캠페인만 모았습니다
        </h1>

        {/* 설명문 없이 유동성 숫자부터 보여준다 — 지금 참여할 게 있는지가 먼저다 */}
        <dl className="flex flex-wrap gap-x-12 gap-y-6">
          <div>
            <dt className="text-[14px] text-dim">예치된 광고 예산</dt>
            <dd className="tnum display mt-1.5 text-[38px] font-extrabold text-fg md:text-[48px]">
              {won(locked)}
            </dd>
          </div>
          <div>
            <dt className="text-[14px] text-dim">모집 중</dt>
            <dd className="tnum display mt-1.5 text-[38px] font-extrabold text-fg md:text-[48px]">
              {CAMPAIGNS.length}
              <span className="text-[22px] font-semibold text-muted">건</span>
            </dd>
          </div>
          <div>
            <dt className="text-[14px] text-dim">남은 자리</dt>
            <dd className="tnum display mt-1.5 text-[38px] font-extrabold text-fg md:text-[48px]">
              {seats}
              <span className="text-[22px] font-semibold text-muted">명</span>
            </dd>
          </div>
        </dl>

      </div>
    </div>
  );
}

/* ────────────────────────── 캠페인 (본문) ────────────────────────── */

function Campaigns() {
  return (
    <Section id="campaigns" className="pt-8 pb-16 md:pt-10 md:pb-20">
      <CampaignGrid />
    </Section>
  );
}

/* ────────────────────────── 무엇을 하는 곳인가 ────────────────────────── */

/** 금고 — 가운데 칸은 이름을 쓰지 않고 "돈이 잠겨 있다"만 보여준다 */
function VaultIcon({className}: {className?: string}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role="img"
      aria-label="금고"
    >
      <rect x="2.75" y="4.25" width="18.5" height="15.5" rx="2.5" />
      <circle cx="10.5" cy="12" r="3.75" />
      <path d="M10.5 12 12.9 9.6" />
      <path d="M17.3 10.2v3.6" />
    </svg>
  );
}

/**
 * 우리 장점을 말하지 않는다. 양쪽이 각자 무엇을 하는 자리인지만 알려준다.
 * 처음 들어온 사람이 "광고를 주고받는 곳"이라고 이해하면 이 섹션은 성공이다.
 */
const SIDES = [
  {
    role: "광고주",
    sub: "맡기는 쪽",
    items: ["캠페인을 열고 조건을 정합니다", "예산을 미리 맡깁니다", "올라온 성과를 봅니다"],
    href: "/brand",
    cta: "광고주 안내",
  },
  {
    role: "인플루언서",
    sub: "받는 쪽",
    items: ["조건을 보고 수락합니다", "콘텐츠를 올립니다", "정산을 받습니다"],
    href: "/influencer",
    cta: "인플루언서 안내",
  },
];

function SideCard({s}: {s: (typeof SIDES)[number]}) {
  return (
    <div className="plate flex h-full flex-col p-6">
      <p className="text-[12px] text-dim">{s.sub}</p>
      <p className="mt-1 text-[20px] font-bold text-fg">{s.role}</p>

      <ul className="mt-6 space-y-2.5">
        {s.items.map((it) => (
          <li key={it} className="text-[14px] leading-snug text-muted">
            {it}
          </li>
        ))}
      </ul>

      <div className="flex-1" />
      <Link
        href={s.href}
        className="mt-6 text-[14px] font-bold text-tide transition-opacity hover:opacity-70"
      >
        {s.cta} →
      </Link>
    </div>
  );
}

function WhatItIs() {
  return (
    <Section id="how-it-works" className="pt-4 md:pt-6">
      <H2>
        <span className="text-tide">나루</span>, 돈과 콘텐츠가 오가는 곳
      </H2>
      <p className="mt-6 max-w-2xl text-[16px] leading-[1.7] text-muted md:text-[19px]">
        KPI가 확인되면 컨트랙트가 바로 정산합니다. 정산 걱정은 접고 캠페인과 콘텐츠에만 집중하세요.
      </p>

      {/* 가운데는 금고 하나. 돈이 양쪽 사이에 잠겨 있다는 것만 보여준다 */}
      <div className="mt-12 grid items-center gap-8 md:grid-cols-[1fr_auto_1fr] md:gap-10">
        <SideCard s={SIDES[0]} />

        <div className="flex justify-center" aria-hidden>
          <VaultIcon className="size-16 text-tide md:size-20" />
        </div>

        <SideCard s={SIDES[1]} />
      </div>
    </Section>
  );
}

/* ────────────────────────────── 3단계 ────────────────────────────── */

function Steps() {
  return (
    <Section id="how">
      <H2>수락부터 지급까지 3단계.</H2>
      <HowItWorks />
    </Section>
  );
}

/* ──────────────────────────── 닫는 CTA ──────────────────────────── */

function Start() {
  return (
    <Section id="start" className="pt-0 md:pt-0">
      <div className="border-t border-line-soft pt-14">
        <p className="text-[18px] leading-snug font-bold text-fg md:text-[22px]">
          어느 쪽이든 캠페인 한 건으로 시작합니다.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link href="/signup">
            <Button size="lg">광고주로 캠페인 만들기</Button>
          </Link>
          <Link href="/demo">
            <Button size="lg" variant="outline">
              예시 계정으로 둘러보기
            </Button>
          </Link>
        </div>
      </div>
    </Section>
  );
}

/* ─────────────────────────────── 푸터 ─────────────────────────────── */

function Footer() {
  return (
    <footer className="border-t border-line-soft">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-4 px-6 py-12">
        <Logo />
        <p className="text-[12px] text-dim">GIWA GASOK 2차 지원 · 2026-07</p>
        <div className="ml-auto flex gap-6 text-[13px]">
          <Link href="/influencer" className="text-muted hover:text-tide">
            인플루언서
          </Link>
          <Link href="/brand" className="text-muted hover:text-tide">
            광고주
          </Link>
          <Link href="/demo" className="text-muted hover:text-tide">
            데모
          </Link>
          <a
            href={GIWA_SEPOLIA.explorer}
            target="_blank"
            rel="noreferrer"
            className="text-muted hover:text-tide"
          >
            Explorer ↗
          </a>
        </div>
      </div>
    </footer>
  );
}

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Campaigns />
        <WhatItIs />
        <Steps />
        <Start />
      </main>
      <Footer />
    </>
  );
}
