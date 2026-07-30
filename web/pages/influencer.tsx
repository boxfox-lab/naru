import Link from "next/link";
import Header, {Logo} from "@/components/Header";
import Faq from "@/components/landing/Faq";
import HowItWorks from "@/components/landing/HowItWorks";
import LeadForm from "@/components/landing/LeadForm";
import CampaignGrid from "@/components/landing/CampaignGrid";
import Pricing from "@/components/landing/Pricing";
import StepChain from "@/components/landing/StepChain";
import {Button, Tag, cx} from "@/components/ui";
import {GIWA_SEPOLIA} from "@/lib/chain";

/* ────────────────────────────── 레이아웃 뼈대 ──────────────────────────────
 * 담백함은 요소를 더 넣어서 만들어지지 않는다. 테두리를 지우고 여백을 늘리고
 * 문장을 짧게 자른다. 본문 measure는 max-w-2xl을 넘기지 않는다.
 * ─────────────────────────────────────────────────────────────────────── */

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
    <section id={id} className={cx("mx-auto max-w-5xl px-6 py-24 md:py-36", className)}>
      {children}
    </section>
  );
}

function Label({children}: {children: React.ReactNode}) {
  return (
    <div className="mb-5 text-[12px] font-semibold tracking-[0.14em] text-tide uppercase">{children}</div>
  );
}

function H2({children}: {children: React.ReactNode}) {
  return <h2 className="display max-w-3xl text-[30px] text-fg md:text-[46px]">{children}</h2>;
}

function Lead({children}: {children: React.ReactNode}) {
  return (
    <p className="mt-6 max-w-2xl text-[16px] leading-[1.7] text-muted md:text-[19px]">{children}</p>
  );
}

/* ─────────────────────────────── 1. 히어로 ─────────────────────────────── */

function Hero() {
  return (
    <div className="tide-bg relative overflow-hidden">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-5xl px-6 pt-20 pb-20 md:pt-28 md:pb-28">
        <Tag tone="chain">GIWA GASOK 2차 지원</Tag>

        <h1 className="display mt-8 max-w-3xl text-[40px] text-fg md:text-[68px]">
          일한 사람이
          <br />
          돈을 받게 만듭니다.
        </h1>

        <p className="mt-7 max-w-2xl text-[17px] leading-[1.6] text-muted md:text-[21px]">
          국경을 넘는 인플루언서 거래의 이행을 보증하는 온체인 정산 레이어.
        </p>

        <div className="mt-10 grid max-w-2xl gap-4 sm:grid-cols-2">
          {/* 라임 판은 화면당 하나 — 1차 타겟(KOL)에 쓴다 */}
          <Link href="#campaigns" className="group">
            <div className="plate-lime h-full p-6 transition-transform group-hover:-translate-y-0.5">
              <p className="text-[17px] leading-snug font-bold text-fg">
                올렸는데 대금이
                <br />
                안 들어왔다면
              </p>
              <p className="mt-3 text-[14px] leading-relaxed text-fg/70">
                돈은 시작할 때 이미 잠겨 있습니다.
              </p>
              <p className="mt-6 text-[14px] font-bold text-fg">모집 중인 캠페인 ↓</p>
            </div>
          </Link>
          <Link href="/signup" className="group">
            <div className="plate h-full p-6 transition-transform group-hover:-translate-y-0.5">
              <p className="text-[17px] leading-snug font-bold text-fg">
                선금 보냈는데
                <br />
                안 올라갔다면
              </p>
              <p className="mt-3 text-[14px] leading-relaxed text-muted">
                안 한 일에는 돈이 나가지 않습니다.
              </p>
              <p className="mt-6 text-[14px] font-bold text-tide">광고주로 시작하기 →</p>
            </div>
          </Link>
        </div>

        <p className="mt-14 max-w-md text-[13px] leading-relaxed text-dim">
          <strong className="text-muted">나루</strong>는 물자와 돈이 강과 국경을 건너던 교역 거점이다.
          포구의 나루에는 객주가 있어 상인들이 물건을 맡기고 대금을 정산받았다.
        </p>
      </div>
    </div>
  );
}

/* ────────────────────────────── 2. 문제 정의 ────────────────────────────── */

