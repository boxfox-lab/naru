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
          NARU · 돈이 먼저 묶인 캠페인만 모았습니다
        </h1>

        {/* 설명문 없이 유동성 숫자부터 보여준다 — 지금 참여할 게 있는지가 먼저다 */}
        <dl className="flex flex-wrap gap-x-12 gap-y-6">
          <div>
            <dt className="text-[14px] text-dim">모집 중인 광고 예산</dt>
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

/** 금고 — 옆에 금액과 라벨이 붙으므로 그림 자체는 읽어주지 않는다 */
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
      aria-hidden
    >
      <rect x="2.75" y="4.25" width="18.5" height="15.5" rx="2.5" />
      <circle cx="10.5" cy="12" r="3.75" />
      <path d="M10.5 12 12.9 9.6" />
      <path d="M17.3 10.2v3.6" />
    </svg>
  );
}

/**
 * 우리 장점을 말하지 않는다. 양쪽에 누가 서 있는지를 얼굴과 마크로 보여준다.
 * 처음 들어온 사람이 "광고를 주고받는 곳"이라고 이해하면 이 섹션은 성공이다.
 *
 * 원은 나열하지 않고 흩뿌린다. 서로 다른 주기로 떠서 물 위에 뜬 것처럼 보이게 한다.
 * 좌표는 컨테이너 대비 %라 폭이 줄어도 배치가 유지된다.
 */
interface Orb {
  /** kind가 "letter"면 비운다 */
  src?: string;
  alt: string;
  /**
   * 브랜드 마크는 흰 원 안에 여백을 두고, 얼굴/픽셀아트는 원을 꽉 채운다.
   * "word"는 워드마크 원 — 로고 이미지가 없는 브랜드에 쓴다.
   * 색을 채우지 않는다. BitBake처럼 흰 원에 이름만 얹어야 다른 원들과 한 벌로 보인다.
   * 실존 기업 로고를 광고주 자리에 두면 그 회사가 우리 고객인 것처럼 읽힌다.
   * 여기 브랜드는 전부 우리가 지어낸 것이고, 시드(`lib/demo/seed.ts`)에도 같은 이름으로 있다.
   */
  kind: "mark" | "face" | "pixel" | "word";
  /** 워드마크에 넣을 짧은 이름. 없으면 alt를 쓴다 */
  word?: string;
  size: number;
  x: string;
  y: string;
  delay: string;
  dur: string;
}

interface Side {
  role: string;
  /** 실제 제휴가 아님을 밝히는 라벨 (UX.md §8) */
  note?: string;
  line: string;
  href: string;
  cta: string;
  orbs: Orb[];
}

const SIDES: Side[] = [
  {
    role: "광고주",
    line: "예산을 미리 맡기고, 올라온 성과만 봅니다.",
    href: "/brand",
    cta: "광고주 안내",
    orbs: [
      // 가장 큰 원을 금고 쪽(오른쪽)에 붙여 시선이 가운데로 흐르게 한다
      {
        alt: "SEOUL LOOP",
        kind: "word",
        word: "SEOUL LOOP",
        size: 104,
        x: "38%",
        y: "0%",
        delay: "0s",
        dur: "5.2s",
      },
      {
        src: "/brands/bitbake.webp",
        alt: "BitBake",
        kind: "mark",
        size: 76,
        x: "2%",
        y: "26%",
        delay: "-1.7s",
        dur: "6.1s",
      },
      {
        alt: "연남 로스터리",
        kind: "word",
        word: "연남 로스터리",
        size: 68,
        x: "62%",
        y: "40%",
        delay: "-3.4s",
        dur: "4.6s",
      },
      {
        src: "/brands/mulgyeol.webp",
        alt: "물결 MULGYEOL",
        kind: "mark",
        size: 56,
        x: "24%",
        y: "58%",
        delay: "-2.2s",
        dur: "5.8s",
      },
      {
        src: "/brands/deulnyeok.webp",
        alt: "들녘 비건",
        kind: "mark",
        size: 48,
        x: "66%",
        y: "76%",
        delay: "-4.6s",
        dur: "6.6s",
      },
    ],
  },
  {
    role: "인플루언서",
    line: "조건을 보고 수락하고, 올린 만큼 정산받습니다.",
    href: "/influencer",
    cta: "인플루언서 안내",
    orbs: [
      // 좌우 대칭 — 큰 원을 금고 쪽(왼쪽)에 붙인다
      {
        src: "/people/kr.webp",
        alt: "국내 라이프스타일 크리에이터",
        kind: "face",
        size: 104,
        x: "12%",
        y: "0%",
        delay: "-0.8s",
        dur: "5.6s",
      },
      {
        src: "/people/web3.webp",
        alt: "Web3 KOL",
        kind: "face",
        size: 76,
        x: "68%",
        y: "26%",
        delay: "-2.6s",
        dur: "4.9s",
      },
      {
        src: "/people/degen.webp",
        alt: "디젠 PFP",
        kind: "face",
        size: 68,
        x: "2%",
        y: "40%",
        delay: "-4.1s",
        dur: "6.3s",
      },
      {
        src: "/people/trader.webp",
        alt: "크립토 트레이더",
        kind: "face",
        size: 56,
        x: "52%",
        y: "58%",
        delay: "-1.3s",
        dur: "5.4s",
      },
      {
        src: "/people/punk.webp",
        alt: "CryptoPunk PFP",
        kind: "pixel",
        size: 60,
        x: "16%",
        y: "74%",
        delay: "-3.8s",
        dur: "6.9s",
      },
    ],
  },
];

