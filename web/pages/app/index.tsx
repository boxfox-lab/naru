import Link from "next/link";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Meter, Tag, cx} from "@/components/ui";
import {convKey, useApp, won} from "@/lib/demo/store";
import type {AppState, Campaign} from "@/lib/demo/types";

const STATUS: Record<Campaign["status"], {label: string; tone: "good" | "mock" | "neutral" | "proto"}> = {
  draft: {label: "작성 중", tone: "proto"},
  funding: {label: "예치 대기", tone: "mock"},
  active: {label: "진행 중", tone: "good"},
  closed: {label: "종료", tone: "neutral"},
};

function EmptyState() {
  return (
    <Card className="px-6 py-16 text-center">
      <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-fg/5 text-[24px]">📣</div>
      <p className="text-[17px] font-bold text-fg">아직 캠페인이 없습니다</p>
      <p className="mx-auto mt-3 max-w-md text-[14px] leading-relaxed text-muted">
        무엇을 이루고 싶은지만 고르면 나머지는 채워드립니다.
        <br />
        예산과 조건은 만들면서 바꿀 수 있고, 예치 전까지 비용이 들지 않습니다.
      </p>
      <Link href="/app/new" className="mt-7 inline-block">
        <Button size="lg">첫 캠페인 만들기</Button>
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
  const {state} = useApp();
  const status = STATUS[campaign.status];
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
                {campaign.title || "제목 없는 캠페인"}
              </span>
              <Tag tone={status.tone}>{status.label}</Tag>
              {review > 0 ? <Tag tone="mock">검토 {review}건</Tag> : null}
              {payout > 0 ? <Tag tone="mock">지급 대기 {payout}건</Tag> : null}
              {unsettled > 0 ? <Tag tone="neutral">미정산 주문 {unsettled}건</Tag> : null}
            </div>
            <p className="mt-1 text-[12px] text-dim">
              {campaign.product || "제품 미지정"} · 지급 항목 {campaign.terms.length}개 · 참여{" "}
              {joined}명
            </p>
          </div>
          {/* 예치 전에는 집행이 있을 수 없다. 0을 크게 띄우는 대신 예치할 금액을 적는다 */}
          <div className="text-right">
            <div className="tnum text-[17px] font-bold text-fg">
              {won(needsFunding ? budget : campaign.released)}
            </div>
            <div className="text-[11px] text-dim">
              {needsFunding ? "예치 예정" : `집행 / ${won(campaign.funded)}`}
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
          <span className="text-[12px] text-muted">
            예치해야 크리에이터에게 보입니다. 예치 전까지 비용이 들지 않습니다.
          </span>
          <Link href={`/app/c/${campaign.id}/fund`}>
            <Button size="sm">{won(budget)} 예치하기</Button>
          </Link>
        </div>
      ) : null}
    </Card>
  );
}

export default function DashboardPage() {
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
    {k: "예치 총액", v: won(totals.funded), hint: `진행 중 ${active}건 · 원화 환산`},
    {k: "집행", v: won(totals.released), hint: "성과가 확인된 만큼 · 원화 환산"},
    {
      k: "남은 금액",
      v: won(Math.max(0, totals.funded - totals.released)),
      hint: "미달분은 반환됩니다",
    },
    {
      k: "내 차례",
      v: `${totals.todo}건`,
      hint: totals.todo > 0 ? "검토·지급을 기다립니다" : "기다리는 일이 없습니다",
      alert: totals.todo > 0,
    },
  ];

  return (
    <AppShell
      title="캠페인"
      action={
        campaigns.length > 0 ? (
          <Link href="/app/new">
            <Button>캠페인 만들기</Button>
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
