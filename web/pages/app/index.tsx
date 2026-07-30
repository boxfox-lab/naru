import Link from "next/link";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Meter, Tag, cx} from "@/components/ui";
import {useApp, won} from "@/lib/demo/store";
import type {Campaign} from "@/lib/demo/types";

const STATUS: Record<Campaign["status"], {label: string; tone: "good" | "mock" | "neutral" | "proto"}> = {
  draft: {label: "작성 중", tone: "proto"},
  funding: {label: "예치 대기", tone: "mock"},
  active: {label: "진행 중", tone: "good"},
  closed: {label: "종료", tone: "neutral"},
};

function EmptyState() {
  return (
    <Card className="px-6 py-16 text-center">
      <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-white/5 text-[24px]">📣</div>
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

function CampaignCard({campaign}: {campaign: Campaign}) {
  const {state} = useApp();
  const status = STATUS[campaign.status];
  const budget = campaign.terms.reduce((s, t) => s + t.budget, 0);
  const joined = state.participations.filter((p) => p.campaignId === campaign.id).length;
  const pending = state.submissions.filter(
    (s) => s.campaignId === campaign.id && s.status === "draft_pending",
  ).length;

  return (
    <Link href={`/app/c/${campaign.id}`} className="block">
      <Card className="p-5 transition-colors hover:border-tide/40">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold text-fg">{campaign.title || "제목 없는 캠페인"}</span>
              <Tag tone={status.tone}>{status.label}</Tag>
              {pending > 0 ? <Tag tone="mock">검토 {pending}건</Tag> : null}
            </div>
            <p className="mt-1 text-[12px] text-dim">
              {campaign.product || "제품 미지정"} · 지급 항목 {campaign.terms.length}개 · 참여 {joined}명
            </p>
          </div>
          <div className="text-right">
            <div className="tnum text-[17px] font-bold text-fg">{won(campaign.released)}</div>
            <div className="text-[11px] text-dim">
              집행 / {won(campaign.status === "draft" ? budget : campaign.funded)}
            </div>
          </div>
        </div>
        <div className="mt-4">
          <Meter value={campaign.released} max={campaign.funded || budget} />
        </div>
      </Card>
    </Link>
  );
}

export default function DashboardPage() {
  const {state} = useApp();
  const {campaigns} = state;

  const totals = campaigns.reduce(
    (acc, c) => ({
      funded: acc.funded + c.funded,
      released: acc.released + c.released,
    }),
    {funded: 0, released: 0},
  );
  const active = campaigns.filter((c) => c.status === "active").length;

  return (
    <AppShell
      title="캠페인"
      action={
        campaigns.length > 0 ? (
          <Link href="/app/new">
            <Button>새 캠페인</Button>
          </Link>
        ) : null
      }
    >
      {campaigns.length > 0 ? (
        <div className="mb-6 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
          {[
            {k: "예치 총액", v: won(totals.funded)},
            {k: "집행", v: won(totals.released)},
            {k: "진행 중", v: `${active}건`},
          ].map((s) => (
            <div key={s.k} className="bg-surface p-5">
              <div className="text-[12px] text-dim">{s.k}</div>
              <div className={cx("tnum mt-1 text-[22px] font-bold text-fg")}>{s.v}</div>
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
