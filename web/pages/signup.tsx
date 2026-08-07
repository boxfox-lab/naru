import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {AuthLayout, NoWallet} from "@/components/auth";
import {Button, Field, Input} from "@/components/ui";
import {brandNameFromAddress} from "@/lib/identity/auth";
import {getInjectedProvider} from "@/lib/chain";
import {useApp} from "@/lib/core/store";
import type {Campaign} from "@/lib/core/types";
import {useWallet} from "@/hooks/useWallet";
import {useT} from "@/lib/i18n";
import {walletErrorText} from "@/lib/i18n/format";
import {fetchChainCampaigns} from "@/remotes";

/**
 * 광고주 입구 — **지갑이 먼저다** (2026-08-07).
 *
 * 예전에는 광고주명을 먼저 받고 그 다음에 지갑을 연결했다. 그러면 이미 예치까지
 * 한 사람이 다시 들어와도 우리는 그가 누군지 모른 채 "계정 만들기"부터 시키고,
 * 이름을 다르게 적으면 자기 캠페인이 안 보이는 새 계정이 하나 더 생겼다.
 *
 * 광고주를 가리키는 건 **예치한 지갑**이다 (`Campaign.brandAddress`). 그래서
 * 순서를 뒤집었다: 지갑을 먼저 연결하고, 그 주소로 체인을 뒤져 이미 캠페인이
 * 있으면 **가입이 아니라 로그인**으로 처리한다. 이름도 그때 올린 것을 그대로 쓴다
 * (`/api/campaigns` 가 EAS 어테스테이션에서 읽어 온 값이다).
 *
 * 처음 오는 지갑일 때만 이름을 묻는다.
 */

type Step =
  | {kind: "wallet"}
  /** 처음 오는 지갑 — 이름을 받는다 */
  | {kind: "name"; address: string};

export default function SignupPage() {
  const t = useT();
  const su = t.auth.signup;
  const {state, dispatch, ready} = useApp();
  const router = useRouter();
  const wallet = useWallet();
  const [step, setStep] = useState<Step>({kind: "wallet"});
  const [brandName, setBrandName] = useState("");
  const [busy, setBusy] = useState(false);

  /**
   * 이미 이 브라우저에 계정이 있으면 폼을 다시 보여주지 않는다.
   * `AppShell`이 브랜드 없는 사람을 여기로 밀어내므로 이 화면은 로그인 자리도 겸한다 —
   * 돌아온 사람에게 `계정 만들기`를 다시 읽히면 계정이 날아간 것으로 읽힌다.
   */
  useEffect(() => {
    if (!ready || !state.brand) return;
    void router.replace(state.brand.onboarded ? "/app" : "/onboarding");
  }, [ready, state, router]);

  /* connect() 직후에는 훅 상태가 아직 안 돌아왔다. 한 번 더 직접 읽는다 */
  const readAccount = async () => {
    const provider = getInjectedProvider();
    if (!provider) return null;
    const accounts = (await provider.request({method: "eth_accounts"})) as string[];
    return accounts?.[0] ?? null;
  };

  /**
   * 이 지갑이 예치한 캠페인 중 가장 최근 것.
   *
   * 있으면 처음 온 사람이 아니다 — 이름도 그때 체인에 올린 것을 쓴다.
   * 못 읽어도 막지 않는다. 이름을 묻는 화면으로 가면 되고, 그건 되돌릴 수 있다.
   */
  const findOnChain = async (address: string): Promise<Campaign | null> => {
    try {
      const body = await fetchChainCampaigns();
      const mine = (body.campaigns as Campaign[])
        .filter((c) => (c.brandAddress ?? "").toLowerCase() === address.toLowerCase())
        .sort((a, b) => b.createdAt - a.createdAt);
      return mine[0] ?? null;
    } catch {
      return null;
    }
  };

  const connect = async () => {
    setBusy(true);
    await wallet.connect();
    const address = wallet.account ?? (await readAccount());
    if (!address) {
      setBusy(false);
      return;
    }

    const existing = await findOnChain(address);
    if (existing) {
      /* 돌아온 광고주다. 온보딩을 다시 걷게 하지 않는다 — 이미 예치까지 한 사람이다 */
      dispatch({
        type: "SIGNUP",
        email: "",
        brandName: existing.brand || brandNameFromAddress(t, address),
        method: "wallet",
        address,
      });
      dispatch({type: "UPDATE_BRAND", patch: {onboarded: true}});
      setBusy(false);
      return;
    }

    setStep({kind: "name", address});
    setBusy(false);
  };

  const createAccount = () => {
    if (step.kind !== "name") return;
    dispatch({
      type: "SIGNUP",
      email: "",
      brandName: brandName.trim() || brandNameFromAddress(t, step.address),
      method: "wallet",
      address: step.address,
    });
    void router.push("/onboarding");
  };

  return (
    <AuthLayout
      title={su.title}
      lead={
        <>
          {su.lead1}
          <strong className="text-fg">{su.leadStrong}</strong>
          {su.lead2}
        </>
      }
      points={[
        <>
          <strong className="text-muted">{su.point1Strong}</strong>
          {su.point1Rest}
        </>,
        su.point2,
        su.point3,
        su.point4,
      ]}
      footer={
        <>
          {su.creatorPrompt}{" "}
          <Link href="/me/login" className="text-tide hover:underline">
            {su.creatorLink}
          </Link>
        </>
      }
    >
      {step.kind === "wallet" ? (
        <>
          {!wallet.checking && !wallet.available ? (
            <NoWallet
              title={t.auth.login.noWalletTitle}
              body={t.auth.login.noWalletBody}
              copyLabel={t.auth.login.noWalletCopy}
              copiedLabel={t.auth.login.noWalletCopied}
            />
          ) : (
            <Button
              size="lg"
              className="w-full"
              onClick={connect}
              disabled={busy || wallet.connecting}
            >
              {busy || wallet.connecting ? t.auth.wallet.connecting : su.startWithWallet}
            </Button>
          )}
          {/*
            무엇을 확인하려고 지갑을 묻는지, 그리고 지금 돈이 나가는지.
            둘째 줄이 없으면 연결 자체를 결제로 읽고 창을 닫는다.
          */}
          <p className="mt-2.5 text-center text-[11px] leading-relaxed text-dim">
            {su.walletFirstNote}
          </p>
          <p className="mt-1 text-center text-[11px] leading-relaxed text-muted">
            {su.walletFirstCost}
          </p>
          {wallet.available ? (
            <p className="mt-1 text-center text-[11px] leading-relaxed text-dim">{su.autoAddChain}</p>
          ) : null}
          {wallet.error ? (
            <p className="mt-2 text-center text-[11px] text-alert">
              {walletErrorText(t, wallet.error)}
            </p>
          ) : null}
        </>
      ) : (
        <>
          {/* 처음 오는 지갑이다. 연결된 주소를 보여줘야 어느 지갑으로 만드는지 안다 */}
          <p className="mb-4 rounded-lg bg-fg/4 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
            {su.newWallet}
            <span className="mt-0.5 block font-mono text-[11px] break-all text-fg">
              {step.address}
            </span>
          </p>

          <Field label={su.brandNameLabel}>
            <Input
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder={su.brandNamePlaceholder}
              className="h-11"
              autoFocus
            />
          </Field>

          <Button
            size="lg"
            className="mt-4 w-full"
            onClick={createAccount}
            disabled={!brandName.trim()}
          >
            {su.createAccount}
          </Button>
        </>
      )}
    </AuthLayout>
  );
}
