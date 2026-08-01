import {useRouter} from "next/router";
import {useCallback, useEffect, useState} from "react";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Tag, cx} from "@/components/ui";
import {CHAIN_ENABLED, getInjectedProvider, shortHash} from "@/lib/chain";
import {fundCampaign, mintTestTokens, readTokenBalance} from "@/lib/fund";
import {useApp, won} from "@/lib/demo/store";
import {formatUnits, isVolatile, resolveToken} from "@/lib/demo/tokens";
import {useWallet} from "@/lib/useWallet";

export default function FundPage() {
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";
  const {state, campaignById, dispatch, ready} = useApp();
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  /** 지갑의 테스트 토큰 잔액. null이면 조회 불가(체인 꺼짐 등) */
  const [tokenBal, setTokenBal] = useState<number | null>(null);
  const [minting, setMinting] = useState(false);

  const campaign = campaignById(id);

  /*
   * 훅은 전부 조기 return 위에 둔다.
   * 아래에 두면 "못 찾음"으로 한 번 빠졌다가 캠페인이 잡히는 순간 훅 개수가 달라져
   * React가 던진다. 그 예외를 router.push의 rejection이 삼켜서, 캠페인은 만들어지는데
   * 예치 화면으로는 못 넘어가는 상태가 됐었다 (콘솔에도 안 남는다).
   */
  useEffect(() => {
    if (wallet.account && state.brand && state.brand.address !== wallet.account) {
      dispatch({type: "LINK_WALLET", address: wallet.account});
    }
  }, [wallet.account, state.brand, dispatch]);

  /* router.query는 첫 페인트에 비어 있다. 그때 "없는 캠페인"을 띄우면 안 된다 */
  if (!ready || !router.isReady) return <AppShell>{null}</AppShell>;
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
  const token = resolveToken(campaign.token, campaign.tokenRate);

  const refreshBalance = useCallback(async () => {
    setTokenBal(await readTokenBalance(getInjectedProvider(), wallet.account));
  }, [wallet.account]);

  useEffect(() => {
    void refreshBalance();
  }, [refreshBalance]);

  const getTokens = async () => {
    setMinting(true);
    setNote(null);
    const r = await mintTestTokens(getInjectedProvider(), wallet.account);
    if (r.error) setNote(r.error);
    await refreshBalance();
    setMinting(false);
  };

  const deposit = async () => {
    setBusy(true);
    setNote(null);
    /* 지갑 팝업이 두 번 뜬다. 지금 몇 번째인지 화면에 남긴다 */
    setStep(CHAIN_ENABLED && wallet.account ? 1 : 0);
    const result = await fundCampaign(getInjectedProvider(), wallet.account, campaign);
    setStep(0);
    if (result.error) setNote(result.error);
    dispatch({type: "FUND", id: campaign.id, txHash: result.txHash, onchainId: result.onchainId});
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

            <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-5">
              <span className="text-[14px] font-semibold text-fg">예치 금액</span>
              <div className="text-right">
                <div className="tnum text-[28px] font-bold text-tide">{won(total)}</div>
                {/* 컨트랙트가 잠그는 건 토큰 수량이다. 원화는 환산 표시일 뿐 */}
                <div className="tnum mt-0.5 text-[13px] text-muted">{formatUnits(total, token)}</div>
              </div>
            </div>

            {isVolatile(token) ? (
              <p className="mt-4 rounded-lg border border-lantern/30 bg-lantern/6 p-3 text-[12px] leading-relaxed text-muted">
                예치하는 순간 <strong className="text-fg">{formatUnits(total, token)}</strong>이
                묶입니다. 이후 시세가 움직이면 원화로 환산한 값도 같이 움직입니다.
              </p>
            ) : null}
          </Card>

          <Card className="p-6">
            <p className="mb-4 text-[14px] font-semibold text-fg">예치하면 이렇게 됩니다</p>
            <ul className="space-y-3 text-[13px] leading-relaxed">
              {[
                ["돈이 묶입니다", "NARU도 브랜드도 마음대로 꺼낼 수 없습니다. 조건을 채운 만큼만 지급됩니다."],
                ["조건을 바꿀 수 없습니다", "나중에 말을 바꿔서 지급을 거부할 수 없습니다."],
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
              <span className="text-[13px] font-semibold text-fg">{token.symbol} 예치</span>
              {CHAIN_ENABLED ? <Tag tone="chain">실제 트랜잭션</Tag> : null}
            </div>

            {wallet.account ? (
              <div className="rounded-lg border border-line bg-ink/40 p-3">
                <div className="text-[11px] text-dim">연결된 지갑</div>
                <div className="mt-0.5 font-mono text-[12px] text-fg">{shortHash(wallet.account, 10, 6)}</div>
                {!wallet.onGiwa ? (
                  <p className="mt-2 text-[11px] text-alert">GIWA Sepolia로 전환이 필요합니다</p>
                ) : null}

                {/* 잔액이 모자라면 예치가 InsufficientBalance로 죽는다. 여기서 바로 받게 한다 */}
                {tokenBal !== null ? (
                  <div className="mt-3 border-t border-line pt-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] text-dim">보유 {token.symbol}</span>
                      <span
                        className={cx(
                          "tnum text-[12px] font-semibold",
                          tokenBal < total ? "text-alert" : "text-fg",
                        )}
                      >
                        {won(tokenBal)}
                      </span>
                    </div>
                    {tokenBal < total ? (
                      <>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-alert">
                          {won(total - tokenBal)} 모자랍니다. 예치가 실패합니다.
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-2 w-full"
                          onClick={getTokens}
                          disabled={minting}
                        >
                          {minting ? "받는 중…" : "테스트 mKRW 받기"}
                        </Button>
                      </>
                    ) : null}
                  </div>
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
              {busy
                ? step === 1
                  ? `1/2 · ${token.symbol} 사용 승인 서명`
                  : "처리 중…"
                : `${formatUnits(total, token)} 예치하기`}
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
