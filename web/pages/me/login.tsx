import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {Button, Input} from "@/components/ui";
import {useApp} from "@/lib/demo/store";

/**
 * 인플루언서 로그인.
 *
 * 대부분 텔레그램 링크를 타고 들어온다. 첫 화면에서 요구하는 건 이메일 한 칸뿐이다.
 * 지갑은 뒤에서 만들어진다 — 화면에는 언급조차 하지 않는다 (UX.md §6).
 */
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
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    // 빈 앱으로 들어오면 볼 게 없다. 광고 목록부터 세워 두고 로그인시킨다
    if (state.campaigns.length === 0) dispatch({type: "SEED"});
    dispatch({type: "LOGIN", email});
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col px-6 pt-20 pb-10">
      <div className="text-[15px] font-bold tracking-tight">NARU</div>

      <h1 className="mt-8 text-[27px] leading-snug font-bold tracking-tight">
        달성한 만큼
        <br />
        바로 정산받으세요
      </h1>
      <p className="mt-3 text-[14px] leading-relaxed text-muted">
        광고주가 미리 예치해놓은 대금을 목표를 달성하는 즉시 정산받아요.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-3">
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="이메일 주소"
          className="h-13"
          autoComplete="email"
          required
        />
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "들어가는 중…" : "시작하기"}
        </Button>
      </form>

      <p className="mt-auto pt-10 text-center text-[12px] leading-relaxed text-dim">
        앱 설치나 복잡한 설정이 필요하지 않습니다.
      </p>
    </div>
  );
}
