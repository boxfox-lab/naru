import {useMemo} from "react";
import MeShell from "@/components/me/MeShell";
import {Card} from "@/components/ui";
import {useApp, useMe, won} from "@/lib/core/store";
import {BCP47, useLocale, useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

/**
 * 받은 대금.
 *
 * ⚠️ **출금 화면이 아니다** (2026-08-05). 예전에는 은행·예금주·계좌번호를 받아
 * `출금 신청`을 누르게 했는데, 그 신청을 받아 줄 곳이 없었다 — 화면에서만 도는
 * 절차였다. 실제로는 컨트랙트가 `pay()` 로 크리에이터 지갑에 직접 보낸다.
 * 그래서 여기가 답하는 건 하나다: 지금까지 얼마가 내 지갑으로 들어왔나.
 */

export default function EarningsPage() {
  const t = useT();
  const E = t.me.earnings;
  const locale = useLocale();
  const {state} = useApp();
  const {me} = useMe();

  const {payouts, total} = useMemo(() => {
    const id = me?.id;
    const p = state.payouts.filter((x) => x.influencerId === id).sort((a, b) => b.at - a.at);
    return {payouts: p, total: p.reduce((s, x) => s + x.amount, 0)};
  }, [state, me]);

  const title = (campaignId: string) =>
    state.campaigns.find((c) => c.id === campaignId)?.title ?? E.pastCampaign;

  /** 항목 이름은 저장값이 아니라 `kind`로 옮긴다 — 저장값은 만든 사람의 언어다 */
  const termName = (campaignId: string, termId: string) => {
    const term = state.campaigns.find((c) => c.id === campaignId)?.terms.find((x) => x.id === termId);
    return term ? termCopy(t, term.kind).label : termId;
  };

  const day = (at: number) =>
    new Date(at).toLocaleDateString(BCP47[locale], {month: "long", day: "numeric"});

  return (
    <MeShell title={E.title}>
      <Card className="p-6">
        <div className="text-[12px] text-dim">{E.totalEarned}</div>
        <div className="tnum display mt-1 text-[34px] text-fg">{won(total)}</div>
        {/* 광고마다 정산 토큰이 달라서 수량을 더할 수 없다. 합계는 원화 환산이다 */}
        <div className="mt-0.5 text-[11px] text-dim">{E.balanceHint}</div>

        {/* 어디로 들어갔는지 적는다. 이걸 안 적으면 "언제 찾나"를 찾게 된다 */}
        <p className="mt-4 border-t border-line pt-4 text-[12px] leading-relaxed text-muted">
          {E.paidToWallet}
          {me?.address ? (
            <span className="ml-1 font-mono text-[11px] text-dim">{me.address}</span>
          ) : null}
        </p>
      </Card>

      <section className="mt-8">
        <h2 className="mb-3 text-[13px] font-semibold text-fg">{E.payoutsTitle(payouts.length)}</h2>
        {payouts.length === 0 ? (
          <Card className="px-5 py-10 text-center text-[12px] text-dim">
            {E.payoutsEmpty}
          </Card>
        ) : (
          <Card className="divide-y divide-line">
            {payouts.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-fg">
                    {termName(p.campaignId, p.termId)}
                    <span className="ml-1.5 text-[11px] font-normal text-dim">
                      {E.units(p.units)}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-dim">
                    {day(p.at)} · {title(p.campaignId)}
                  </div>
                </div>
                <div className="tnum shrink-0 text-[14px] font-semibold text-tide">
                  +{won(p.amount)}
                </div>
              </div>
            ))}
          </Card>
        )}
      </section>

    </MeShell>
  );
}
