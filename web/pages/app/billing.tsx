import AppShell from "@/components/app/AppShell";
import {Button, Card, Tag} from "@/components/ui";
import {useApp, won} from "@/lib/core/store";
import {BCP47, useLocale, useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

/** 내려받을 수 있는 자료. 이름·설명은 사전에 있다 (`t.app.billing.exports`) */
const EXPORT_IDS = ["payouts", "campaigns", "proof", "ledger"] as const;

export default function BillingPage() {
  const t = useT();
  const b = t.app.billing;
  const locale = useLocale();
  const {state} = useApp();
  /* 내 브랜드 캠페인에서 나간 것만 — 상태에는 다른 브랜드 캠페인도 들어 있다 */
  const mine = new Set(
    state.campaigns.filter((c) => c.brand === state.brand?.brandName).map((c) => c.id),
  );
  const rows = state.payouts.filter((p) => mine.has(p.campaignId));
  const total = rows.reduce((s, p) => s + p.amount, 0);

  /** 항목 이름은 저장값이 아니라 `kind`로 옮긴다 — 저장값은 만든 사람의 언어다 */
  const termName = (campaignId: string, termId: string) => {
    const term = state.campaigns.find((c) => c.id === campaignId)?.terms.find((x) => x.id === termId);
    return term ? termCopy(t, term.kind).label : termId;
  };

  const download = (id: string) => {
    const header = `${b.csvHeader}\n`;
    const body = rows
      .map((p) => {
        const inf = state.influencers.find((i) => i.id === p.influencerId);
        const c = state.campaigns.find((x) => x.id === p.campaignId);
        return [
          new Date(p.at).toISOString().slice(0, 10),
          inf?.handle ?? p.influencerId,
          c?.title ?? p.campaignId,
          termName(p.campaignId, p.termId),
          p.units,
          p.amount,
        ].join(",");
      })
      .join("\n");
    const blob = new Blob([`﻿${header}${body}`], {type: "text/csv;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `naru-${id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell title={b.title}>
      <div className="mb-6 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
        {[
          {k: b.stats.total, v: won(total), hint: b.stats.totalHint},
          {k: b.stats.count, v: b.stats.countValue(rows.length)},
          {k: b.stats.withholding, v: b.stats.withholdingValue},
        ].map((s) => (
          <div key={s.k} className="bg-surface p-5">
            <div className="text-[12px] text-dim">{s.k}</div>
            <div className="tnum mt-1 text-[20px] font-bold text-fg">{s.v}</div>
          </div>
        ))}
      </div>

      <Card className="mb-5 p-5">
        <p className="text-[13px] leading-relaxed text-muted">
          <strong className="text-fg">{b.noticeStrong}</strong>
          {b.noticeRest}
          <span className="mt-2 block text-[12px] text-dim">{b.noticeSub}</span>
        </p>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        {EXPORT_IDS.map((id) => (
          <Card key={id} className="flex items-center justify-between gap-4 p-5">
            <div>
              <div className="text-[14px] font-semibold text-fg">{b.exports[id].label}</div>
              <div className="mt-1 text-[12px] text-muted">{b.exports[id].desc}</div>
            </div>
            <Button size="sm" variant="outline" disabled={rows.length === 0} onClick={() => download(id)}>
              CSV
            </Button>
          </Card>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-line py-10 text-center text-[13px] text-dim">
          {b.empty}
        </p>
      ) : (
        <Card className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead className="bg-surface-2 text-left text-dim">
              <tr>
                {b.table.map((h) => (
                  <th key={h} className="px-4 py-2.5 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const inf = state.influencers.find((i) => i.id === p.influencerId);
                return (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-4 py-3 text-muted">
                      {new Date(p.at).toLocaleDateString(BCP47[locale])}
                    </td>
                    <td className="px-4 py-3 text-fg">{inf?.countryFlag} {inf?.handle}</td>
                    <td className="px-4 py-3 text-muted">{termName(p.campaignId, p.termId)}</td>
                    <td className="tnum px-4 py-3 text-muted">{p.units}</td>
                    <td className="tnum px-4 py-3 font-semibold text-fg">{won(p.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </AppShell>
  );
}
