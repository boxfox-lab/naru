import {useRouter} from "next/router";
import {useState} from "react";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Tag, cx} from "@/components/ui";
import {CHAIN_ENABLED, getInjectedProvider, shortHash} from "@/lib/chain";
import {fundCampaign} from "@/lib/fund";
import {useApp, won} from "@/lib/demo/store";
import {useWallet} from "@/lib/useWallet";

export default function FundPage() {
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";
  const {campaignById, dispatch, ready} = useApp();
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const campaign = campaignById(id);
  if (!ready) return <AppShell>{null}</AppShell>;
  if (!campaign) {
    return (
      <AppShell title="캠페인을 찾을 수 없습니다" back={{href: "/app", label: "캠페인 목록"}}>
        <Card className="p-8 text-center text-[14px] text-muted">
          삭제되었거나 주소가 잘못되었습니다.
        </Card>
      </AppShell>
    );
  }

  const total = campaign.terms.reduce((s, t) => s + t.budget, 0);

  const deposit = async () => {
    setBusy(true);
    setNote(null);
    const result = await fundCampaign(getInjectedProvider(), wallet.account, campaign);
    if (result.error) setNote(result.error);
    dispatch({type: "FUND", id: campaign.id, txHash: result.txHash});
    setBusy(false);
    void router.push(`/app/c/${campaign.id}`);
  };

  return (
    <AppShell title="자금 예치" back={{href: "/app", label: "캠페인 목록"}}>
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card className="p-6">
            <div className="text-[13px] text-dim">{campaign.brand}</div>
            <div className="text-[19px] font-bold text-fg">{campaign.title}</div>

            <div className="mt-6 space-y-3 border-t border-line pt-5">
              {campaign.terms.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] text-fg">{t.label}</div>
                    <div className="text-[11px] text-dim">
                      {won(t.unitPrice)} / {t.unitLabel}
                    </div>
                  </div>
                  <div className="tnum text-[14px] text-muted">{won(t.budget)}</div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-baseline justify-between border-t border-line pt-5">
              <span className="text-[14px] font-semibold text-fg">예치 금액</span>
              <span className="tnum text-[28px] font-bold text-tide">{won(total)}</span>
            </div>
          </Card>

          <Card className="p-6">
            <p className="mb-4 text-[14px] font-semibold text-fg">예치하면 이렇게 됩니다</p>
            <ul className="space-y-3 text-[13px] leading-relaxed">
              {[
                ["돈이 잠깁니다", "Naru도 브랜드도 마음대로 꺼낼 수 없습니다. 조건이 정합니다."],
                ["요청사항이 봉인됩니다", "나중에 조건을 바꿔 지급을 거부할 수 없습니다."],
                ["성과가 확인되면 자동 지급", "인플루언서가 따로 청구하지 않아도 됩니다."],
                ["미달분은 돌려받습니다", "모집 기간과 청구 유예가 끝나면 잔액이 반환됩니다."],
              ].map(([t, d]) => (
                <li key={t} className="flex gap-3">
                  <span className="mt-0.5 text-tide">✓</span>
                  <span>
                    <strong className="text-fg">{t}</strong>
                    <span className="mt-0.5 block text-muted">{d}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div>
          <Card className={cx("p-6", CHAIN_ENABLED && "border-tide/30")}>
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-fg">결제 수단</span>
              {CHAIN_ENABLED ? <Tag tone="chain">실제 트랜잭션</Tag> : <Tag tone="proto">테스트</Tag>}
            </div>

            {wallet.account ? (
              <div className="rounded-lg border border-line bg-ink/40 p-3">
                <div className="text-[11px] text-dim">연결된 지갑</div>
                <div className="mt-0.5 font-mono text-[12px] text-fg">{shortHash(wallet.account, 10, 6)}</div>
                {!wallet.onGiwa ? (
                  <p className="mt-2 text-[11px] text-alert">GIWA Sepolia로 전환이 필요합니다</p>
                ) : null}
              </div>
            ) : (
              <Button
                variant="outline"
                className="w-full"
                onClick={wallet.connect}
                disabled={wallet.connecting || !wallet.available}
              >
                {wallet.available ? (wallet.connecting ? "연결 중…" : "지갑 연결") : "지갑을 찾을 수 없습니다"}
              </Button>
            )}

            {note ? (
              <p className="mt-3 rounded-lg border border-alert/30 bg-alert/8 p-3 text-[12px] leading-relaxed text-alert">
                {note}
              </p>
            ) : null}

            <Button size="lg" className="mt-4 w-full" onClick={deposit} disabled={busy}>
              {busy ? "처리 중…" : `${won(total)} 예치하기`}
            </Button>

            {!CHAIN_ENABLED ? (
              <p className="mt-3 text-[11px] leading-relaxed text-dim">
                컨트랙트가 아직 배포되지 않아 이 예치는 화면에서만 처리됩니다. 배포 후 실제 트랜잭션으로
                전환되며, 그때까지 거짓 트랜잭션 링크를 만들지 않습니다.
              </p>
            ) : null}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
