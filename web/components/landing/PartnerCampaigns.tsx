import Link from "next/link";
import type React from "react";
import {cx} from "@/components/ui";
import {GIWA_LOGO, PARTNERS, type PartnerCampaign} from "@/lib/landing/partners";
import {useLocale, useT, type Locale} from "@/lib/i18n";

/**
 * 메인의 파트너 캠페인 구역 — 진한 초록 판을 화면 끝까지 깐다 (Figma rRQvOFm2bxZYIk7uQwTa7v · SECTION 12).
 *
 * 첫 카드는 크게(날짜 · 미션 칩 · 숫자 셋), 나머지 둘은 오른쪽에 쌓는다 — 하나는 진한 판에 참여 인원,
 * 하나는 흰 판에 1회 보상. 같은 카드를 셋 늘어놓지 않는다. 숫자는 전부 체인 값(`partnerCampaigns`)이다.
 */

const KST = "Asia/Seoul";

/** 큰 수 줄여 쓰기 — ko 는 만 단위라 백만 이상이면 소수를 버린다 ("9188.6만" → "9189만"), en 은 소수 한 자리 ("91.9M") */
export function compact(n: number, locale: Locale): string {
  const digits = locale === "ko" && n >= 1_000_000 ? 0 : 1;
  return new Intl.NumberFormat(locale === "ko" ? "ko-KR" : "en-US", {notation: "compact", maximumFractionDigits: digits, useGrouping: true}).format(n);
}
const whole = (n: number) => Math.round(n).toLocaleString("en-US");

/** `12월 7일` / `Dec 7` */
export function dayName(ms: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {month: locale === "ko" ? "long" : "short", day: "numeric", timeZone: KST}).format(ms);
}

/** 한국 시각의 시(0~23) — 오픈 시각이 0시가 아닌 캠페인(Numen 18시)도 있다 */
export function kstHour(ms: number): number {
  return Number(new Intl.DateTimeFormat("en-US", {hour: "numeric", hourCycle: "h23", timeZone: KST}).format(ms));
}

