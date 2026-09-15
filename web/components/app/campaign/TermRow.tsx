import React from "react";
import {Meter, TrustBadge} from "@/components/ui";
import {amountText, formatAmount} from "@/lib/core/tokens";
import type {PayToken} from "@/lib/core/tokens";
import type {TermStat} from "@/lib/core/store";
import {useT} from "@/lib/i18n";
import {termCopy, termSource} from "@/lib/i18n/format";

/** 예치는 끝났는데 아직 안 나간 돈이 얼마인지, 몇 건까지 더 받을 수 있는지 */
export default function TermRow({
  stat,
  token,
  right,
  /** 이 캠페인이 요구하는 매체 (온체인 표기). 게시 항목의 검증 출처가 여기서 갈린다 */
  platform,
}: {
  stat: TermStat;
  token: PayToken;
  right?: React.ReactNode;
  platform?: string;
}) {
  const t = useT();
  const c = t.app.campaign.terms;
  const {term, paidUnits, remainingUnits} = stat;
  const copy = termCopy(t, term.kind);
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-fg">{copy.label}</span>
          <TrustBadge trust={term.trust} />
        </div>
        <span className="tnum text-[12px] text-muted">
          {formatAmount(term.spent, token)}{" "}
          <span className="text-dim">/ {formatAmount(term.budget, token)}</span>
        </span>
      </div>
      <div className="mt-2">
        <Meter value={term.spent} max={term.budget} />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-dim">
          {c.unitLine(amountText(term.unitPrice, token), copy.unitLabel, paidUnits, remainingUnits)}
          {term.retentionDays > 0 ? c.retention(term.retentionDays) : ""}
          <span className="ml-1">{c.source(termSource(t, term.kind, platform))}</span>
        </div>
        {right}
      </div>
    </div>
  );
}
