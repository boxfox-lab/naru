import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {AuthLayout, Divider, SsoPending} from "@/components/auth";
import {Button, Field, Input} from "@/components/ui";
import {brandNameFromAddress} from "@/lib/auth";
import {getInjectedProvider} from "@/lib/chain";
import {useApp} from "@/lib/core/store";
import {useWallet} from "@/hooks/useWallet";
import {useT} from "@/lib/i18n";
import {walletErrorText} from "@/lib/i18n/format";

/**
 * 광고주 가입 — 크리에이터(`/me/login`)와 같은 뼈대(`components/auth`)를 쓴다.
 *
 * 다른 건 살아 있는 방법이 반대라는 것뿐이다. 광고주는 지갑으로 들어오고
 * 나머지가 대기 중이지만, 크리에이터는 이메일이 유일하게 동작한다.
 * 광고주에게 지갑을 먼저 묻는 이유는 예치 트랜잭션에 본인이 서명하기 때문이다.
 */

export default function SignupPage() {
  const t = useT();
  const su = t.auth.signup;
  const {state, dispatch, ready} = useApp();
  const router = useRouter();
  const wallet = useWallet();
  const [brandName, setBrandName] = useState("");
  const [busy, setBusy] = useState(false);

  /**
   * 이미 계정이 있으면 가입 폼을 다시 보여주지 않는다.
   * `AppShell`이 브랜드 없는 사람을 여기로 밀어내므로 이 화면은 로그인 자리도 겸한다 —
   * 돌아온 사람에게 `계정 만들기`를 다시 읽히면 계정이 날아간 것으로 읽힌다.
   */
  useEffect(() => {
    if (!ready || !state.brand) return;
    void router.replace(state.brand.onboarded ? "/app" : "/onboarding");
  }, [ready, state.brand, router]);

  /**
   * 지갑으로 들어오면 이메일을 묻지 않는다. 브랜드명은 주소에서 임시로 만들고
   * 온보딩에서 고치게 한다 — 첫 화면에서 입력을 두 개나 요구하지 않는다.
   */
  const startWithWallet = async () => {
    setBusy(true);
    await wallet.connect();
    const address = wallet.account ?? (await readAccount());
    if (!address) {
      setBusy(false);
      return;
    }
    dispatch({
      type: "SIGNUP",
      email: "",
      brandName: brandName.trim() || brandNameFromAddress(t, address),
      method: "wallet",
      address,
    });
    void router.push("/onboarding");
  };

  /* connect() 직후에는 훅 상태가 아직 안 돌아왔다. 한 번 더 직접 읽는다 */
  const readAccount = async () => {
    const provider = getInjectedProvider();
    if (!provider) return null;
    const accounts = (await provider.request({method: "eth_accounts"})) as string[];
    return accounts?.[0] ?? null;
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
      ]}
      footer={
        <>
          {su.tourPrompt}{" "}
          <Link href="/tour" className="text-tide hover:underline">
            {su.tourLink}
          </Link>
          <br />
          {su.creatorPrompt}{" "}
          <Link href="/me/login" className="text-tide hover:underline">
            {su.creatorLink}
          </Link>
        </>
      }
    >
      {/* 주소에서 만든 이름은 온보딩에서 못 고친다. 여기서 받아 둔다 */}
      <Field label={su.brandNameLabel}>
        <Input
          value={brandName}
          onChange={(e) => setBrandName(e.target.value)}
          placeholder={su.brandNamePlaceholder}
          className="h-11"
        />
      </Field>

      <Button
        size="lg"
        className="mt-4 w-full"
        onClick={startWithWallet}
        disabled={busy || wallet.connecting || !wallet.available || !brandName.trim()}
      >
        {!wallet.available
          ? t.auth.wallet.notFound
          : wallet.connecting
            ? t.auth.wallet.connecting
            : su.startWithWallet}
      </Button>
      <p className="mt-2 text-center text-[11px] leading-relaxed text-dim">{su.autoAddChain}</p>
      {wallet.error ? (
        <p className="mt-2 text-center text-[11px] text-alert">{walletErrorText(t, wallet.error)}</p>
      ) : null}

      <Divider>{su.comingSoon}</Divider>
      <SsoPending items={su.pending} />
      <p className="mt-3 text-center text-[11px] leading-relaxed text-dim">{su.pendingNote}</p>
    </AuthLayout>
  );
}
