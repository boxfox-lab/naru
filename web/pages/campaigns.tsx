import {useEffect, useState} from "react";
import Head from "next/head";
import Link from "next/link";
import Header from "@/components/Header";
import {compact, dayName, dot, kstHour} from "@/components/landing/PartnerCampaigns";
import {Footer} from "@/components/landing/Page";
import {cx} from "@/components/ui";
import {chainText} from "@/lib/core/partnerPages";
import {useApp} from "@/lib/core/store";
import type {Campaign} from "@/lib/core/types";
import {liveMissionCampaigns} from "@/lib/landing/campaigns";
import {campaignDirectory, pastCampaigns} from "@/lib/landing/directory";
import type {PartnerCampaign} from "@/lib/landing/partners";
import {useLocale, useT, type Locale} from "@/lib/i18n";

/**
 * 전체 캠페인 — 메인 「전체 캠페인 보기」가 오는 곳 (Figma rRQvOFm2bxZYIk7uQwTa7v · SECTION 13, 2026-12-03).
 *
 * NARU 와 파트너 캠페인을 한 판에 — 진행 중은 같은 모양 카드로 남은 보상이 많은 순, 공개 전은 넓은 카드 한 장,
 * 지난 것은 접어 둔다. 숫자는 전부 체인 값이다(`campaignDirectory`). 카드는 각 페이지(/naru · /<파트너>)로 보낸다.
 */

const NARU_LOGO = "/naru-icon-512.png";
const PARTNER_CONTACT = "https://t.me/denis_41222";
const whole = (n: number) => Math.round(n).toLocaleString("en-US");
const dDay = (ms: number, now: number) => `D-${Math.max(0, Math.ceil((ms - now * 1000) / 86_400_000))}`;

/** `12/31` / `Dec 31` (KST) */
function shortDate(ms: number, locale: Locale): string {
  if (locale !== "ko") return new Intl.DateTimeFormat("en-US", {month: "short", day: "numeric", timeZone: "Asia/Seoul"}).format(ms);
  return dot(ms).replace(".", "/").replace(/^0/, "").replace("/0", "/");
}

export async function getStaticProps() {
  const {loadChainCampaigns, toCampaigns} = await import("@/lib/server/campaignCache");
  try {
    const campaigns = toCampaigns(await loadChainCampaigns());
    /* `undefined` 는 props 로 못 넘어간다 */
    return {props: {initial: JSON.parse(JSON.stringify(campaigns)) as Campaign[], now: Math.floor(Date.now() / 1000)}, revalidate: 30};
  } catch (err) {
    /* 메인과 같다 — 조용히 넘기지 않고, 빈 목록이면 10초 뒤 다시 만든다. 화면은 브라우저가 `/api/campaigns` 로 채운다 */
    console.error("[campaigns] 캠페인 목록을 못 읽었다. 빈 목록으로 내보낸다", err);
    return {props: {initial: [] as Campaign[], now: Math.floor(Date.now() / 1000)}, revalidate: 10};
  }
}

interface CardData {
  key: string;
  href: string;
  logo: string;
  name: string;
  desc: string;
  big: string;
  unit: string;
  metrics: [string, string][];
  cta: string;
  left: number;
}

