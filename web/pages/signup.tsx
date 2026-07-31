import Link from "next/link";
import {useRouter} from "next/router";
import {useState} from "react";
import {Logo} from "@/components/Header";
import {Button, Card, Field, Input} from "@/components/ui";
import {brandNameFromAddress} from "@/lib/auth";
import {getInjectedProvider} from "@/lib/chain";
import {useApp} from "@/lib/demo/store";
import {useWallet} from "@/lib/useWallet";

/**
 * 아직 붙일 provider가 없다. 비활성 상태로 자리만 잡아 둔다 —
 * 눌리는데 아무 일도 안 일어나는 버튼보다 낫다 (UX.md §8.1).
 * provider를 고르면 `lib/auth.ts`의 AuthResult.address만 채우면 된다.
 */
const SSO = [
  {
    id: "google",
    label: "Google로 계속",
    icon: (
      <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
        <path
          fill="currentColor"
          d="M21.35 11.1H12v3.24h5.35c-.23 1.4-1.68 4.1-5.35 4.1a5.94 5.94 0 0 1 0-11.88c1.7 0 2.84.72 3.5 1.34l2.38-2.3A9.2 9.2 0 0 0 12 2.9a9.1 9.1 0 1 0 0 18.2c5.26 0 8.73-3.7 8.73-8.9 0-.6-.06-1.05-.14-1.5z"
        />
      </svg>
    ),
  },
  {
    id: "apple",
    label: "Apple로 계속",
    icon: (
      <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
        <path
          fill="currentColor"
          d="M16.36 12.72c-.02-2.13 1.74-3.15 1.82-3.2-1-1.45-2.54-1.65-3.09-1.68-1.32-.13-2.57.77-3.24.77-.67 0-1.7-.75-2.79-.73-1.44.02-2.76.83-3.5 2.11-1.49 2.59-.38 6.42 1.07 8.52.71 1.03 1.56 2.19 2.67 2.15 1.07-.04 1.48-.69 2.77-.69 1.3 0 1.66.69 2.79.67 1.15-.02 1.88-1.05 2.59-2.09.81-1.2 1.15-2.36 1.17-2.42-.03-.01-2.24-.86-2.26-3.4zM14.3 6.4c.59-.71.99-1.7.88-2.69-.85.04-1.88.57-2.49 1.28-.55.63-1.03 1.64-.9 2.6.95.08 1.92-.48 2.51-1.19z"
        />
      </svg>
    ),
  },
  {
    id: "email",
    label: "이메일로 계속",
    icon: (
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" aria-hidden>
        <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
        <path d="m4 7.5 8 5.5 8-5.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    ),
  },
];

export default function SignupPage() {
  const {dispatch} = useApp();
  const router = useRouter();
  const wallet = useWallet();
  const [brandName, setBrandName] = useState("");
  const [busy, setBusy] = useState(false);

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
    <div className="tide-bg grid min-h-screen place-items-center px-5 py-12">
      <div className="w-full max-w-[420px]">
        <Link href="/" className="mb-8 inline-block">
          <Logo />
        </Link>

        <h1 className="text-[28px] leading-tight font-bold tracking-tight">광고주 계정 만들기</h1>
        <p className="mt-3 text-[14px] leading-relaxed text-muted">
          해외 인플루언서에게 <strong className="text-fg">성과가 확인된 만큼만</strong> 지급하세요.
          예치한 돈은 조건을 충족해야 나갑니다.
        </p>

        <Card className="mt-7 p-6">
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

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[11px] text-dim">곧 열립니다</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          {/* 아직 provider가 없다. 누르면 안 되는 버튼을 살아 있는 척 두지 않는다 */}
          <div className="space-y-2">
            {SSO.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled
                className="flex h-11 w-full cursor-not-allowed items-center justify-center gap-2.5 rounded-full border border-line bg-surface text-[14px] font-semibold text-dim opacity-60"
              >
                {s.icon}
                {s.label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-center text-[11px] leading-relaxed text-dim">
            지갑 없이 시작하는 방법을 준비하고 있습니다
          </p>
        </Card>

        <div className="mt-6 space-y-2 text-[12px] leading-relaxed text-dim">
          <p>
            ✓ 인플루언서는 <strong className="text-muted">수수료 없이</strong> 참여합니다
          </p>
          <p>✓ 성과가 미달하면 남은 예치금은 돌려받습니다</p>
          <p>✓ 해외 송금 서류·환전 절차가 없습니다</p>
        </div>

        <p className="mt-8 text-center text-[12px] leading-relaxed text-dim">
          둘러보기만 하시겠어요?{" "}
          <Link href="/demo" className="text-tide hover:underline">
            바로 둘러보기
          </Link>
          <br />
          인플루언서 쪽이신가요?{" "}
          <Link href="/me/login" className="text-tide hover:underline">
            인플루언서로 시작하기
          </Link>
        </p>
      </div>
    </div>
  );
}
