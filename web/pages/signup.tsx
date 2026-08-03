import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {AuthLayout, Divider, SsoPending} from "@/components/auth";
import {Button, Field, Input} from "@/components/ui";
import {brandNameFromAddress} from "@/lib/auth";
import {getInjectedProvider} from "@/lib/chain";
import {useApp} from "@/lib/core/store";
import {useWallet} from "@/hooks/useWallet";

/**
 * 광고주 가입 — 크리에이터(`/me/login`)와 같은 뼈대(`components/auth`)를 쓴다.
 *
 * 다른 건 살아 있는 방법이 반대라는 것뿐이다. 광고주는 지갑으로 들어오고
 * 나머지가 대기 중이지만, 크리에이터는 이메일이 유일하게 동작한다.
 * 광고주에게 지갑을 먼저 묻는 이유는 예치 트랜잭션에 본인이 서명하기 때문이다.
 */

const PENDING = [
  {id: "google" as const, label: "Google로 계속"},
  {id: "apple" as const, label: "Apple로 계속"},
  {id: "email" as const, label: "이메일로 계속"},
];

export default function SignupPage() {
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
      brandName: brandName.trim() || brandNameFromAddress(address),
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
      title="광고주 계정 만들기"
      lead={
        <>
          해외 크리에이터에게 <strong className="text-fg">성과가 확인된 만큼만</strong> 지급하세요.
          예치한 돈은 조건을 충족해야 지급됩니다.
        </>
      }
      points={[
        <>
          <strong className="text-muted">실제 지급된 금액에만</strong> 수수료가 붙습니다
        </>,
        "성과가 미달하면 남은 예치금은 돌려받습니다",
        "해외 송금 서류·환전 절차가 없습니다",
      ]}
      footer={
        <>
          둘러보기만 하시겠어요?{" "}
          <Link href="/tour" className="text-tide hover:underline">
            바로 둘러보기
          </Link>
          <br />
          크리에이터 쪽이신가요?{" "}
          <Link href="/me/login" className="text-tide hover:underline">
            크리에이터로 시작하기
          </Link>
        </>
      }
    >
      {/* 주소에서 만든 이름은 온보딩에서 못 고친다. 여기서 받아 둔다 */}
      <Field label="브랜드명">
        <Input
          value={brandName}
          onChange={(e) => setBrandName(e.target.value)}
          placeholder="예: 물결 MULGYEOL"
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
          ? "브라우저 지갑을 찾을 수 없습니다"
          : wallet.connecting
            ? "연결 중…"
            : "지갑으로 시작"}
      </Button>
      <p className="mt-2 text-center text-[11px] leading-relaxed text-dim">
        GIWA Sepolia가 자동으로 추가됩니다
      </p>
      {wallet.error ? (
        <p className="mt-2 text-center text-[11px] text-alert">{wallet.error}</p>
      ) : null}

      <Divider>곧 열립니다</Divider>
      <SsoPending items={PENDING} />
      <p className="mt-3 text-center text-[11px] leading-relaxed text-dim">
        지갑 없이 시작하는 방법을 준비하고 있습니다
      </p>
    </AuthLayout>
  );
}