function OrbCluster({side, align}: {side: Side; align: "left" | "right"}) {
  return (
    <div className={align === "right" ? "text-right" : ""}>
      <div className="relative h-[300px]">
        {side.orbs.map((o) => (
          <div
            key={o.alt}
            className="bob orb absolute overflow-hidden"
            style={{
              left: o.x,
              top: o.y,
              width: o.size,
              height: o.size,
              animationDelay: o.delay,
              animationDuration: o.dur,
            }}
          >
            {o.kind === "word" ? (
              /* 흰 원 안에 이름만. 마크 로고와 같은 여백(p-[22%])을 써서 크기감을 맞춘다 */
              <span
                className="grid size-full place-items-center px-[11%] text-center leading-[1.15] font-bold tracking-tight text-fg"
                style={{fontSize: Math.round(o.size * 0.19)}}
                aria-label={o.alt}
              >
                {o.word ?? o.alt}
              </span>
            ) : (
            <img
              src={o.src}
              alt={o.alt}
              width={o.size}
              height={o.size}
              loading="lazy"
              decoding="async"
              className={cx(
                "size-full",
                o.kind === "mark" ? "object-contain p-[22%]" : "object-cover",
                // 픽셀아트는 브라우저 보간을 끄지 않으면 흐려진다
                o.kind === "pixel" && "[image-rendering:pixelated]",
              )}
            />
            )}
          </div>
        ))}
      </div>

      <p className="text-[20px] font-bold text-fg">
        {side.role}
        {side.note && (
          <span className="ml-2 align-middle text-[11px] font-semibold text-dim">
            {side.note}
          </span>
        )}
      </p>
      <p className="mt-2 text-[14px] leading-snug text-muted">{side.line}</p>
      <Link
        href={side.href}
        className="mt-4 inline-block text-[14px] font-bold text-tide transition-opacity hover:opacity-70"
      >
        {side.cta} →
      </Link>
    </div>
  );
}

function WhatItIs() {
  const locked = totalLocked();

  return (
    <Section id="how-it-works" className="pt-4 md:pt-6">
      <H2>
        <span className="text-tide">나루</span>, 돈과 콘텐츠가 오가는 곳
      </H2>
      <p className="mt-6 max-w-2xl text-[16px] leading-[1.7] text-muted md:text-[19px]">
        KPI가 확인되면 컨트랙트가 바로 정산합니다. 정산 걱정은 접고 캠페인과 콘텐츠에만 집중하세요.
      </p>

      {/*
       * 가운데 금고에 이 광고들의 예산 합계를 박는다.
       * "지금 잠겨 있다"고는 쓰지 않는다 — 컨트랙트 배포 전에는 실제로 잠긴 돈이 없다.
       * 양쪽 카드와 선으로 이어서 "이 돈이 둘 사이에 있다"를 레이아웃으로 말한다.
       */}
      <div className="mt-10 grid items-center gap-0 md:grid-cols-[1fr_auto_1fr]">
        <OrbCluster side={SIDES[0]} align="left" />

        <div className="flex flex-col items-center py-8 md:py-0">
          <span className="flow h-16 w-[3px] md:hidden" aria-hidden />

          <div className="flex items-center">
            <span className="flow hidden md:block md:h-[3px] md:w-28" aria-hidden />

            <div className="plate w-[184px] shrink-0 px-5 py-5 text-center">
              <VaultIcon className="mx-auto size-6 text-tide" />
              <p className="mt-3 text-[12px] text-dim">모집 중인 광고 예산</p>
              <p className="tnum display mt-1 text-[19px] font-extrabold text-fg">{won(locked)}</p>
            </div>

            <span className="flow hidden md:block md:h-[3px] md:w-28" aria-hidden />
          </div>

          <span className="flow h-16 w-[3px] md:hidden" aria-hidden />
        </div>

        <OrbCluster side={SIDES[1]} align="right" />
      </div>

      <p className="mt-6 text-center text-[13px] leading-[1.7] text-dim">
        조건을 채운 만큼만 인플루언서에게 나가고, 못 채운 만큼은 광고주에게 돌아옵니다.
      </p>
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

        {/*
         * 페이지 내내 양쪽이 대등했으니 마지막 진입로도 둘이어야 한다.
         * "어느 쪽이든"이라 해놓고 광고주 버튼만 있으면 말과 화면이 어긋난다.
         * 인플루언서 가입은 아직 없어서 안내 페이지로 보낸다.
         */}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link href="/signup">
            <Button size="lg">광고주로 캠페인 열기</Button>
          </Link>
          <Link href="/influencer">
            <Button size="lg" variant="outline">
              인플루언서로 참여하기
            </Button>
          </Link>
        </div>

        {/* 데모는 결정이 아니라 확인이다. 버튼에서 빼고 조용한 링크로 내린다 */}
        <Link
          href="/demo"
          className="mt-7 inline-block text-[14px] font-semibold text-muted transition-colors hover:text-tide"
        >
          가입 없이 먼저 둘러보기 →
        </Link>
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
