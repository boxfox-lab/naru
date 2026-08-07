import {Meter} from "@/components/ui";
import {amountText} from "@/lib/core/tokens";
import type {PayToken} from "@/lib/core/tokens";
import type {MyTermStat} from "@/lib/core/store";
import {useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

/* ─────────────────────── 지급 항목 ─────────────────────── */

export default function TermRow({stat, token}: {stat: MyTermStat; token: PayToken}) {
  const t = useT();
  const C = t.me.campaign;
  const {term} = stat;
  const copy = termCopy(t, term.kind);
  const poolLeft = Math.max(0, term.budget - term.spent);

  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-fg">{copy.label}</span>
        <span className="tnum text-[13px] font-semibold text-fg">
          {/* 목록·홈과 같은 표기로 맞춘다. `/건`은 단위 기호처럼 보인다 */}
          <span className="text-[11px] font-normal text-dim">{C.terms.perUnit(copy.unitLabel)}</span>
          {amountText(term.unitPrice, token)}
        </span>
      </div>

      {/* 유지 항목은 남은 날짜가 전부다 */}
      {stat.retention ? (
        <>
          <div className="mt-2">
            <Meter value={stat.retention.passed} max={stat.retention.needed} />
          </div>
          <p className="mt-2 text-[11px] text-dim">
            {stat.myUnits > 0
              ? C.terms.received(amountText(stat.myAmount, token))
              : stat.retention.passed > 0
                ? C.terms.retentionProgress(
                    stat.retention.needed,
                    stat.retention.passed,
                    stat.retention.needed - stat.retention.passed,
                  )
                : C.terms.retentionStart(stat.retention.needed)}
          </p>
        </>
      ) : stat.fixed ? (
        <p className="mt-2 text-[11px] text-dim">
          {stat.myUnits > 0 ? (
            <span className="font-semibold text-tide">
              {C.terms.received(amountText(stat.myAmount, token))}
            </span>
          ) : (
            C.terms.fixedPending
          )}
        </p>
      ) : (
        <>
          <div className="mt-2">
            <Meter value={term.spent} max={term.budget} />
          </div>
          <p className="mt-2 text-[11px] text-dim">
            {stat.myUnits > 0 ? (
              <>
                <span className="font-semibold text-tide">
                  {C.terms.confirmed(
                    stat.myUnits,
                    copy.unitLabel,
                    amountText(stat.myAmount, token),
                  )}
                </span>
                <span> · </span>
              </>
            ) : null}
            {C.terms.poolLeft(amountText(poolLeft, token))}
          </p>
        </>
      )}

      <p className="mt-1.5 text-[11px] text-dim">{C.how[term.kind]}</p>
    </div>
  );
}