/** `12.07` */
export function dot(ms: number): string {
  const parts = new Intl.DateTimeFormat("en-US", {month: "2-digit", day: "2-digit", timeZone: KST}).formatToParts(ms);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("month")}.${get("day")}`;
}

function Logo({src, alt, size, ring}: {src: string; alt: string; size: number; ring?: string}) {
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={cx("shrink-0 rounded-full object-cover", ring)}
      style={{width: size, height: size}}
    />
  );
}

/**
 * 진행 중이면 /naru 의 그 캠페인 자리로 보내는 링크, 공개 전이면 그냥 판이다 —
 * /naru 는 공개 전 캠페인을 그리지 않아서(2026-10-29 결정) 앵커가 없다
 */
function Shell({p, className, children}: {p: PartnerCampaign; className: string; children: React.ReactNode}) {
  if (p.phase === "open") {
    return (
      <Link href={p.href} className={cx("group", className)}>
        {children}
      </Link>
    );
  }
  return <div className={className}>{children}</div>;
}

function Badge({p, tone}: {p: PartnerCampaign; tone: "lime" | "dark" | "light"}) {
  const P = useT().landing.home.partners;
  const locale = useLocale();
  const label = p.phase === "open" ? P.live : P.starts(dayName((p.opensAt ?? 0) * 1000, locale));
  const cls = {
    lime: "bg-lime text-fg",
    dark: "bg-[#1f4a33] text-lime",
    light: "bg-[#e3f3ec] text-tide",
  }[p.phase === "open" ? tone : "lime"];
  return (
    <span suppressHydrationWarning className={cx("inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-bold whitespace-nowrap", cls)}>
      {p.phase === "open" ? <span className="size-[7px] rounded-full bg-current" aria-hidden /> : null}
      {label}
    </span>
  );
}

/** 큰 카드 — 기간 · 미션 칩 · 숫자 셋 */
function Featured({p}: {p: PartnerCampaign}) {
  const P = useT().landing.home.partners;
  const locale = useLocale();
  const copy = P.byKey[p.spec.key];
  const start = p.opensAt !== null && p.phase === "scheduled" ? p.opensAt * 1000 : null;
  return (
    <Shell
      p={p}
      className="relative flex min-w-0 flex-1 flex-col gap-6 overflow-hidden rounded-[28px] border border-lime/20 bg-[linear-gradient(150deg,#1d5a3c_0%,#0f2e1f_100%)] p-7 md:p-10"
    >
      <span className="pointer-events-none absolute -top-36 right-[-80px] size-[360px] rounded-full bg-lime/20 blur-[110px]" aria-hidden />
      <div className="relative flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <Logo src={p.spec.logo} alt={p.spec.name} size={56} ring="ring-[3px] ring-[#1d5a3c]" />
          <span className="text-[20px] text-[#a9bdb1]" aria-hidden>
            ×
          </span>
          <Logo src="/naru-icon-512.png" alt="NARU" size={56} ring="ring-[3px] ring-[#1d5a3c]" />
        </div>
        <Badge p={p} tone="lime" />
      </div>

      <div className="relative">
        <p suppressHydrationWarning className="tnum leading-[1.06] text-[44px] font-black tracking-[-0.04em] text-white md:text-[64px]">
          {start !== null ? `${dot(start)} — ${dot(p.endsAt)}` : P.until(dayName(p.endsAt, locale))}
        </p>
        <p className="mt-2 text-[22px] font-extrabold tracking-[-0.02em] text-lime md:text-[26px]">{copy.title}</p>
        <p className="mt-2 text-[15px] leading-relaxed text-[#a9bdb1] md:text-[16px]">{copy.desc}</p>
      </div>

      {copy.chips.length > 0 ? (
        <ul className="relative flex flex-wrap gap-2">
          {copy.chips.map((c) => (
            <li key={c} className="rounded-full border border-white/20 px-3.5 py-1.5 text-[13px] font-semibold text-white">
              {c}
            </li>
          ))}
        </ul>
      ) : null}

      <dl className="relative grid grid-cols-3 border-t border-white/10 pt-6">
        {[
          [whole(p.seats), P.seats],
          [compact(p.rewards, locale), P.rewards(p.token)],
          [String(p.missions), P.missions],
        ].map(([v, k]) => (
          /* 읽는 순서는 이름 → 값, 보이는 순서는 값 → 이름 */
          <div key={k} className="flex flex-col-reverse">
            <dt className="mt-1 text-[13px] font-semibold text-[#a9bdb1]">{k}</dt>
            <dd className="tnum leading-[1.06] text-[30px] font-black tracking-[-0.03em] text-white md:text-[40px]">{v}</dd>
          </div>
        ))}
      </dl>

      {p.phase === "open" ? (
        <span className="relative mt-auto inline-flex w-fit rounded-full bg-lime px-6 py-3.5 text-[15px] font-bold text-fg transition-transform group-hover:translate-x-0.5">
          {P.open} →
        </span>
      ) : (
        <span className="relative mt-auto inline-flex w-fit rounded-full border border-lime/50 px-6 py-3.5 text-[15px] font-bold text-lime">
          {P.opens(dayName((p.opensAt ?? 0) * 1000, locale))}
        </span>
      )}
    </Shell>
  );
}

/** 진한 작은 카드 — 참여 인원을 크게 */
function DarkCard({p}: {p: PartnerCampaign}) {
  const P = useT().landing.home.partners;
  const locale = useLocale();
  const copy = P.byKey[p.spec.key];
  return (
    <Shell p={p} className="flex flex-col gap-4 rounded-[28px] border border-white/[0.08] bg-[#133524] p-7 md:p-8">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Logo src={p.spec.logo} alt={p.spec.name} size={44} />
          <p className="truncate text-[17px] font-extrabold text-white">{copy.title}</p>
        </div>
        <Badge p={p} tone="dark" />
      </div>
      {p.joined !== undefined ? (
        <p className="flex items-baseline gap-2.5">
          <span className="tnum leading-[1.06] text-[56px] font-black tracking-[-0.04em] text-lime md:text-[64px]">{whole(p.joined)}</span>
          <span className="text-[15px] font-semibold text-[#a9bdb1]">{P.joined}</span>
        </p>
      ) : null}
      <p className="text-[14px] leading-relaxed text-[#a9bdb1]">{copy.desc}</p>
      <div className="flex items-center justify-between border-t border-white/10 pt-4">
        <span className="tnum text-[13px] font-semibold text-white">{P.foot(p.missions, compact(p.rewards, locale), p.token)}</span>
        {p.phase === "open" ? (
          <span className="text-[16px] font-bold text-lime transition-transform group-hover:translate-x-0.5" aria-hidden>
            →
          </span>
        ) : null}
      </div>
    </Shell>
  );
}

/** 흰 작은 카드 — 1회 보상을 크게 */
function LightCard({p}: {p: PartnerCampaign}) {
  const P = useT().landing.home.partners;
  const locale = useLocale();
  const copy = P.byKey[p.spec.key];
  return (
    <Shell p={p} className="flex flex-col gap-3.5 rounded-[28px] bg-white p-7 md:p-8">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Logo src={p.spec.logo} alt={p.spec.name} size={44} />
          <p className="truncate text-[17px] font-extrabold text-fg">{copy.title}</p>
        </div>
        <Badge p={p} tone="light" />
      </div>
      <p className="tnum leading-[1.06] text-[40px] font-black tracking-[-0.03em] text-fg md:text-[44px]">
        +{whole(p.unitPrice)} {p.token}
      </p>
      <p className="text-[14px] font-medium text-muted">{copy.desc}</p>
      <ul className="flex flex-wrap gap-1.5">
        {[P.units(whole(p.units)), P.perPerson(p.perPerson), P.until(dayName(p.endsAt, locale))].map((x) => (
          <li key={x} suppressHydrationWarning className="rounded-full bg-[#edf0ea] px-3 py-1.5 text-[12px] font-semibold text-fg">
            {x}
          </li>
        ))}
      </ul>
      <span className="text-[14px] font-bold text-tide transition-transform group-hover:translate-x-0.5">
        {p.phase === "open" ? `${copy.cta || P.open} →` : P.opens(dayName((p.opensAt ?? 0) * 1000, locale))}
      </span>
    </Shell>
  );
}

export default function PartnerCampaigns({list, allHref}: {list: PartnerCampaign[]; allHref: string}) {
  const t = useT();
  const P = t.landing.home.partners;
  if (list.length === 0) return null;
  /*
   * 카드 모양은 자리가 아니라 캠페인 종류로 고른다. 다른 캠페인 안의 한 항목(Mergit — NARU 데일리 안)은
   * 참여 인원이 그 캠페인 전체 수라 흰 카드(1회 보상)로만 그린다. 큰 카드는 통째로 파트너 것인 캠페인 중 첫 번째
   */
  const isItem = (p: PartnerCampaign) => p.spec.item === true;
  const first = list.find((p) => !isItem(p)) ?? null;
  const side = list.filter((p) => p !== first).slice(0, 2);

  return (
    <section id="partners" className="relative overflow-hidden bg-[#0b2215]">
      <span className="pointer-events-none absolute -top-64 -left-44 size-[620px] rounded-full bg-[#2f8a5e]/35 blur-[160px]" aria-hidden />
      <span className="pointer-events-none absolute right-[-120px] bottom-[-160px] size-[420px] rounded-full bg-lime-deep/15 blur-[140px]" aria-hidden />

      <div className="relative mx-auto max-w-6xl px-6 py-20 md:py-24">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-lime/40 px-3.5 py-1.5 font-mono text-[11.5px] font-bold tracking-[0.04em] text-lime">
              <span className="size-[6px] rounded-full bg-lime" aria-hidden />
              {P.kicker}
            </p>
            <h2 className="mt-5 leading-[1.06] text-[38px] font-black tracking-[-0.04em] whitespace-pre-line text-white md:text-[56px]">{P.title}</h2>
          </div>
          <div className="md:text-right">
            <p className="text-[17px] leading-[1.45] font-bold whitespace-pre-line text-[#dbe9df] md:text-[19px]">{P.lead}</p>
            <Link href={allHref} className="mt-4 inline-block text-[15px] font-bold text-lime transition-opacity hover:opacity-80">
              {P.all} →
            </Link>
          </div>
        </div>

        <div className="mt-11 flex flex-col gap-5 lg:flex-row">
          {first ? <Featured p={first} /> : null}
          {side.length > 0 ? (
            <div className={cx("flex flex-col gap-5", first ? "lg:w-[440px] lg:shrink-0" : "flex-1 lg:flex-row lg:[&>*]:flex-1")}>
              {side.map((p) => (isItem(p) ? <LightCard key={p.spec.key} p={p} /> : <DarkCard key={p.spec.key} p={p} />))}
            </div>
          ) : null}
        </div>

        <div className="mt-11 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-white/10 pt-7">
          <p className="text-[13px] font-bold text-[#a9bdb1]">{P.strip}</p>
          {PARTNERS.map((s) => (
            <span key={s.key} className="flex items-center gap-2.5">
              <Logo src={s.logo} alt="" size={32} />
              <span className="text-[15px] font-bold text-white">{s.name}</span>
            </span>
          ))}
          <span className="flex items-center gap-2.5 rounded-full border border-lime/35 py-1.5 pr-3.5 pl-1.5 md:ml-auto">
            <Logo src={GIWA_LOGO} alt="" size={24} />
            <span className="text-[13px] font-bold text-lime">{P.gasok}</span>
          </span>
        </div>
      </div>
    </section>
  );
}
