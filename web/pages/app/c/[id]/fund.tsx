import {useRouter} from "next/router";
import {useCallback, useEffect, useState} from "react";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Tag, cx} from "@/components/ui";
import {CHAIN_ENABLED, getInjectedProvider, shortHash, tokenTarget} from "@/lib/chain";
import {
  NOT_MINTABLE,
  NO_WALLET,
  fundCampaign,
  mintTestTokens,
  publishCampaignMeta,
  readTokenBalance,
} from "@/lib/fund";
import {shortBrief} from "@/lib/core/brief";
import {RULE_TONE} from "@/lib/core/labels";
import {useApp, won} from "@/lib/core/store";
import {formatAmount, formatUnits, isVolatile, resolveToken, toUnits} from "@/lib/core/tokens";
import {useWallet} from "@/hooks/useWallet";
import {useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

/** 고정되는 값 한 줄. 라벨을 왼쪽에 두고 값을 오른쪽 끝에 붙여 훑어보게 한다 */
function Fixed({k, v}: {k: string; v: string}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-[12px] text-dim">{k}</dt>
      <dd className="text-right text-[13px] text-fg">{v}</dd>
    </div>
  );
}

function FixedGroup({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-5 border-t border-line pt-5">
      <div className="mb-3 text-[12px] font-semibold text-fg">{title}</div>
      <dl className="space-y-2.5">{children}</dl>
      {note ? <p className="mt-3 text-[12px] leading-relaxed text-muted">{note}</p> : null}
    </div>
  );
}

