import Link from "next/link";
import {useMemo, useState} from "react";
import {Tag, cx} from "@/components/ui";
import {CAMPAIGNS, CATEGORIES, type Category} from "@/lib/landing/campaigns";
import {preset} from "@/lib/core/seed";
import {won} from "@/lib/core/store";
import {useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

/**
 * 캠페인 그리드 — 메인 랜딩의 본문.
 *
 * 설명문을 읽히기 전에 "지금 참여할 수 있는 것"을 먼저 보여준다.
 * 카테고리 칩으로만 걸러낸다. 정렬·검색은 목록이 커진 뒤에 붙인다.
 */

/**
 * 카드는 세 가지만 순서대로 답한다.
 *   ① 뭘 하면 되나 (브랜드 · 제목)
 *   ② 얼마 받나 (단가 — 카드의 주인공)
 *   ③ 언제까지, 자리 있나 (마감 · 남은 자리)
 * 총예산은 "돈이 잠겨 있다"는 근거일 뿐이므로 맨 아래 작게 둔다.
 */

function Card({c}: {c: (typeof CAMPAIGNS)[number]}) {
  const t = useT();
  const copy = t.landing.parts.campaign[c.id as keyof typeof t.landing.parts.campaign];
  const left = c.seats - c.joined;
  const urgent = c.daysLeft <= 3;

  return (
    <Link href="/tour" className="group block">
      <article className="plate flex h-full flex-col p-5 transition-transform group-hover:-translate-y-0.5">
        {/* ① 무엇을 하는 캠페인인가 — 제목을 맨 위에 둔다 */}
        <div className="flex items-start justify-between gap-3">
          <p className="text-[16px] leading-snug font-bold text-fg">{copy.title}</p>
          <span
            className="mt-0.5 shrink-0 text-[15px] text-dim transition-colors group-hover:text-tide"
            aria-hidden
          >
            →
          </span>
        </div>
        <p className="mt-1.5 text-[12px] text-dim">{copy.brand}</p>

        {/* ② 얼마 받나 — 단가가 카드의 주인공이다 */}
        <dl className="mt-5 space-y-2">
          {c.termKinds.map((k) => {
            const p = preset(k);
            const name = termCopy(t, k);
            return (
              <div key={k} className="flex items-baseline justify-between gap-3">
                <dt className="text-[13px] text-muted">{name.label}</dt>
                <dd className="tnum text-[17px] leading-none font-bold text-fg">
                  {won(p.unitPrice)}
                  <span className="text-[12px] font-medium text-dim">/{name.unitLabel}</span>
                </dd>
              </div>
            );
          })}
        </dl>

        <div className="flex-1" />

        {/* ③ 언제까지, 자리가 있나 */}
        <div className="mt-5 border-t border-line-soft pt-3.5">
          <p className="tnum text-[12px] text-muted">
            <span className={urgent ? "font-bold text-alert" : "font-bold text-fg"}>
              D-{c.daysLeft}
            </span>
            <span className="mx-1.5 text-dim">·</span>
            {t.landing.parts.grid.seatsLeft(left)}
            <span className="mx-1.5 text-dim">·</span>
            {t.landing.parts.grid.minFollowers(c.minFollowers.toLocaleString("en-US"))}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <Tag tone={c.category === "web3" ? "chain" : "neutral"}>
              {t.landing.parts.category[c.category]}
            </Tag>
            <p className="tnum text-[12px] text-dim">
              {c.channel}
              <span className="mx-1.5">·</span>
              {t.landing.parts.grid.budget(won(c.budget))}
            </p>
          </div>
        </div>
      </article>
    </Link>
  );
}

export default function CampaignGrid() {
  const t = useT();
  const [active, setActive] = useState<Category>("all");

  const list = useMemo(
    () => (active === "all" ? CAMPAIGNS : CAMPAIGNS.filter((c) => c.category === active)),
    [active],
  );

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActive(cat)}
            className={cx(
              "h-10 rounded-full px-5 text-[14px] font-semibold transition-colors",
              active === cat
                ? "bg-fg text-ink"
                : "bg-surface text-muted hover:text-fg",
            )}
          >
            {t.landing.parts.category[cat]}
          </button>
        ))}
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {list.map((c) => (
          <Card key={c.id} c={c} />
        ))}
      </div>

      <p className="mt-8 text-[14px] leading-[1.75] text-muted">
        {/* 이 목록의 예산이 "지금 잠겨 있다"고는 쓰지 않는다 — 아직 온체인에 올라간 광고가 아니다.
            대신 규칙을 말한다. 규칙은 컨트랙트에 실제로 그렇게 적혀 있다 */}
        {t.landing.parts.grid.note(
          <strong className="text-fg">{t.landing.parts.grid.noteStrong}</strong>,
        )}
      </p>
    </div>
  );
}
