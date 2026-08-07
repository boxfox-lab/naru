import {Card, Field, Input, cx} from "@/components/ui";
import {CHAIN_ENABLED, tokenTarget} from "@/lib/chain";
import {PAY_TOKENS, findToken, isVolatile, resolveToken} from "@/lib/core/tokens";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {tokenDesc, tokenName} from "@/lib/i18n/format";
import {StepHead} from "./Chrome";

/* ─────────────────────────── 4. 정산 수단 ─────────────────────────── */

export default function PayStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  const t = useT();
  const P = t.app.newCampaign.pay;
  /** 등록 토큰 목록에 없으면 광고주가 직접 넣는 자체 토큰이다 */
  const isProject = !findToken(draft.token);
  const payToken = resolveToken(draft.token, draft.tokenRate);

  return (
    <>
      <StepHead title={P.title} guide={P.guide} />

      <Card className="p-6">
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {PAY_TOKENS.map((tk) => {
            const on = draft.token === tk.symbol;
            return (
              <button
                key={tk.symbol}
                onClick={() =>
                  setDraft({...draft, token: tk.symbol, tokenRate: tk.krw, tokenAddress: undefined})
                }
                className={cx(
                  "rounded-xl border p-3 text-left transition-colors",
                  on ? "border-tide bg-tide/6" : "border-line bg-surface hover:border-tide/40",
                )}
              >
                <div className={cx("text-[13px] font-bold", on ? "text-tide" : "text-fg")}>
                  {tk.symbol}
                </div>
                <div className="mt-0.5 text-[11px] text-dim">{tokenName(t, tk)}</div>
              </button>
            );
          })}

          <button
            onClick={() =>
              setDraft({...draft, token: isProject ? "KRWx" : "", tokenRate: isProject ? 1 : 0})
            }
            className={cx(
              "rounded-xl border p-3 text-left transition-colors",
              isProject ? "border-tide bg-tide/6" : "border-line bg-surface hover:border-tide/40",
            )}
          >
            <div className={cx("text-[13px] font-bold", isProject ? "text-tide" : "text-fg")}>
              {P.projectToken}
            </div>
            <div className="mt-0.5 text-[11px] text-dim">{P.projectTokenHint}</div>
          </button>
        </div>

        {/* 자체 토큰은 시세가 없다. 심볼·주소·기준값을 직접 받는다 */}
        {isProject ? (
          <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-3">
            <Field label={P.symbolLabel}>
              <Input
                value={draft.token}
                onChange={(e) => setDraft({...draft, token: e.target.value.toUpperCase()})}
                placeholder="MGYL"
                className="h-11"
              />
            </Field>
            <Field label={P.addressLabel} hint={P.addressHint}>
              <Input
                value={draft.tokenAddress ?? ""}
                onChange={(e) => setDraft({...draft, tokenAddress: e.target.value})}
                placeholder="0x…"
                className="h-11 font-mono text-base sm:text-[12px]"
              />
            </Field>
            <Field label={P.rateLabel} hint={P.rateHint}>
              <Input
                type="number"
                value={draft.tokenRate || ""}
                onChange={(e) => setDraft({...draft, tokenRate: +e.target.value})}
                placeholder="120"
                className="tnum h-11"
              />
            </Field>
          </div>
        ) : null}

        <p className="mt-4 text-[12px] leading-relaxed text-muted">
          {tokenDesc(t, payToken)}
          {isVolatile(payToken) ? (
            <span className="mt-1.5 block text-dim">
              {P.volatileNote1}
              <strong className="text-fg">{P.volatileNoteStrong}</strong>
              {P.volatileNote2}
            </span>
          ) : null}
          {isProject ? <span className="mt-1.5 block text-dim">{P.feeOnTransfer}</span> : null}
          {/* 고른 토큰이 곧 예치되는 토큰이다. GIWA에 없으면 서명할 대상이 없다 */}
          {CHAIN_ENABLED && !tokenTarget(draft) ? (
            <span className="mt-1.5 block text-lantern">
              {isProject ? P.noAddress : P.notDeployed}
            </span>
          ) : null}
        </p>
      </Card>

      {/* 자체 토큰은 심볼과 기준값이 있어야 예치 금액을 환산할 수 있다 */}
      {isProject && !draft.token.trim() ? (
        <p className="mt-3 text-[12px] text-alert">{P.needSymbol}</p>
      ) : isProject && draft.tokenRate <= 0 ? (
        <p className="mt-3 text-[12px] text-alert">{P.needRate}</p>
      ) : null}
    </>
  );
}
