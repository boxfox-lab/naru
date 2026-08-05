import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {AuthLayout, Divider, SsoPending} from "@/components/auth";
import {Button, Field, Input} from "@/components/ui";
import {loginReason, loginWithWalletFlow, openTourSession} from "@/lib/creatorSession";
import {SAMPLE_INFLUENCER_EMAIL} from "@/lib/core/seed";
import {hasSampleData, useApp} from "@/lib/core/store";
import {useT} from "@/lib/i18n";

/**
 * 크리에이터 로그인 — 광고주(`/signup`)와 같은 뼈대(`components/auth`)를 쓴다.
 *
 * 다른 건 살아 있는 방법이 반대라는 것뿐이다. 광고주는 지갑으로 들어오고
 * 나머지가 대기 중이지만, 크리에이터는 이메일이 유일하게 동작한다.
 *
 * 여기서 지갑을 묻지 않는 건 아직 안 만들어서가 아니다. 지갑·가스·서명은
 * 크리에이터 화면에 한 번도 등장하지 않는다 (UX.md §6). 지갑은 뒤에서 만들어진다.
 *
 * 대기 목록 맨 위가 텔레그램인 이유: 대부분 텔레그램 링크를 타고 들어온다.
 */

export default function MeLoginPage() {
  const t = useT();
  const lg = t.auth.login;
  const {state, dispatch, ready} = useApp();
  const router = useRouter();
  const [busy, setBusy] = useState<"wallet" | "tour" | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (ready && state.session) void router.replace("/me");
  }, [ready, state.session, router]);

  /**
   * 여기서 직접 router.replace를 부르지 않는다.
   * dispatch와 같은 틱에 이동하면 세션이 반영되기 전에 /me가 뜨고,
   * MeShell이 "로그인 안 됨"으로 보고 도로 밀어낸다 (간헐적으로 로그인이 멈춘다).
   * 이동은 위 effect가 세션을 확인한 뒤에만 한다.
   */
  /**
   * 지갑으로 로그인.
   *
   * 서명 한 번이면 끝이다 — 서버가 준 1회용 nonce 를 서명하고, 그 주소가 세션에
   * 들어간다. 대금 받을 주소도 그 주소라 따로 묶는 단계가 없다.
   */
  const withWallet = async () => {
    setBusy("wallet");
    setNote(null);
    const r = await loginWithWalletFlow();
    if (!r.ok) {
      setBusy(null);
      return setNote(loginReason(t, r));
    }
    /*
     * 표본 데이터를 심지 않는다.
     *
     * 전에는 "빈 앱으로 들어오면 볼 게 없다"고 여기서도 시드를 깔았다. 그 결과
     * 실제 지갑으로 들어온 사람의 상태에 남의 캠페인·정산 내역이 섞이고,
     * 계정 화면에는 `둘러보기 데이터 초기화` 버튼까지 떴다. 둘러보기는 따로 있다
     * (`withTour`). 진짜 계정은 비어 있는 게 맞다 — 광고 목록은 체인에서 온다.
     */
    dispatch({type: "LOGIN_WALLET", id: r.id, address: r.address});
  };

  /** 둘러보기 — 표본 프로필로 화면만 본다. 주소가 없어 온체인은 못 한다 */
  const withTour = () => {
    setBusy("tour");
    setNote(null);
    if (!hasSampleData(state)) dispatch({type: "SEED"});
    void openTourSession(SAMPLE_INFLUENCER_EMAIL);
    dispatch({type: "LOGIN", email: SAMPLE_INFLUENCER_EMAIL});
  };

  return (
    <AuthLayout
      title={lg.title}
      lead={
        <>
          {lg.lead1}
          <strong className="text-fg">{lg.leadStrong}</strong>
          {lg.lead2}
        </>
      }
      points={[
        <>
          {lg.point1a}
          <strong className="text-muted">{lg.point1Strong}</strong>
        </>,
        lg.point2,
        lg.point3,
      ]}
      footer={
        <>
          {lg.tourPrompt}{" "}
          <button type="button" onClick={withTour} className="text-tide hover:underline">
            {lg.tourLink}
          </button>
          <br />
          {lg.brandPrompt}{" "}
          <Link href="/signup" className="text-tide hover:underline">
            {lg.brandLink}
          </Link>
        </>
      }
    >
      <Button size="lg" className="w-full" onClick={withWallet} disabled={busy !== null}>
        {busy === "wallet" ? lg.signing : lg.startWithWallet}
      </Button>
      {note ? (
        <p className="mt-3 rounded-lg border border-alert/30 bg-alert/8 p-3 text-[12px] leading-relaxed text-alert">
          {note}
        </p>
      ) : (
        <p className="mt-2 text-center text-[11px] leading-relaxed text-dim">
          {lg.signOnce}
        </p>
      )}

      <Divider>{lg.comingSoon}</Divider>
      <SsoPending items={lg.pending} />
      <p className="mt-3 text-center text-[11px] leading-relaxed text-dim">{lg.pendingNote}</p>
    </AuthLayout>
  );
}
