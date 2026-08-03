import AppShell from "@/components/app/AppShell";
import {Button, Card, Tag} from "@/components/ui";
import {useApp, won} from "@/lib/core/store";

/** 정산·증빙 — 해외 크리에이터는 세금계산서가 불필요하므로 거래자료만 정리해 준다 */
const EXPORTS = [
  {id: "payouts", label: "지급 내역", desc: "크리에이터별 지급일·금액·성과 근거"},
  {id: "campaigns", label: "캠페인별 집행", desc: "예치·집행·반환 요약"},
  {id: "proof", label: "성과 증빙", desc: "게시물 URL·주문 건수·확인 시점"},
  {id: "ledger", label: "거래 원장", desc: "회계 입력용 CSV"},
];

export default function BillingPage() {
  const {state} = useApp();
  /* 내 브랜드 캠페인에서 나간 것만 — 상태에는 다른 브랜드 캠페인도 들어 있다 */
  const mine = new Set(
    state.campaigns.filter((c) => c.brand === state.brand?.brandName).map((c) => c.id),
  );
  const rows = state.payouts.filter((p) => mine.has(p.campaignId));
  const total = rows.reduce((s, p) => s + p.amount, 0);

  const download = (id: string) => {
    const header = "지급일,크리에이터,캠페인,지급 항목,수량,금액(KRW)\n";
    const body = rows
      .map((p) => {
        const inf = state.influencers.find((i) => i.id === p.influencerId);
        const c = state.campaigns.find((x) => x.id === p.campaignId);
        return [
          new Date(p.at).toISOString().slice(0, 10),
          inf?.handle ?? p.influencerId,
          c?.title ?? p.campaignId,
          p.termLabel,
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
    <AppShell title="정산·증빙">
      <div className="mb-6 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
        {[
          {k: "총 지급액", v: won(total), hint: "원화 환산"},
          {k: "지급 건수", v: `${rows.length}건`},
          {k: "원천징수", v: "해당 없음"},
        ].map((s) => (
          <div key={s.k} className="bg-surface p-5">
            <div className="text-[12px] text-dim">{s.k}</div>
            <div className="tnum mt-1 text-[20px] font-bold text-fg">{s.v}</div>
          </div>
        ))}
      </div>

      <Card className="mb-5 p-5">
        <p className="text-[13px] leading-relaxed text-muted">
          <strong className="text-fg">해외 거주 크리에이터에게 지급한 국외 용역 대가</strong>는 국내
          원천징수와 세금계산서 발행 대상이 아닙니다. 회계 처리에 필요한 거래자료만 정리해 드립니다.
          <span className="mt-2 block text-[12px] text-dim">
            세무 판단은 담당 세무사와 확인하세요. NARU는 자료를 정리할 뿐 세무 자문은 하지 않습니다.
          </span>
        </p>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        {EXPORTS.map((e) => (
          <Card key={e.id} className="flex items-center justify-between gap-4 p-5">
            <div>
              <div className="text-[14px] font-semibold text-fg">{e.label}</div>
              <div className="mt-1 text-[12px] text-muted">{e.desc}</div>
            </div>
            <Button size="sm" variant="outline" disabled={rows.length === 0} onClick={() => download(e.id)}>
              CSV
            </Button>
          </Card>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-line py-10 text-center text-[13px] text-dim">
          지급이 발생하면 여기에 자료가 쌓입니다
        </p>
      ) : (
        <Card className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead className="bg-surface-2 text-left text-dim">
              <tr>
                {["지급일", "크리에이터", "항목", "수량", "금액"].map((h) => (
                  <th key={h} className="px-4 py-2.5 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const inf = state.influencers.find((i) => i.id === p.influencerId);
                return (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-4 py-3 text-muted">{new Date(p.at).toLocaleDateString("ko-KR")}</td>
                    <td className="px-4 py-3 text-fg">{inf?.countryFlag} {inf?.handle}</td>
                    <td className="px-4 py-3 text-muted">{p.termLabel}</td>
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
