import {useMemo, useState} from "react";
import Link from "next/link";
import {cx} from "@/components/ui";
import {CAMPAIGNS, CATEGORIES, type Category, type LandingCampaign} from "@/lib/landing/campaigns";
import {won} from "@/lib/core/store";
import {useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

/**
 * 크리에이터용 광고 찾기 — 목록이지 설득 섹션이 아니다.
 *
 * "나는 지금 얼마짜리를 수락할 수 있나"에만 답한다. 그래서 조건 두 줄과 목록만 두고,
 * 큰 숫자판이나 설명 문단은 두지 않는다. 페이지의 주인공 자리를 차지하면 안 된다.
 *
 * 지어낸 숫자는 쓰지 않는다. 1인당 배정 대금 = 예치 대금 ÷ 모집 인원이고,
 * 단가(게시료·성과 단가)는 TERM_PRESETS에서 그대로 가져온다.
 */

const TIERS = [1_000, 3_000, 5_000, 10_000, 50_000] as const;
/** 한 화면에 두 줄까지만. 나머지는 숫자로만 알린다 */
const VISIBLE = 6;

/** 모집 인원 1인당 배정된 대금 — 카드의 주인공이 되는 숫자 */
function perSeat(c: LandingCampaign) {
  return Math.round(c.budget / c.seats);
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cx(
        "h-8 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
        on ? "bg-fg text-ink" : "bg-surface-2 text-muted hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

function Card({c}: {c: LandingCampaign}) {
  const t = useT();
  const copy = t.landing.parts.campaign[c.id as keyof typeof t.landing.parts.campaign];
  const left = c.seats - c.joined;
  const urgent = c.daysLeft <= 3;

  return (
    <Link href="/tour" className="group block">
      <article className="plate flex h-full flex-col p-4 transition-transform group-hover:-translate-y-0.5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="tnum display text-[21px] text-fg">
            {won(perSeat(c))}
            <span className="ml-1 text-[12px] font-semibold text-dim">
              {t.landing.parts.finder.perSeat}
            </span>
          </p>
          <span className="text-[13px] text-dim transition-colors group-hover:text-tide" aria-hidden>
            →
          </span>
        </div>

        <p className="mt-2.5 text-[14px] leading-snug font-bold text-fg">{copy.title}</p>
        <p className="mt-1 text-[12px] text-dim">
          {copy.brand}
          <span className="mx-1.5">·</span>
          {c.channel}
        </p>

        <div className="flex-1" />

        <p className="mt-3 text-[12px] text-muted">
          {c.termKinds.map((k) => termCopy(t, k).label).join(" · ")}
        </p>
        <p className="tnum mt-1.5 text-[12px] text-dim">
          <span className={urgent ? "font-bold text-alert" : "font-bold text-muted"}>
            D-{c.daysLeft}
          </span>
          <span className="mx-1.5">·</span>
          {t.landing.parts.finder.seatsLeft(left)}
          <span className="mx-1.5">·</span>
          {t.landing.parts.category[c.category]}
        </p>
      </article>
    </Link>
  );
}

export default function EarningsFinder() {
  const t = useT();
  const f = t.landing.parts.finder;
  const [followers, setFollowers] = useState<number>(5_000);
  const [category, setCategory] = useState<Category>("all");

  const inCategory = useMemo(
    () => (category === "all" ? CAMPAIGNS : CAMPAIGNS.filter((c) => c.category === category)),
    [category],
  );

  const open = useMemo(
    () => inCategory.filter((c) => c.minFollowers <= followers).sort((a, b) => perSeat(b) - perSeat(a)),
    [inCategory, followers],
  );

  const locked = open.reduce((s, c) => s + c.budget, 0);
  const hidden = Math.max(0, open.length - VISIBLE);

  return (
    <div className="mt-8">
      {/* 조건 — 카드 없이 칩 두 줄로만 */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[13px] text-dim">{f.followers}</span>
          {TIERS.map((tier) => (
            <Chip key={tier} on={followers === tier} onClick={() => setFollowers(tier)}>
              {f.tier(tier)}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[13px] text-dim">{f.topic}</span>
          {CATEGORIES.map((cat) => (
            <Chip key={cat} on={category === cat} onClick={() => setCategory(cat)}>
              {t.landing.parts.category[cat]}
            </Chip>
          ))}
        </div>
      </div>

      {open.length === 0 ? (
        <p className="mt-8 text-[14px] leading-relaxed text-muted">
          {f.none}
        </p>
      ) : (
        <>
          <p className="tnum mt-7 text-[14px] text-muted">
            {f.summary(
              <strong className="text-fg">{f.summaryCount(open.length)}</strong>,
              <strong className="text-fg">{won(locked)}</strong>,
            )}
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {open.slice(0, VISIBLE).map((c) => (
              <Card key={c.id} c={c} />
            ))}
          </div>
        </>
      )}

      <p className="mt-5 text-[13px] text-dim">
        {hidden > 0 ? f.more(hidden) : ""}
        {f.deposited}
      </p>
    </div>
  );
}
