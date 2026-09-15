import Link from "next/link";
import {useMemo, useState} from "react";
import {Tag, cx} from "@/components/ui";
import {categoriesOf, daysLeft, seatsLeft} from "@/lib/landing/campaigns";
import {won} from "@/lib/core/store";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";
import {platformName} from "@/lib/i18n/format";

/**
 * 캠페인 그리드 — 메인 랜딩의 본문.
 *
 * 설명문을 읽히기 전에 "지금 참여할 수 있는 것"을 먼저 보여준다.
 * 여기 뜨는 건 전부 **컨트랙트에 예치가 끝난 광고**다 (`openCampaigns`).
 * 분야 칩도 그 목록에 실제로 있는 분야로만 만든다 — 없는 분야를 세워 두면
 * 눌렀을 때 빈 화면이 나온다.
 */

/**
 * 카드는 세 가지만 순서대로 답한다.
 *   ① 뭘 하면 되나 (광고주 · 제목)
 *   ② 얼마 받나 (단가 — 카드의 주인공)
 *   ③ 언제까지, 자리 있나 (마감 · 남은 자리)
 * 총예산은 "돈이 잠겨 있다"는 근거라 맨 아래 작게 둔다.
 */
function Card({c}: {c: Campaign}) {
  const t = useT();
  const left = seatsLeft(c);
  const days = daysLeft(c);
  const urgent = days <= 3;

  return (
    /*
     * 참여는 로그인한 다음이다. 어느 광고를 눌러 왔는지 넘겨서, 로그인이 끝나면
     * 홈이 아니라 **그 광고**로 도착하게 한다 — 안 넘기면 방금 보던 걸 목록에서
     * 다시 찾아야 하고, 들어온 이유가 화면에서 사라진다.
     */
    <Link href={`/me/login?next=/me/c/${c.id}`} className="group block">
      <article className="plate flex h-full flex-col p-5 transition-transform group-hover:-translate-y-0.5">
        {/* ① 무엇을 하는 캠페인인가 — 제목을 맨 위에 둔다 */}
        <div className="flex items-start justify-between gap-3">
          <p className="text-[16px] leading-snug font-bold text-fg">{c.title}</p>
          <span
            className="mt-0.5 shrink-0 text-[15px] text-dim transition-colors group-hover:text-tide"
            aria-hidden
          >
            →
          </span>
        </div>
        <p className="mt-1.5 text-[12px] text-dim">{c.brand}</p>

        {/* ② 얼마 받나 — 단가가 카드의 주인공이다 */}
        <dl className="mt-5 space-y-2">
          {c.terms.map((term) => {
            const name = termCopy(t, term.kind);
            return (
              <div key={term.id} className="flex items-baseline justify-between gap-3">
                <dt className="text-[13px] text-muted">{name.label}</dt>
                <dd className="tnum text-[17px] leading-none font-bold text-fg">
                  {won(term.unitPrice)}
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
            <span className={urgent ? "font-bold text-alert" : "font-bold text-fg"}>D-{days}</span>
            {/* 참여 인원을 못 셌으면 자리 수를 적지 않는다 — 0을 적으면 마감으로 읽힌다 */}
            {c.joined === undefined ? null : (
              <>
                <span className="mx-1.5 text-dim">·</span>
                {t.landing.parts.grid.seatsLeft(left)}
              </>
            )}
            {c.eligibility.minFollowers > 0 ? (
              <>
                <span className="mx-1.5 text-dim">·</span>
                {t.landing.parts.grid.minFollowers(
                  c.eligibility.minFollowers.toLocaleString("en-US"),
                )}
              </>
            ) : null}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {c.eligibility.category ? (
              <Tag tone={c.eligibility.category === "Web3" ? "chain" : "neutral"}>
                {t.app.newCampaign.target.categoryName[c.eligibility.category] ??
                  c.eligibility.category}
              </Tag>
            ) : null}
            <p className="tnum text-[12px] text-dim">
              {c.eligibility.platform ? platformName(t, c.eligibility.platform) : null}
              {c.eligibility.platform ? <span className="mx-1.5">·</span> : null}
              {t.landing.parts.grid.budget(won(c.funded))}
            </p>
          </div>
        </div>
      </article>
    </Link>
  );
}

export default function CampaignGrid({list}: {list: Campaign[]}) {
  const t = useT();
  const [active, setActive] = useState<string>("all");

  const cats = useMemo(() => categoriesOf(list), [list]);
  const shown = useMemo(
    () => (active === "all" ? list : list.filter((c) => c.eligibility.category === active)),
    [active, list],
  );

  /* 아직 예치된 광고가 없으면 칩도 목록도 그리지 않는다 (`pages/index.tsx`가 안내한다) */
  if (list.length === 0) return null;

  return (
    <div>
      {cats.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {["all", ...cats].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActive(cat)}
              className={cx(
                "h-10 rounded-full px-5 text-[14px] font-semibold transition-colors",
                active === cat ? "bg-fg text-ink" : "bg-surface text-muted hover:text-fg",
              )}
            >
              {cat === "all"
                ? t.landing.parts.category.all
                : (t.app.newCampaign.target.categoryName[cat] ?? cat)}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((c) => (
          <Card key={c.id} c={c} />
        ))}
      </div>

      <p className="mt-8 text-[14px] leading-[1.75] text-muted">
        {t.landing.parts.grid.note(
          <strong className="text-fg">{t.landing.parts.grid.noteStrong}</strong>,
        )}
      </p>
    </div>
  );
}
