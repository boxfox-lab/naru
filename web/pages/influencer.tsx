import Link from "next/link";
import Header, {Logo} from "@/components/Header";
import Faq from "@/components/landing/Faq";
import LeadForm from "@/components/landing/LeadForm";
import EarningsFinder from "@/components/landing/EarningsFinder";
import BriefChecker from "@/components/landing/BriefChecker";
import KpiFlow from "@/components/landing/KpiFlow";
import CountUp from "@/components/landing/CountUp";
import RotatingHeadline from "@/components/landing/RotatingHeadline";
import {Button, Tag, cx} from "@/components/ui";
import {openCampaigns, totalLocked, totalSeats} from "@/lib/landing/campaigns";
import {useApp, won} from "@/lib/core/store";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";

/**
 * 크리에이터 랜딩 — 받는 쪽 관점.
 *
 * 크리에이터가 랜딩에서 확인하려는 건 세 가지다.
 *   ① 여기 내가 넣을 만한 돈이 있나  → 캠페인을 설명문보다 먼저 놓는다
 *   ② 나한테 쉬운가                 → 이메일 한 줄, 지갑·가스·코인은 화면에 없다
 *   ③ 지금 겪는 불편이 없어지나       → 미지급·지연·송금 수수료·게시 후 트집을 한 줄씩 대응한다
 *
 * 시장 규모·사기 통계·수수료 비교처럼 검토자와 지급자를 위한 근거는 /brand가 담는다.
 * 여기서 "가짜 팔로워가 37%"를 꺼내면, 읽는 사람을 용의자로 만드는 것과 같다.
 *
 * 용어 규칙: 랜딩 카피는 업계 용어를 쓴다 — 성과형 광고 / 대금 / 게시료 · 성과 단가 /
 * 검수 / 수락 / 모집 인원. 반대로 크리에이터가 실제로 보는 앱 화면(아래 WalletPeek)에는
 * 쉬운 말만 남긴다 (UX.md §6). 파는 말과 쓰는 말은 같을 필요가 없다.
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
    /* 헤더가 sticky다. scroll-mt가 없으면 앵커로 뛴 자리의 제목이 헤더 밑에 깔린다 */
    <section id={id} className={cx("mx-auto max-w-6xl scroll-mt-20 px-6 py-20 md:py-28", className)}>
      {children}
    </section>
  );
}

function Label({children}: {children: React.ReactNode}) {
  return (
    <div className="mb-5 text-[12px] font-semibold tracking-[0.14em] text-tide uppercase">
      {children}
    </div>
  );
}

function H2({children}: {children: React.ReactNode}) {
  return <h2 className="display max-w-3xl text-[30px] text-fg md:text-[44px]">{children}</h2>;
}

function Lead({children}: {children: React.ReactNode}) {
  return (
    <p className="mt-6 max-w-2xl text-[16px] leading-[1.7] text-muted md:text-[19px]">{children}</p>
  );
}

/* ─────────────────────────────── 1. 히어로 ─────────────────────────────── */

