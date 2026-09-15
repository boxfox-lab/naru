import {Card, Tag} from "@/components/ui";
import {CHAIN_ENABLED, tokenTarget} from "@/lib/chain";
import {won} from "@/lib/core/store";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {termCopy, termSource} from "@/lib/i18n/format";
import {StepHead} from "./Chrome";

/* ─────────────────────────── 7. 검토 ─────────────────────────── */

export default function ReviewStep({draft}: {draft: Campaign}) {
  const t = useT();
  const R = t.app.newCampaign.review;
  const total = draft.terms.reduce((s, x) => s + x.budget, 0);
  /* 고른 정산 수단이 GIWA에 있어야 실제 서명이 일어난다 */
  const onChain = CHAIN_ENABLED && !!tokenTarget(draft);
  return (
    <>
      <StepHead title={R.title} guide={R.guide} />
      <div className="space-y-4">
      <Card className="p-6">
        <div className="text-[13px] text-dim">{draft.brand}</div>
        <div className="text-[19px] font-bold text-fg">{draft.title || R.untitled}</div>
        <div className="mt-1 text-[13px] text-muted">{draft.product}</div>

        <dl className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
          {[
            [R.accessLabel, t.common.access[draft.access]],
            [
              R.gatesLabel,
              draft.access === "reputation"
                ? R.gatesReputation(
                    draft.eligibility.minTemp,
                    draft.eligibility.minFollowers.toLocaleString("en-US"),
                    t.app.newCampaign.target.categoryName[draft.eligibility.category] ??
                      draft.eligibility.category,
                  )
                : draft.access === "allowlist"
                  ? R.gatesAllowlist(draft.allowlist.length)
                  : R.gatesOpen,
            ],
            [R.recruitLabel, R.recruitValue(draft.deadlineDays, draft.seats)],
            [R.codeLabel, draft.discountCode || R.codeUnset],
            [R.briefLabel, R.briefValue(draft.rules.length)],
            [
              R.tokenLabel,
              `${draft.token || R.tokenUnset}${draft.tokenAddress ? R.tokenProject : ""}`,
            ],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[12px] text-dim">{k}</dt>
              <dd className="mt-0.5 text-[13px] text-fg">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-3 text-[13px] font-semibold text-fg">
          {R.termsTitle}
        </div>
        {draft.terms.map((term) => {
          const copy = termCopy(t, term.kind);
          return (
            <div
              key={term.id}
              className="flex items-center justify-between gap-4 border-b border-line px-5 py-3 last:border-0"
            >
              <div>
                <div className="text-[13px] text-fg">{copy.label}</div>
                <div className="text-[11px] text-dim">
                  {R.termLine(
                    won(term.unitPrice),
                    copy.unitLabel,
                    term.maxUnits,
                    termSource(t, term.kind, draft.eligibility.platform),
                  )}
                </div>
              </div>
              <div className="tnum text-[14px] font-semibold text-fg">{won(term.budget)}</div>
            </div>
          );
        })}
        <div className="flex items-center justify-between bg-surface-2 px-5 py-4">
          <span className="text-[13px] font-semibold text-fg">{R.depositLabel}</span>
          <span className="tnum text-[22px] font-bold text-tide">{won(total)}</span>
        </div>
      </Card>

      {/* 서명이 몇 번 일어나는지 미리 알린다. 지갑 팝업이 두 번 뜨면 놀란다 */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[14px] font-semibold text-fg">
            {onChain ? R.signTitleOn : R.signTitleOff}
          </span>
          {onChain ? <Tag tone="chain">GIWA Sepolia</Tag> : null}
        </div>
        <ol className="space-y-2.5">
          {[
            ["1", R.sign1(draft.token), R.sign1Desc],
            ["2", R.sign2, R.sign2Desc],
          ].map(([n, label, d]) => (
            <li key={n} className="flex gap-3">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-tide font-mono text-[10px] font-bold text-tide">
                {n}
              </span>
              <span className="text-[13px] leading-snug">
                <strong className="text-fg">{label}</strong>
                <span className="mt-0.5 block text-[12px] text-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 border-t border-line pt-3 text-[12px] leading-relaxed text-dim">
          {onChain
            ? R.signNoteOn
            : CHAIN_ENABLED
              ? R.signNoteNoToken(draft.token)
              : R.signNoteOff}
        </p>
      </Card>

      <p className="text-[12px] leading-relaxed text-dim">
        {R.footNote}
      </p>
      </div>
    </>
  );
}
