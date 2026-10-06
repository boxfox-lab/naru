import {Card, Field, Input, TrustBadge} from "@/components/ui";
import {TERM_PRESETS, preset, presetToTerm, unitCap} from "@/lib/core/presets";
import {formatUnits, resolveToken} from "@/lib/core/tokens";
import {won} from "@/lib/core/store";
import type {Campaign, Term, TermKind} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {termCopy, termSource} from "@/lib/i18n/format";
import {StepHead} from "./Chrome";

/* ─────────────────────────── 5. KPI 설정 ─────────────────────────── */

export default function KpiStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  const t = useT();
  const K = t.app.newCampaign.kpi;
  /** 예산이나 단가가 바뀌면 상한도 같이 움직여야 한다 */
  const patchTerm = (id: string, patch: Partial<Term>) =>
    setDraft({
      ...draft,
      terms: draft.terms.map((t) => {
        if (t.id !== id) return t;
        const next = {...t, ...patch};
        return {...next, maxUnits: unitCap(next.budget, next.unitPrice)};
      }),
    });

  const toggle = (kind: TermKind) => {
    const has = draft.terms.some((t) => t.kind === kind);
    if (has) {
      setDraft({...draft, terms: draft.terms.filter((t) => t.kind !== kind)});
      return;
    }
    const p = preset(kind);
    setDraft({...draft, terms: [...draft.terms, presetToTerm(p, p.unitPrice * Math.min(p.maxUnits, 10))]});
  };

  const termTotal = draft.terms.reduce((s, t) => s + t.budget, 0);
  const payToken = resolveToken(draft.token, draft.tokenRate);

  /** 아직 안 넣은 항목들. 비어 있을 때는 펼쳐 두고, 아닐 때는 접어 둔다 */
  const picker = (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {/*
        판정기가 없는 항목(`live: false`)은 고를 수 없다. 고르면 그 예산은 나가지 못하고 마감 + 유예까지
        묶였다가 돌아온다 (USECASES.md R-A7). 판정기가 생기면 `presets.ts` 에서 켠다.
      */}
      {TERM_PRESETS.filter((p) => p.live && !draft.terms.some((x) => x.kind === p.kind)).map((p) => {
        const copy = termCopy(t, p.kind);
        return (
          <button
            key={p.kind}
            onClick={() => toggle(p.kind)}
            className="rounded-lg border border-line bg-ink/40 p-3 text-left hover:border-tide/40"
          >
            <div className="text-[13px] font-semibold text-fg">{copy.label}</div>
            <div className="mt-1 text-[11px] leading-relaxed text-dim">{copy.desc}</div>
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <StepHead
        title={K.title}
        guide={K.guide}
        meter={
          <span className="tnum shrink-0 text-[13px] text-muted">
            {K.plannedDeposit} <strong className="text-fg">{won(termTotal)}</strong>
            {payToken.kind !== "krw" ? (
              <span className="text-dim"> · {formatUnits(termTotal, payToken)}</span>
            ) : null}
          </span>
        }
      />

      <Card className="p-6">
        <div className="space-y-3">
          {draft.terms.map((term) => {
            const copy = termCopy(t, term.kind);
            return (
            <div key={term.id} className="rounded-lg border border-line bg-ink/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold text-fg">{copy.label}</span>
                    <TrustBadge trust={term.trust} />
                  </div>
                  <div className="mt-1 text-[11px] text-dim">
                    {K.verifiedBy(termSource(t, term.kind, draft.eligibility.platform))}
                    {term.retentionDays > 0 ? K.retention(term.retentionDays) : ""}
                  </div>
                </div>
                <button
                  onClick={() => toggle(term.kind)}
                  className="text-[12px] text-dim hover:text-alert"
                >
                  {t.common.action.remove}
                </button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label={K.unitPriceLabel(copy.unitLabel)}>
                  <Input
                    type="number"
                    step="1000"
                    value={term.unitPrice}
                    onChange={(e) => patchTerm(term.id, {unitPrice: +e.target.value})}
                    className="tnum h-10"
                  />
                </Field>
                {/*
                  단가와 한도를 넣으면 몇 건까지 정산되는지가 이 화면의 결론이다.
                  전에는 그 값이 입력칸 오른쪽 위 작은 힌트(`최대 6건`)로만 있어서,
                  숫자를 고치는 동안 눈이 가는 자리(칸 안)와 답이 있는 자리가 어긋났다.
                  칸 아래 한 문장으로 내린다.
                */}
                <Field label={K.budgetLabel} error={term.unitPrice > 0 ? null : K.budgetError}>
                  <Input
                    type="number"
                    step="100000"
                    value={term.budget}
                    onChange={(e) => patchTerm(term.id, {budget: +e.target.value})}
                    className="tnum h-10"
                  />
                  {term.unitPrice > 0 ? (
                    <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                      {K.capBefore}
                      <strong className="tnum text-fg">
                        {K.capValue(term.maxUnits, copy.unitLabel)}
                      </strong>
                      {K.capAfter}
                    </p>
                  ) : null}
                </Field>
              </div>
            </div>
            );
          })}
        </div>

        {/*
          하나도 없으면 접어 두지 않는다. 접힌 요약만 남으면 다음으로 못 넘어가는
          이유가 화면 밖에 있게 된다. `open` 속성으로 여닫으면 하나 고르는 순간
          도로 닫혀서, 두 개째를 고르려면 다시 펴야 한다.
        */}
        {draft.terms.length === 0 ? (
          <>
            <p className="mb-3 text-[13px] text-alert">{K.needOne}</p>
            {picker}
          </>
        ) : (
          <details className="mt-4 group">
            <summary className="cursor-pointer list-none text-[13px] text-muted hover:text-tide">
              {K.addTerm}
            </summary>
            <div className="mt-3">{picker}</div>
          </details>
        )}
      </Card>
    </>
  );
}