function Hero({list}: {list: Campaign[]}) {
  const h = useT().landing.creatorPage.hero;
  return (
    <div className="tide-bg relative overflow-hidden">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-6xl px-6 pt-16 pb-10 md:pt-20 md:pb-12">
        <Tag tone="chain">{h.tag}</Tag>

        <RotatingHeadline
          phrases={h.headlines}
          className="display mt-7 max-w-3xl text-[40px] text-fg md:text-[64px]"
        />

        <p className="mt-7 max-w-2xl text-[17px] leading-[1.6] text-muted md:text-[21px]">
          {h.lead}
        </p>

        {/* 설득보다 유동성이 먼저다 — 지금 참여할 게 있는지부터 숫자로 답한다 */}
        <dl className="mt-12 flex flex-wrap gap-x-12 gap-y-6">
          <div>
            <dt className="text-[13px] text-dim">{h.statBudget}</dt>
            <dd className="tnum display mt-1.5 text-[34px] font-extrabold text-fg md:text-[44px]">
              <CountUp value={totalLocked(list)} format={won} />
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-dim">{h.statCount}</dt>
            <dd className="tnum display mt-1.5 text-[34px] font-extrabold text-fg md:text-[44px]">
              <CountUp value={list.length} delay={120} />
              <span className="ml-1 text-[20px] font-semibold text-muted">{h.statCountUnit}</span>
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-dim">{h.statSeats}</dt>
            <dd className="tnum display mt-1.5 text-[34px] font-extrabold text-fg md:text-[44px]">
              <CountUp value={totalSeats(list)} delay={240} />
              <span className="ml-1 text-[20px] font-semibold text-muted">{h.statSeatsUnit}</span>
            </dd>
          </div>
        </dl>

        {/*
          왼쪽은 시작, 오른쪽은 확인이다. 오른쪽은 페이지를 떠나지 않고 바로 아래
          광고 목록으로 내려간다 — 결정하기 전에 볼 것이 있는지부터 확인하는 순서다.
        */}
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/me/login">
            <Button size="lg">{h.ctaPrimary}</Button>
          </Link>
          <Link href="#campaigns">
            <Button size="lg" variant="outline">
              {h.ctaSecondary}
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────── 2. 캠페인 (본문) ────────────────────────── */

function Campaigns({list}: {list: Campaign[]}) {
  const t = useT();
  return (
    /* py-* 로 덮으면 기본값 py-28이 이긴다. 방향별(pt/pb) 유틸로 눌러야 한다 */
    <Section id="campaigns" className="pt-4 pb-12 md:pt-6 md:pb-14">
      {list.length > 0 ? (
        <EarningsFinder list={list} />
      ) : (
        <p className="text-[15px] leading-relaxed text-muted">{t.landing.home.stats.empty}</p>
      )}
    </Section>
  );
}

/* ────────────────────────── 3. 정산 기준(KPI) ────────────────────────── */

function Kpis() {
  const k = useT().landing.creatorPage.kpi;
  return (
    <Section id="kpi">
      <Label>{k.label}</Label>
      <H2>{k.title}</H2>
      <Lead>
        {k.lead1}
        {/* 좁은 화면에서는 자연스럽게 흐르게 둔다 */}
        <br className="hidden md:block" />
        {k.lead2}
      </Lead>

      <KpiFlow />

      <p className="mt-8 max-w-2xl text-[15px] leading-[1.75] text-muted">{k.note}</p>
    </Section>
  );
}

/* ──────────────────────── 4. 하실수록 오르는 단가 ──────────────────────── */

/**
 * 크리에이터에게 남는 유일한 자산은 실적이다. 그런데 지금은 그게 브랜드 DM과
 * 인사이트 스크린샷 안에만 있어서, 매번 처음부터 증명해야 하고 단가는 팔로워 수로 깎인다.
 * 여기서 파는 건 "쉬움"이 아니라 그 다음 협상의 근거다.
 */
/**
 * 온체인 실적이 무엇으로 이뤄지는지.
 *
 * ⚠️ 여기에 **지어낸 실적 카드**가 있었다 — `@analuiza.skin` · `9건 완주` ·
 * `약속 이행 100%` · 광고주 셋과 누적 정산 638,000원. `온체인 실적` 뱃지까지
 * 달아 놓고 체인에 없는 숫자를 적은 것이라, 이 절의 주장을 스스로 무너뜨렸다
 * (2026-08-07에 지웠다).
 *
 * 대신 **무엇이 실제로 체인에 남는지**를 적는다. 숫자가 없어도 논지는 그대로다 —
 * 이 기록이 우리 앱 밖에 있다는 것이 요지이기 때문이다. 사람마다 다른 값은
 * 로그인한 뒤 `/me/profile` 에서 본인 것을 본다.
 */
function RecordCard() {
  const c = useT().landing.creatorPage.growth.card;

  return (
    <figure className="rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-fg">{c.title}</span>
        <Tag tone="chain">{c.badge}</Tag>
      </figcaption>

      <ul className="mt-4 divide-y divide-line border-t border-line">
        {c.items.map((x) => (
          <li key={x.k} className="py-3.5">
            <div className="text-[13px] font-medium text-fg">{x.k}</div>
            <div className="mt-0.5 text-[11px] leading-relaxed text-dim">{x.v}</div>
          </li>
        ))}
      </ul>

      {/* 이 절의 세 번째 논지를 카드 자체가 말하게 한다 */}
      <p className="mt-4 border-t border-line pt-4 text-[11px] leading-relaxed text-dim">
        {c.portable}
      </p>
    </figure>
  );
}

function Growth() {
  const g = useT().landing.creatorPage.growth;
  return (
    <Section id="growth">
      <Label>{g.label}</Label>
      <H2>{g.title}</H2>
      <Lead>{g.lead}</Lead>

      <div className="mt-14 grid items-start gap-14 lg:grid-cols-[1fr_380px] lg:gap-20">
        <div className="space-y-10">
          {g.points.map((p) => (
            <div key={p.t}>
              <p className="text-[18px] leading-snug font-bold text-fg">{p.t}</p>
              <p className="mt-2.5 text-[15px] leading-[1.75] text-muted">{p.b}</p>
            </div>
          ))}
        </div>

        <RecordCard />
      </div>
    </Section>
  );
}

/* ────────────────────────────── 5. 검수 ────────────────────────────── */

function Review() {
  const r = useT().landing.creatorPage.review;
  return (
    <Section id="review">
      <Label>{r.label}</Label>
      <H2>
        {r.title1}
        <br />
        {r.title2}
      </H2>
      <Lead>{r.lead}</Lead>

      <BriefChecker />

      <div className="mt-14 grid max-w-4xl gap-10 border-t border-line-soft pt-10 md:grid-cols-2">
        {r.points.map((p) => (
          <div key={p.t}>
            <p className="text-[16px] leading-snug font-bold text-fg">{p.t}</p>
            <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">{p.b}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* ─────────────────────────────── 6. FAQ ─────────────────────────────── */

function Questions() {
  const c = useT().landing.creatorPage;
  return (
    <Section id="faq">
      <H2>{c.faqTitle}</H2>
      <Faq items={c.faq} />
    </Section>
  );
}

/* ─────────────────────────── 7. 최종 CTA + 리드 ─────────────────────────── */

function FinalCta() {
  const f = useT().landing.creatorPage.final;
  return (
    <Section id="start">
      <div className="grid gap-16 lg:grid-cols-[1fr_380px] lg:gap-20">
        <div>
          <H2>
            {f.title1}
            <br />
            <span className="text-tide">{f.title2}</span>
          </H2>

          <p className="mt-6 max-w-xl text-[16px] leading-[1.7] text-muted">{f.lead}</p>

          <ul className="mt-12 space-y-6">
            {f.points.map((p) => (
              <li key={p.strong} className="text-[16px] leading-[1.7] text-muted">
                <strong className="text-fg">{p.strong}</strong>
                {p.rest}
              </li>
            ))}
          </ul>

          <div className="mt-12 flex flex-wrap gap-3">
            <Link href="#campaigns">
              <Button size="lg">{f.ctaPrimary}</Button>
            </Link>
            <Link href="/me">
              <Button size="lg" variant="outline">
                {f.ctaSecondary}
              </Button>
            </Link>
          </div>

          <p className="mt-8 max-w-md text-[13px] leading-relaxed text-dim">
            {f.toBrand}{" "}
            <Link href="/brand" className="text-tide hover:underline">
              {f.toBrandLink}
            </Link>
          </p>
        </div>

        <LeadForm defaultRole="influencer" />
      </div>
    </Section>
  );
}

/* ─────────────────────────────── 푸터 ─────────────────────────────── */

function Footer() {
  const t = useT();
  return (
    <footer className="border-t border-line-soft">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-4 px-6 py-12">
        <Logo />
        <div className="ml-auto flex gap-6 text-[13px]">
          <Link href="/" className="text-muted hover:text-tide">
            {t.landing.creatorPage.footerCampaigns}
          </Link>
          <Link href="/brand" className="text-muted hover:text-tide">
            {t.common.nav.advertiser}
          </Link>
        </div>
      </div>
    </footer>
  );
}

/** 메인과 같은 이유로 서버에서 한 번 읽어 넣는다 (`pages/index.tsx` 주석) */
export async function getStaticProps() {
  const {listChainCampaigns} = await import("@/lib/onchain");
  let campaigns: Campaign[] = [];
  try {
    campaigns = (await listChainCampaigns()).map((l) => ({
      ...l.campaign,
      metaMissing: l.metaMissing,
      foreignAttestor: l.foreignAttestor,
      fromChain: true,
    }));
  } catch {
    /* 못 읽으면 빈 목록이다. 브라우저가 다시 시도한다 */
  }
  return {props: {initial: JSON.parse(JSON.stringify(campaigns)) as Campaign[]}, revalidate: 30};
}

export default function InfluencerLanding({initial}: {initial: Campaign[]}) {
  const {state} = useApp();
  const fromStore = openCampaigns(state.campaigns);
  const list = fromStore.length > 0 ? fromStore : openCampaigns(initial);

  return (
    <>
      <Header />
      <main>
        <Hero list={list} />
        <Campaigns list={list} />
        <Kpis />
        <Growth />
        <Review />
        <Questions />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
