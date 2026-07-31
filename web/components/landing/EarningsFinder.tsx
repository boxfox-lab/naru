import {useMemo, useState} from "react";
import Link from "next/link";
import {cx} from "@/components/ui";
import {CAMPAIGNS, CATEGORIES, type Category, type LandingCampaign} from "@/lib/landing/campaigns";
import {preset} from "@/lib/demo/seed";
import {won} from "@/lib/demo/store";

/**
 * 인플루언서용 광고 찾기 — 목록이지 설득 섹션이 아니다.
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

function tierLabel(n: number) {
  return n >= 10_000 ? `${n / 10_000}만+` : `${n / 1_000}천+`;
}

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
  const left = c.seats - c.joined;
  const urgent = c.daysLeft <= 3;

  return (
    <Link href="/demo" className="group block">
      <article className="plate flex h-full flex-col p-4 transition-transform group-hover:-translate-y-0.5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="tnum display text-[21px] text-fg">
            {won(perSeat(c))}
            <span className="ml-1 text-[12px] font-semibold text-dim">/ 1인</span>
          </p>
          <span className="text-[13px] text-dim transition-colors group-hover:text-tide" aria-hidden>
            →
          </span>
        </div>

        <p className="mt-2.5 text-[14px] leading-snug font-bold text-fg">{c.title}</p>
        <p className="mt-1 text-[12px] text-dim">
          {c.brand}
          <span className="mx-1.5">·</span>
          {c.channel}
        </p>

        <div className="flex-1" />

        <p className="mt-3 text-[12px] text-muted">
          {c.termKinds.map((k) => preset(k).label).join(" · ")}
        </p>
        <p className="tnum mt-1.5 text-[12px] text-dim">
          <span className={urgent ? "font-bold text-alert" : "font-bold text-muted"}>
            D-{c.daysLeft}
          </span>
          <span className="mx-1.5">·</span>
          {left}명 남음
          <span className="mx-1.5">·</span>
          {c.category}
        </p>
      </article>
    </Link>
  );
}

export default function EarningsFinder() {
  const [followers, setFollowers] = useState<number>(5_000);
  const [category, setCategory] = useState<Category>("전체");

  const inCategory = useMemo(
    () => (category === "전체" ? CAMPAIGNS : CAMPAIGNS.filter((c) => c.category === category)),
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
          <span className="mr-1 text-[13px] text-dim">팔로워</span>
          {TIERS.map((t) => (
            <Chip key={t} on={followers === t} onClick={() => setFollowers(t)}>
              {tierLabel(t)}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[13px] text-dim">주제</span>
          {CATEGORIES.map((cat) => (
            <Chip key={cat} on={category === cat} onClick={() => setCategory(cat)}>
              {cat}
            </Chip>
          ))}
        </div>
      </div>

      {open.length === 0 ? (
        <p className="mt-8 text-[14px] leading-relaxed text-muted">
          이 조건에 맞는 광고가 아직 없습니다. 아래에 연락처를 남겨주시면 열릴 때 먼저 알려드리겠습니다.
        </p>
      ) : (
        <>
          <p className="tnum mt-7 text-[14px] text-muted">
            지금 지원 가능한 광고 <strong className="text-fg">{open.length}건</strong>
            <span className="mx-2 text-dim">·</span>
            예치된 대금 <strong className="text-fg">{won(locked)}</strong>
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {open.slice(0, VISIBLE).map((c) => (
              <Card key={c.id} c={c} />
            ))}
          </div>
        </>
      )}

      <p className="mt-5 text-[13px] text-dim">
        {hidden > 0 ? `이 조건에 ${hidden}건이 더 있습니다. ` : ""}
        표시된 대금은 이미 예치된 돈입니다.
      </p>
    </div>
  );
}