export default function FundPage() {
  const t = useT();
  const f = t.app.fund;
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

  /*
   * 잔액 조회도 여기다 — 아래 return 밑에 있었다.
   * 주소를 직접 열면 첫 렌더가 `ready === false`로 빠져서 이 두 훅을 건너뛰고,
   * 저장소가 올라온 다음 렌더에서 갑자기 생긴다. 훅 개수가 달라지니 React가
   * 트리를 통째로 버린다 — 화면이 새하얗게 뜬다. 목록에서 눌러 들어올 때는
   * 이미 `ready`라서 안 터지고, 새로고침·주소 입력에서만 터졌다.
   */
  const refreshBalance = useCallback(async () => {
    if (!campaign) return;
    setTokenBal(await readTokenBalance(getInjectedProvider(), wallet.account, campaign));
  }, [wallet.account, campaign]);

  useEffect(() => {
    void refreshBalance();
  }, [refreshBalance]);

  /* router.query는 첫 페인트에 비어 있다. 그때 "없는 캠페인"을 띄우면 안 된다 */
  if (!ready || !router.isReady) return <AppShell>{null}</AppShell>;
  if (!campaign) {
    return (
      <AppShell title={f.notFound} back={{href: "/app", label: f.backToList}}>
        <Card className="p-8 text-center text-[14px] text-muted">{f.notFoundBody}</Card>
      </AppShell>
    );
  }

  const total = campaign.terms.reduce((s, t) => s + t.budget, 0);
  const token = resolveToken(campaign.token, campaign.tokenRate);
  /** 광고주가 고른 정산 수단이 GIWA에 있는가. 없으면 이 캠페인은 화면 예치다 */
  const target = tokenTarget(campaign);
  const onChain = CHAIN_ENABLED && !!target;
  /** 예치에 필요한 토큰 수량 */
  const need = toUnits(total, token);

  /**
   * `lib/fund.ts` 가 우리 말로 만든 두 가지만 옮긴다.
   * 나머지는 지갑·체인이 준 원문이라 번역할 수 없다 — 그대로 흘린다.
   */
  const fundNote = (error: string) =>
    error === NO_WALLET
      ? t.auth.wallet.notFound
      : error === NOT_MINTABLE
        ? f.panel.notMintable
        : error;

  const getTokens = async () => {
    setMinting(true);
    setNote(null);
    const r = await mintTestTokens(getInjectedProvider(), wallet.account, campaign);
    if (r.error) setNote(fundNote(r.error));
    await refreshBalance();
    setMinting(false);
  };

  const deposit = async () => {
    setBusy(true);
    setNote(null);
    /* 지갑 팝업이 여러 번 뜬다. 지금 몇 번째인지 화면에 남긴다 */
    setStep(onChain && wallet.account ? 1 : 0);
    const result = await fundCampaign(getInjectedProvider(), wallet.account, campaign);
    setStep(0);
    setBusy(false);
    /*
     * 서명을 거절했거나 트랜잭션이 죽었으면 예치되지 않은 것이다.
     * 그래도 FUND를 날리면 목록에서 "진행 중"으로 바뀌어, 아무 돈도 묶이지 않은
     * 캠페인이 예치된 척한다. 예치 대기로 남기고 이 화면에 이유를 띄운다.
     */
    if (result.error) {
      setNote(fundNote(result.error));
      return;
    }
    dispatch({type: "FUND", id: campaign.id, txHash: result.txHash, onchainId: result.onchainId});

    /*
     * 예치가 끝나면 제목·규칙·항목 이름을 체인에 올린다.
     *
     * 컨트랙트는 텍스트를 담지 않는다(`rulesHash`만 고정한다). 이걸 안 하면
     * 크리에이터 목록에 금액만 있는 이름 없는 캠페인으로 남는다.
     *
     * 실패해도 되돌리지 않는다 — 돈은 이미 잠겼고, 정보 공개는 캠페인 화면에서
     * 다시 시도할 수 있다.
     */
    if (result.onchainId !== undefined && result.decimals !== undefined) {
      setBusy(true);
      setStep(3);
      const meta = await publishCampaignMeta(
        getInjectedProvider(),
        wallet.account,
        {...campaign, txHash: result.txHash},
        result.onchainId,
        result.decimals,
      );
      setStep(0);
      setBusy(false);
      if (meta.error) {
        setNote(f.panel.metaFailed(meta.error));
        return;
      }
    }
    void router.push(`/app/c/${campaign.id}`);
  };

  return (
    <AppShell title={f.title} back={{href: "/app", label: f.backToList}}>
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card className="p-6">
            <div className="text-[13px] text-dim">{campaign.brand}</div>
            <div className="text-[19px] font-bold text-fg">{campaign.title}</div>

            <div className="mt-6 space-y-3 border-t border-line pt-5">
              {campaign.terms.map((term) => {
                const copy = termCopy(t, term.kind);
                return (
                  <div key={term.id} className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] text-fg">{copy.label}</div>
                      <div className="text-[11px] text-dim">
                        {t.common.unit.perItem(won(term.unitPrice))} · {copy.unitLabel}
                      </div>
                    </div>
                    <div className="tnum text-[14px] text-muted">{won(term.budget)}</div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-5">
              <span className="text-[14px] font-semibold text-fg">{f.totalLabel}</span>
              <div className="text-right">
                <div className="tnum text-[28px] font-bold text-tide">{won(total)}</div>
                {/* 컨트랙트가 잠그는 건 토큰 수량이다. 원화는 환산 표시일 뿐 */}
                <div className="tnum mt-0.5 text-[13px] text-muted">{formatUnits(total, token)}</div>
              </div>
            </div>

            {isVolatile(token) ? (
              <p className="mt-4 rounded-lg border border-lantern/30 bg-lantern/6 p-3 text-[12px] leading-relaxed text-muted">
                {f.volatileNote1}
                <strong className="text-fg">{formatUnits(total, token)}</strong>
                {f.volatileNote2}
              </p>
            ) : null}
          </Card>

          {/*
            * 예치는 되돌릴 수 없는 자리다. 여기서 무엇이 고정되는지 일반론으로 적어 두면
            * ("돈이 묶입니다") 정작 이 캠페인에 무엇을 걸었는지는 만들 때 화면을 떠난 뒤로
            * 다시 볼 데가 없다. 그래서 약속이 아니라 이 캠페인의 설정값을 그대로 보여준다.
            */}
          <Card className="p-6">
            {/* 제목이 목록을 가리켜야 한다. `여기까지`는 위인지 아래인지도 안 알려줬다 */}
            <p className="text-[14px] font-semibold text-fg">{f.fixedTitle}</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{f.fixedLead}</p>

            <FixedGroup title={f.gates.title}>
              <Fixed k={f.gates.access} v={t.common.access[campaign.access]} />
              <Fixed k={f.gates.minTemp} v={f.gates.minTempValue(campaign.eligibility.minTemp)} />
              <Fixed
                k={f.gates.minFollowers}
                v={f.gates.minFollowersValue(campaign.eligibility.minFollowers.toLocaleString("en-US"))}
              />
              <Fixed
                k={f.gates.categoryPlatform}
                v={`${campaign.eligibility.category} · ${campaign.eligibility.platform}`}
              />
              <Fixed k={f.gates.seats} v={f.gates.seatsValue(campaign.seats)} />
              {campaign.access === "allowlist" ? (
                <Fixed k={f.gates.allowlist} v={f.gates.allowlistValue(campaign.allowlist.length)} />
              ) : null}
            </FixedGroup>

            {/*
              * 회수 시점을 정확히 적는다. 마감 직후가 아니라 청구 유예까지 지나야 한다
              * (PROTOCOL.md §7.1). 유예가 없으면 마감 직전 성과가 어테스테이션 전에
              * 회수돼서, 우리가 없앴다고 말하는 리스크가 그대로 살아난다.
              */}
            <FixedGroup title={f.period.title} note={f.period.note(campaign.claimGraceDays)}>
              <Fixed k={f.period.deadline} v={f.period.deadlineValue(campaign.deadlineDays)} />
              <Fixed k={f.period.grace} v={f.period.graceValue(campaign.claimGraceDays)} />
              <Fixed k={f.period.dispute} v={f.period.disputeValue(campaign.disputeWindowDays)} />
            </FixedGroup>

            {campaign.rules.length > 0 ? (
              <div className="mt-5 border-t border-line pt-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-fg">{f.rulesTitle}</span>
                  {/* 규칙 한 글자만 달라도 이 값이 바뀐다. "고정된다"는 말의 근거다 */}
                  <span className="font-mono text-[11px] text-dim">
                    briefHash {shortBrief(campaign.briefHash)}
                  </span>
                </div>
                <ul className="space-y-2">
                  {campaign.rules.map((r) => (
                    <li key={r.id} className="flex items-start gap-2.5 text-[13px] leading-relaxed">
                      <Tag tone={RULE_TONE[r.kind]}>{t.common.rule[r.kind]}</Tag>
                      <span className="text-muted">{r.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Card>
        </div>

        <div>
          <Card className={cx("p-6", onChain && "border-tide/30")}>
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-fg">{f.panel.title(token.symbol)}</span>
              {onChain ? <Tag tone="chain">{f.panel.realTx}</Tag> : null}
            </div>

            {wallet.account ? (
              <div className="rounded-lg border border-line bg-ink/40 p-3">
                <div className="text-[11px] text-dim">{t.common.wallet.connected}</div>
                <div className="mt-0.5 font-mono text-[12px] text-fg">{shortHash(wallet.account, 10, 6)}</div>
                {!wallet.onGiwa ? (
                  <p className="mt-2 text-[11px] text-alert">{f.panel.switchChain}</p>
                ) : null}

                {/* 잔액이 모자라면 예치가 InsufficientBalance로 죽는다. 여기서 바로 받게 한다 */}
                {tokenBal !== null ? (
                  <div className="mt-3 border-t border-line pt-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] text-dim">{t.common.wallet.balance}</span>
                      <span
                        className={cx(
                          "tnum text-[12px] font-semibold",
                          tokenBal < need ? "text-alert" : "text-fg",
                        )}
                      >
                        {formatAmount(tokenBal, token)}
                      </span>
                    </div>
                    {tokenBal < need ? (
                      <>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-alert">
                          {f.panel.short(formatAmount(need - tokenBal, token))}
                        </p>
                        {/* 우리가 올린 대역이면 받아갈 수 있다. 광고주 자체 토큰은 직접 채워야 한다 */}
                        {target?.mintable ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="mt-2 w-full"
                            onClick={getTokens}
                            disabled={minting}
                          >
                            {/* KRWx 말고도 받아갈 수 있게 됐다. 심볼을 박아 두지 않는다 */}
                            {minting ? f.panel.minting : f.panel.mint(token.symbol)}
                          </Button>
                        ) : (
                          <p className="mt-1.5 text-[11px] leading-relaxed text-dim">
                            {f.panel.notMintable}
                          </p>
                        )}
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
                {wallet.available
                  ? wallet.connecting
                    ? t.auth.wallet.connecting
                    : t.common.wallet.connect
                  : f.panel.walletNotFound}
              </Button>
            )}

            {note ? (
              <p className="mt-3 rounded-lg border border-alert/30 bg-alert/8 p-3 text-[12px] leading-relaxed text-alert">
                {note}
              </p>
            ) : null}

            {/* 서명이 세 번 뜬다 — 승인 · 예치 · 정보 공개. 지금 몇 번째인지 남긴다 */}
            <Button size="lg" className="mt-4 w-full" onClick={deposit} disabled={busy}>
              {/*
                지갑 팝업이 여러 번 뜬다. 몇 번째인지와 무엇에 서명하는지를 같이 적는다 —
                `처리 중…`만 뜨면 두 번째 팝업이 왜 또 오는지 알 수 없다.
              */}
              {busy
                ? step === 1
                  ? f.panel.step1(token.symbol)
                  : step === 3
                    ? f.panel.step3
                    : f.panel.step2
                : f.panel.submit(formatUnits(total, token))}
            </Button>

            {!CHAIN_ENABLED ? (
              <p className="mt-3 text-[11px] leading-relaxed text-dim">
                {f.panel.chainOff}
              </p>
            ) : !target ? (
              /* 고른 정산 수단이 GIWA에 없다. 없는 주소로 서명을 시키지 않는다 */
              <p className="mt-3 text-[11px] leading-relaxed text-dim">
                {token.kind === "project"
                  ? f.panel.noTokenProject(token.symbol)
                  : f.panel.noTokenListed(token.symbol)}
                {f.panel.noTokenFix}
              </p>
            ) : null}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
