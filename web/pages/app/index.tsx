import Link from "next/link";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Meter, Tag, cx} from "@/components/ui";
import {convKey, useApp, won} from "@/lib/core/store";
import type {AppState, Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";

/** 이름은 사전에 있다 (`t.app.shared.status`). 여기 남은 건 색뿐이다 */
const STATUS_TONE: Record<Campaign["status"], "good" | "mock" | "neutral" | "proto"> = {
  draft: "proto",
  funding: "mock",
  active: "good",
  closed: "neutral",
};

function EmptyState() {
  const e = useT().app.dashboard.empty;
  return (
    <Card className="px-6 py-16 text-center">
      <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-fg/5 text-[24px]">📣</div>
      <p className="text-[17px] font-bold text-fg">{e.title}</p>
      <p className="mx-auto mt-3 max-w-md text-[14px] leading-relaxed text-muted">
        {e.body1}
        <br />
        {e.body2}
      </p>
      <Link href="/app/new" className="mt-7 inline-block">
        <Button size="lg">{e.cta}</Button>
      </Link>
    </Card>
  );
}

/**
 * 카드 한 장이 답해야 하는 것: 지금 내 차례인가.
 * 검토 대기·지급 대기·미정산 주문이 그 답이다. 없으면 조용히 둔다.
 */
function todo(state: AppState, campaign: Campaign) {
  const subs = state.submissions.filter((s) => s.campaignId === campaign.id);
  const review = subs.filter((s) => s.status === "draft_pending").length;

  const convTerm = campaign.terms.find((t) => t.kind === "conversion");
  const posted = subs.filter((s) => s.status === "posted");
  const postTerm = campaign.terms.find((t) => t.kind === "post");

  const payout = posted.filter(
    (s) =>
      !postTerm ||
      !state.payouts.some(
        (p) =>
          p.campaignId === campaign.id &&
          p.influencerId === s.influencerId &&
          p.termId === postTerm.id,
      ),
  ).length;

  const unsettled = state.participations
    .filter((p) => p.campaignId === campaign.id)
    .reduce((sum, p) => {
      const got = state.conversions[convKey(campaign.id, p.influencerId)] ?? 0;
      const settled = state.payouts
        .filter(
          (x) =>
            x.campaignId === campaign.id &&
            x.influencerId === p.influencerId &&
            convTerm &&
            x.termId === convTerm.id,
        )
        .reduce((s, x) => s + x.units, 0);
      return sum + Math.max(0, got - settled);
    }, 0);

  return {review, payout, unsettled};
}

function CampaignCard({campaign}: {campaign: Campaign}) {
  const t = useT();
  const c = t.app.dashboard.card;
  const {state} = useApp();
  const budget = campaign.terms.reduce((s, t) => s + t.budget, 0);
  const joined = state.participations.filter((p) => p.campaignId === campaign.id).length;
  const {review, payout, unsettled} = todo(state, campaign);
  const needsFunding = campaign.status === "draft" || campaign.status === "funding";

  return (
    <Card className="p-5 transition-colors hover:border-tide/40">
      <Link href={`/app/c/${campaign.id}`} className="block">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-bold text-fg">
                {campaign.title || t.app.shared.untitled}
              </span>
              <Tag tone={STATUS_TONE[campaign.status]}>{t.app.shared.status[campaign.status]}</Tag>
              {review > 0 ? <Tag tone="mock">{c.review(review)}</Tag> : null}
              {payout > 0 ? <Tag tone="mock">{c.payout(payout)}</Tag> : null}
              {unsettled > 0 ? <Tag tone="neutral">{c.unsettled(unsettled)}</Tag> : null}
            </div>
            <p className="mt-1 text-[12px] text-dim">
              {campaign.product || c.noProduct} · {c.meta(campaign.terms.length, joined)}
            </p>
          </div>
          {/* 예치 전에는 집행이 있을 수 없다. 0을 크게 띄우는 대신 예치할 금액을 적는다 */}
          <div className="text-right">
            <div className="tnum text-[17px] font-bold text-fg">
              {won(needsFunding ? budget : campaign.released)}
            </div>
            <div className="text-[11px] text-dim">
              {needsFunding ? c.toFund : c.released(won(campaign.funded))}
            </div>
          </div>
        </div>
        {/* 채워질 게 없는 막대는 "0% 집행"이 아니라 "아직 시작 안 함"으로 읽혀야 한다 */}
        {needsFunding ? null : (
          <div className="mt-4">
            <Meter value={campaign.released} max={campaign.funded || budget} />
          </div>
        )}
      </Link>

      {/* 예치 안 된 캠페인은 아무에게도 안 보인다. 목록에서 바로 끝낼 수 있어야 한다 */}
      {needsFunding ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-[12px] text-muted">{c.fundHint}</span>
          <Link href={`/app/c/${campaign.id}/fund`}>
            <Button size="sm">{c.fundCta(won(budget))}</Button>
          </Link>
        </div>
      ) : null}
    </Card>
  );
}

export default function DashboardPage() {
  const t = useT();
  const d = t.app.dashboard;
  const {state} = useApp();
  /* 다른 브랜드 캠페인도 같은 상태에 들어 있다. 내 것만 본다 */
  const campaigns = state.campaigns.filter((c) => c.brand === state.brand?.brandName);

  const totals = campaigns.reduce(
    (acc, c) => {
      const t = todo(state, c);
      return {
        funded: acc.funded + c.funded,
        released: acc.released + c.released,
        todo: acc.todo + t.review + t.payout + (t.unsettled > 0 ? 1 : 0),
      };
    },
    {funded: 0, released: 0, todo: 0},
  );
  const active = campaigns.filter((c) => c.status === "active").length;

  const stats = [
    /* 캠페인마다 토큰이 달라서 수량을 더할 수 없다. 합계만 원화로 환산한다 */
    {k: d.stats.funded, v: won(totals.funded), hint: d.stats.fundedHint(active)},
    {k: d.stats.released, v: won(totals.released), hint: d.stats.releasedHint},
    {
      k: d.stats.remaining,
      v: won(Math.max(0, totals.funded - totals.released)),
      hint: d.stats.remainingHint,
    },
    {
      k: d.stats.todo,
      v: d.stats.todoCount(totals.todo),
      hint: totals.todo > 0 ? d.stats.todoWaiting : d.stats.todoNone,
      alert: totals.todo > 0,
    },
  ];

  return (
    <AppShell
      title={d.title}
      action={
        campaigns.length > 0 ? (
          <Link href="/app/new">
            <Button>{d.create}</Button>
          </Link>
        ) : null
      }
    >
      {campaigns.length > 0 ? (
        <div className="mb-6 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.k} className="bg-surface p-5">
              <div className="text-[12px] text-dim">{s.k}</div>
              <div className={cx("tnum mt-1 text-[22px] font-bold", s.alert ? "text-lantern" : "text-fg")}>
                {s.v}
              </div>
              <div className="mt-1 text-[11px] text-dim">{s.hint}</div>
            </div>
          ))}
        </div>
      ) : null}

      {campaigns.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="space-y-3">
          {campaigns.map((c) => (
            <CampaignCard key={c.id} campaign={c} />
          ))}
        </div>
      )}
    </AppShell>
  );
}