function Problem() {
  return (
    <Section id="problem">
      <Label>문제</Label>
      <H2>사기는 원인이 아니라 결과입니다.</H2>
      <Lead>
        이행 보증이 없어서 성과형을 못 합니다. 못 하니 팔로워 수로 삽니다. 그래서 가짜 팔로워가 수익
        사업이 됐습니다.
      </Lead>

      <div className="mt-16 grid gap-14 lg:grid-cols-[1.1fr_0.9fr] lg:gap-20">
        <StepChain />

        <div className="lg:pt-2">
          <p className="text-[19px] leading-snug font-bold text-fg md:text-[23px]">
            그래서 탐지하지 않습니다.
            <br />
            <span className="text-tide">지불 구조를 바꿉니다.</span>
          </p>
          <p className="mt-5 text-[15px] leading-[1.75] text-muted">
            탐지는 사기꾼과의 군비경쟁입니다. 지불 구조 변경은 군비경쟁이 아닙니다.
          </p>
          <p className="mt-5 text-[15px] leading-[1.75] text-muted">
            이행 보증으로 성과형을 가능하게 만들면, 사기의 경제성이 무너집니다.
          </p>
        </div>
      </div>
    </Section>
  );
}


/* ──────────────────────────── 4. 모집 캠페인 ──────────────────────────── */

function Campaigns() {
  return (
    <Section id="campaigns">
      <Label>모집 중</Label>
      <H2>지금 참여할 수 있는 캠페인.</H2>
      <Lead>예산이 이미 온체인에 잠겼습니다. 조건을 채운 만큼 컨트랙트가 지급합니다.</Lead>

      <CampaignGrid />
    </Section>
  );
}

/* ───────────────────────────── 5. 3단계 절차 ───────────────────────────── */

function Steps() {
  return (
    <Section id="how">
      <Label>진행 방식</Label>
      <H2>수락부터 지급까지 3단계.</H2>
      <Lead>같은 3단계가 지급자와 수령자에게 어떻게 보이는지 나란히 놓았습니다.</Lead>

      <HowItWorks />
    </Section>
  );
}




/* ─────────────────────────────── 11. 수수료 ─────────────────────────────── */

function Fees() {
  return (
    <Section id="pricing">
      <Label>수수료</Label>
      <H2>먼저 밝힙니다. 인플루언서는 0원입니다.</H2>
      <Lead>성사된 거래에서만 받습니다. 환불된 금액에는 과금하지 않습니다.</Lead>

      <Pricing />
    </Section>
  );
}


/* ─────────────────────────────── 13. FAQ ─────────────────────────────── */

function Questions() {
  return (
    <Section id="faq">
      <Label>자주 묻는 질문</Label>
      <H2>불리한 질문도 그대로 답합니다.</H2>

      <Faq />
    </Section>
  );
}

/* ─────────────────────────── 14. 최종 CTA + 리드 ─────────────────────────── */

function FinalCta() {
  return (
    <Section id="start">
      <div className="grid gap-16 lg:grid-cols-[1fr_380px] lg:gap-20">
        <div>
          <H2>
            돈을 잠그고 시작합니다.
            <br />
            <span className="text-tide">한 번 돌려보시겠습니까.</span>
          </H2>

          <ul className="mt-12 space-y-6">
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">인플루언서는 수수료 0원.</strong> 받는 쪽에서 떼면 모순입니다.
            </li>
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">성과 이력은 지갑에 남습니다.</strong> 우리가 사라져도 남습니다.
            </li>
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">설치할 SDK가 없습니다.</strong> 할인코드와 링크로 시작합니다.
            </li>
          </ul>

          <div className="mt-12 flex flex-wrap gap-3">
            <Link href="/signup">
              <Button size="lg">캠페인 만들기</Button>
            </Link>
            <Link href="/demo">
              <Button size="lg" variant="outline">
                둘러보기
              </Button>
            </Link>
          </div>
        </div>

        <LeadForm />
      </div>
    </Section>
  );
}

/* ─────────────────────────────── 푸터 ─────────────────────────────── */

function Footer() {
  return (
    <footer className="border-t border-line-soft">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-8 gap-y-4 px-6 py-12">
        <Logo />
        <p className="text-[12px] text-dim">GIWA GASOK 2차 지원 · 2026-07</p>
        <div className="ml-auto flex gap-6 text-[13px]">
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
        <Problem />
        <Campaigns />
        <Steps />
        <Fees />
        <Questions />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
