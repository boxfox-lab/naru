import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {Logo} from "@/components/Header";
import {Divider, SsoPending} from "@/components/auth";
import {Button, Card, Field, Input} from "@/components/ui";
import {useApp} from "@/lib/demo/store";

/**
 * 인플루언서 로그인 — 광고주(`/signup`)와 같은 뼈대.
 *
 * 다른 건 살아 있는 방법이 반대라는 것뿐이다. 광고주는 지갑으로 들어오고
 * 나머지가 대기 중이지만, 인플루언서는 이메일이 유일하게 동작한다.
 *
 * 여기서 지갑을 묻지 않는 건 아직 안 만들어서가 아니다. 지갑·가스·서명은
 * 인플루언서 화면에 한 번도 등장하지 않는다 (UX.md §6). 지갑은 뒤에서 만들어진다.
 *
 * 대기 목록 맨 위가 텔레그램인 이유: 대부분 텔레그램 링크를 타고 들어온다.
 */

const PENDING = [
  {id: "telegram" as const, label: "텔레그램으로 계속"},
  {id: "google" as const, label: "Google로 계속"},
  {id: "apple" as const, label: "Apple로 계속"},
];

/** 둘러보기용 계정 — 광고주 쪽 `/demo`와 같은 자리 */
const SAMPLE_EMAIL = "ana.luiza@example.com";

export default function MeLoginPage() {
  const {state, dispatch, ready} = useApp();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && state.session) void router.replace("/me");
  }, [ready, state.session, router]);

  /**
   * 여기서 직접 router.replace를 부르지 않는다.
   * dispatch와 같은 틱에 이동하면 세션이 반영되기 전에 /me가 뜨고,
   * MeShell이 "로그인 안 됨"으로 보고 도로 밀어낸다 (간헐적으로 로그인이 멈춘다).
   * 이동은 위 effect가 세션을 확인한 뒤에만 한다.
   */
  const start = (address: string) => {
    setBusy(true);
    // 빈 앱으로 들어오면 볼 게 없다. 광고 목록부터 세워 두고 로그인시킨다
    if (state.campaigns.length === 0) dispatch({type: "SEED"});
    dispatch({type: "LOGIN", email: address});
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(email);
  };

  return (
    <div className="tide-bg grid min-h-screen place-items-center px-5 py-12">
      <div className="w-full max-w-[420px]">
        <Link href="/" className="mb-8 inline-block">
          <Logo />
        </Link>

        <h1 className="text-[28px] leading-tight font-bold tracking-tight">인플루언서로 시작하기</h1>
        <p className="mt-3 text-[14px] leading-relaxed text-muted">
          광고주가 미리 예치해놓은 대금을 조회수, 방문, 앱설치, 구매 등{" "}
          <strong className="text-fg">제시된 목표를 달성하는 즉시</strong> 정산받아요.
        </p>

        <Card className="mt-7 p-6">
          <form onSubmit={submit}>
            <Field label="이메일 주소">
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="hello@example.com"
                className="h-11"
                autoComplete="email"
                required
              />
            </Field>

            <Button type="submit" size="lg" className="mt-4 w-full" disabled={busy}>
              {busy ? "들어가는 중…" : "이메일로 시작"}
            </Button>
          </form>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-dim">
            앱 설치나 복잡한 설정이 필요하지 않습니다
          </p>

          <Divider>곧 열립니다</Divider>
          <SsoPending items={PENDING} />
          <p className="mt-3 text-center text-[11px] leading-relaxed text-dim">
            쓰시던 계정으로 바로 들어오는 방법을 준비하고 있습니다
          </p>
        </Card>

        <div className="mt-6 space-y-2 text-[12px] leading-relaxed text-dim">
          <p>
            ✓ 참여 <strong className="text-muted">수수료가 없습니다</strong>
          </p>
          <p>✓ 대금은 광고가 열릴 때 이미 예치돼 있습니다</p>
          <p>✓ 목표를 달성하면 승인이나 대기 없이 바로 정산됩니다</p>
        </div>

        <p className="mt-8 text-center text-[12px] leading-relaxed text-dim">
          둘러보기만 하시겠어요?{" "}
          <button
            type="button"
            onClick={() => start(SAMPLE_EMAIL)}
            className="text-tide hover:underline"
          >
            바로 둘러보기
          </button>
          <br />
          광고주 쪽이신가요?{" "}
          <Link href="/signup" className="text-tide hover:underline">
            광고주로 시작하기
          </Link>
        </p>
      </div>
    </div>
  );
}
