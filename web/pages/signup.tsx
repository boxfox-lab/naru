import Link from "next/link";
import {useRouter} from "next/router";
import {useState} from "react";
import {Logo} from "@/components/Header";
import {Button, Card, Field, Input} from "@/components/ui";
import {useApp} from "@/lib/demo/store";

export default function SignupPage() {
  const {dispatch} = useApp();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [brandName, setBrandName] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !brandName.trim()) return;
    setBusy(true);
    dispatch({type: "SIGNUP", email: email.trim(), brandName: brandName.trim()});
    void router.push("/onboarding");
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
          <form onSubmit={submit} className="space-y-4">
            <Field label="브랜드명">
              <Input
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="예: 물결 MULGYEOL"
                className="h-11"
                required
              />
            </Field>
            <Field label="업무용 이메일">
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="hello@yourbrand.kr"
                className="h-11"
                required
              />
            </Field>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              시작하기
            </Button>
          </form>

          <p className="mt-4 text-center text-[12px] text-dim">
            가입은 무료입니다. 캠페인을 예치할 때까지 비용이 없습니다.
          </p>
        </Card>

        <div className="mt-6 space-y-2 text-[12px] leading-relaxed text-dim">
          <p>
            ✓ 인플루언서는 <strong className="text-muted">수수료 없이</strong> 참여합니다
          </p>
          <p>✓ 성과가 미달하면 남은 예치금은 돌려받습니다</p>
          <p>✓ 해외 송금 서류·환전 절차가 없습니다</p>
        </div>

        <p className="mt-8 text-center text-[12px] text-dim">
          둘러보기만 하시겠어요?{" "}
          <Link href="/demo" className="text-tide hover:underline">
            예시 계정으로 바로 보기
          </Link>
        </p>
      </div>
    </div>
  );
}