export default function CampaignsPage({initial, now}: {initial: Campaign[]; now: number}) {
  const t = useT();
  const P = t.landing.campaignsPage;
  const locale = useLocale();
  /* 메인과 같이 첫 그림은 페이지를 만든 시각으로 — 붙은 뒤 지금 시각으로 바꾸고 1분마다 다시 본다 */
  const [nowSec, setNowSec] = useState(now);
  useEffect(() => {
    const tick = () => setNowSec(Math.floor(Date.now() / 1000));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  const {state} = useApp();
  const all = state.campaigns.length > 0 ? state.campaigns : initial;
  const dir = campaignDirectory(liveMissionCampaigns(all), nowSec);
  const past = pastCampaigns(all, nowSec);
  const token = dir.naru?.token ?? dir.live[0]?.token ?? "NPT";

  const cards: CardData[] = [];
  if (dir.naru) {
    cards.push({
      key: "naru",
      href: "/naru",
      logo: NARU_LOGO,
      name: P.naru.name,
      desc: P.naru.desc,
      big: compact(dir.naru.left, locale),
      unit: P.card.left(dir.naru.token),
      metrics: [
        [String(dir.naru.missions), P.card.missions],
        [dir.naru.joined === undefined ? "—" : whole(dir.naru.joined), P.card.joined],
        [dDay(dir.naru.endsAt, nowSec), P.card.ends],
      ],
      cta: P.card.see,
      left: dir.naru.left,
    });
  }
  for (const p of dir.live) cards.push(partnerCard(p));
  cards.sort((a, b) => b.left - a.left);

  function partnerCard(p: PartnerCampaign): CardData {
    const copy = P.byKey[p.spec.key];
    const base = {key: p.spec.key, href: p.href, logo: p.spec.logo, name: copy.name, desc: copy.desc, cta: copy.cta || P.card.see, left: p.left};
    if (p.spec.item) {
      return {
        ...base,
        big: `+${whole(p.unitPrice)}`,
        unit: P.card.each(p.token),
        metrics: [
          [P.card.units(whole(p.units)), P.card.spots],
          [P.card.perPerson(p.perPerson), P.card.cap],
          [shortDate(p.endsAt, locale), P.card.ends],
        ],
      };
    }
    return {
      ...base,
      big: compact(p.left, locale),
      unit: P.card.left(p.token),
      metrics: [
        [String(p.missions), P.card.missions],
        [p.joined === undefined ? "—" : whole(p.joined), P.card.joined],
        [dDay(p.endsAt, nowSec), P.card.ends],
      ],
    };
  }

  return (
    <>
      <Head>
        <title>{P.metaTitle}</title>
        <meta name="description" content={P.metaDescription} />
      </Head>
      <Header />
      <main className="mx-auto max-w-6xl px-5 pt-6 pb-24 md:px-6 md:pt-8">
        {/* 상단 판 */}
        <section className="relative overflow-hidden rounded-[28px] bg-[#0b2215] p-7 md:rounded-[32px] md:p-14">
          <span className="pointer-events-none absolute -top-64 right-[-6%] size-[520px] rounded-full bg-tide/55 blur-[140px]" aria-hidden />
          <div className="relative flex flex-col gap-10 md:flex-row md:items-end md:justify-between">
            <div className="max-w-xl">
              <p className="inline-flex rounded-full bg-lime/15 px-3.5 py-1.5 font-mono text-[12px] font-bold tracking-wide text-lime">{P.kicker}</p>
              <h1 className="mt-5 text-[38px] leading-[1.08] font-black tracking-[-0.035em] whitespace-pre-line text-white md:text-[56px]">{P.title}</h1>
              <p className="mt-5 text-[15px] leading-relaxed whitespace-pre-line text-white/65 md:text-[16px]">{P.lead}</p>
            </div>
            <dl className="grid grid-cols-3 gap-4 md:flex md:flex-col md:items-end md:gap-5">
              {(
                [
                  [String(dir.stats.live), P.stats.live],
                  [whole(dir.stats.left), P.stats.left(token)],
                  [dir.stats.members === undefined ? "—" : whole(dir.stats.members), P.stats.members],
                ] as const
              ).map(([v, l]) => (
                <div key={l} className="flex flex-col-reverse md:items-end">
                  <dd className="tnum mt-0.5 text-[20px] leading-[1.15] font-black tracking-[-0.03em] text-white md:text-[34px]">{v}</dd>
                  <dt className="text-[12px] font-semibold text-white/60 md:text-[13px]">{l}</dt>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* 진행 중 */}
        <section className="mt-14 md:mt-16">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-[22px] font-extrabold tracking-[-0.02em] text-fg md:text-[24px]">{P.live}</h2>
            <span className="tnum text-[22px] font-extrabold text-tide md:text-[24px]">{cards.length}</span>
            {cards.length > 1 ? <span className="ml-auto text-[13px] font-semibold text-fg/55">{P.sort}</span> : null}
          </div>
          {cards.length === 0 ? (
            <p className="mt-5 text-[15px] text-fg/60">{P.empty}</p>
          ) : (
            <ul className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
              {cards.map((c) => (
                <li key={c.key}>
                  <LiveCard c={c} live={P.live} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 오픈 예정 */}
        {dir.upcoming.length > 0 ? (
          <section className="mt-14">
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-[22px] font-extrabold tracking-[-0.02em] text-fg md:text-[24px]">{P.upcoming}</h2>
              <span className="tnum text-[22px] font-extrabold text-tide md:text-[24px]">{dir.upcoming.length}</span>
            </div>
            <ul className="mt-5 space-y-4">
              {dir.upcoming.map((p) => (
                <li key={p.spec.key}>
                  <UpcomingCard p={p} locale={locale} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* 지난 캠페인 · 파트너 문의 */}
        <section className="mt-12 space-y-6">
          {past.length > 0 ? (
            <details className="group rounded-[20px] border border-fg/10 px-6 py-5 md:px-7">
              <summary className="flex cursor-pointer list-none items-center justify-between text-[15px] font-bold text-fg [&::-webkit-details-marker]:hidden">
                {P.past(past.length)}
                <span className="text-fg/50 transition-transform group-open:rotate-180" aria-hidden>
                  ▾
                </span>
              </summary>
              <ul className="mt-4 space-y-2">
                {past.map((c) => (
                  <li key={c.id} className="text-[14px] text-fg/60">
                    {chainText(c.title, locale)}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <div className="flex flex-col gap-5 rounded-[24px] bg-[#eaf6e1] px-7 py-7 md:flex-row md:items-center md:justify-between md:px-9">
            <div className="flex items-center gap-3.5">
              <img src="/partners/giwa.png" alt="" width={40} height={40} className="size-10 shrink-0 rounded-full object-cover" />
              <div>
                <p className="text-[18px] font-extrabold tracking-[-0.01em] text-fg">{P.partner.title}</p>
                <p className="mt-0.5 text-[14px] font-medium text-fg/60">{P.partner.sub}</p>
              </div>
            </div>
            <a href={PARTNER_CONTACT} target="_blank" rel="noreferrer" className="self-start rounded-full bg-fg px-5 py-3 text-[14px] font-bold text-white hover:bg-fg/90 md:self-auto">
              {P.partner.cta}
            </a>
          </div>
        </section>
      </main>
      <Footer
        note={t.landing.home.footer.grant}
        links={[
          {href: "/influencer", label: t.common.nav.creator},
          {href: "/brand", label: t.common.nav.advertiser},
        ]}
      />
    </>
  );
}

function LiveCard({c, live}: {c: CardData; live: string}) {
  return (
    <Link href={c.href} className="group flex h-full flex-col gap-5 rounded-[28px] border border-fg/10 bg-white p-7 transition-shadow hover:shadow-[0_8px_30px_rgba(13,40,24,0.08)] md:p-8">
      <div className="flex items-center justify-between">
        <img src={c.logo} alt="" width={52} height={52} className="size-[52px] rounded-full object-cover" />
        <span className="inline-flex items-center gap-2 rounded-full bg-[#eaf6e1] px-3.5 py-1.5 text-[13px] font-bold text-tide">
          <span className="size-[7px] rounded-full bg-tide" aria-hidden />
          {live}
        </span>
      </div>
      <div>
        <h3 className="text-[22px] leading-[1.35] font-extrabold tracking-[-0.01em] text-fg">{c.name}</h3>
        <p className="mt-1.5 text-[15px] font-medium text-fg/60">{c.desc}</p>
      </div>
      <p className="flex items-baseline gap-2">
        <span className="tnum text-[40px] leading-[1.1] font-black tracking-[-0.035em] text-fg">{c.big}</span>
        <span className="text-[15px] font-bold text-fg/55">{c.unit}</span>
      </p>
      <dl className="grid grid-cols-3 border-t border-fg/10 pt-4">
        {c.metrics.map(([v, l]) => (
          <div key={l} className="flex flex-col-reverse">
            <dt className="mt-0.5 text-[13px] font-semibold text-fg/55">{l}</dt>
            <dd className="tnum text-[24px] leading-[1.2] font-black tracking-[-0.03em] text-fg">{v}</dd>
          </div>
        ))}
      </dl>
      <span className="mt-auto flex items-center justify-center rounded-full bg-fg py-3.5 text-[15px] font-bold text-white transition-colors group-hover:bg-fg/90">{c.cta}</span>
    </Link>
  );
}

/** 공개 전 — 누를 곳 없이 여는 날만. 열리면 진행 중 카드로 옮겨 가고 그 페이지로 보낸다 */
function UpcomingCard({p, locale}: {p: PartnerCampaign; locale: Locale}) {
  const P = useT().landing.campaignsPage;
  const copy = P.byKey[p.spec.key];
  const opens = p.opensAt !== null ? p.opensAt * 1000 : null;
  return (
    <div className="relative overflow-hidden rounded-[28px] border border-lime/20 bg-[linear-gradient(90deg,#133524,#0b2215)] p-7 md:p-11">
      <span className="pointer-events-none absolute -top-40 right-[10%] size-[380px] rounded-full bg-lime/15 blur-[120px]" aria-hidden />
      <div className="relative flex flex-col gap-8 md:flex-row md:items-center md:gap-12">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <img src={p.spec.logo} alt="" width={56} height={56} className="size-14 rounded-full object-cover ring-2 ring-[#1d5a3c]" />
            {opens !== null ? <span className="rounded-full bg-lime px-3.5 py-1.5 text-[13px] font-bold text-fg">{P.opens(dayName(opens, locale))}</span> : null}
          </div>
          {opens !== null ? (
            <p className="tnum mt-5 text-[36px] leading-[1.1] font-black tracking-[-0.035em] text-white md:text-[48px]">
              {dot(opens)} — {dot(p.endsAt)}
            </p>
          ) : null}
          <h3 className="mt-3 text-[22px] font-extrabold text-white">{copy.name}</h3>
          {copy.desc ? <p className="mt-2 max-w-[640px] text-[15px] font-medium text-white/65">{copy.desc}</p> : null}
          {copy.chips.length > 0 ? (
            <ul className="mt-5 flex flex-wrap gap-2">
              {copy.chips.map((ch) => (
                <li key={ch} className="rounded-full bg-white/8 px-3.5 py-1.5 text-[13px] font-bold text-white">
                  {ch}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="flex w-full flex-col gap-6 md:w-[360px]">
          <dl className="grid grid-cols-3">
            {(
              [
                [whole(p.seats), P.spots],
                [compact(p.rewards, locale), P.rewards(p.token)],
                [String(p.missions), P.card.missions],
              ] as const
            ).map(([v, l]) => (
              <div key={l} className="flex flex-col-reverse">
                <dt className="mt-0.5 text-[13px] font-semibold text-white/60">{l}</dt>
                <dd className="tnum text-[26px] leading-[1.2] font-black tracking-[-0.03em] text-white">{v}</dd>
              </div>
            ))}
          </dl>
          {opens !== null ? (
            <span className={cx("flex items-center justify-center rounded-full border-[1.5px] border-lime/50 py-3.5 text-[15px] font-bold text-lime")}>
              {P.opensAt(dayName(opens, locale), kstHour(opens))}
            </span>
          ) : null}
          <p className="text-[13px] font-medium text-white/60">{P.joinAt(`narupay.com${p.href}`)}</p>
        </div>
      </div>
    </div>
  );
}
