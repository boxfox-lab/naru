import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {AuthLayout, NoWallet} from "@/components/auth";
import {Button} from "@/components/ui";
import {loginReason, loginWithWalletFlow} from "@/lib/identity/creatorSession";
import {useApp} from "@/lib/core/store";
import {useWallet} from "@/hooks/useWallet";
import {safeNext} from "@/lib/utils/url";
import {useT} from "@/lib/i18n";

/**
 * 크리에이터 로그인 — 광고주(`/signup`)와 같은 뼈대(`components/auth`)를 쓴다.
 *
 * 서명 한 번으로 끝난다. 그 주소가 곧 신원이고 대금을 받을 곳이라, 따로 묶는
 * 단계가 없다.
 *
 * **어디로 가려다 왔는지 기억한다** (`?next=`). 랜딩에서 광고 카드를 눌러 온
 * 사람을 로그인 뒤에 홈으로 떨어뜨리면, 방금 보던 그 광고를 목록에서 다시
 * 찾아야 한다 — 들어온 이유가 화면에서 사라진다.
 *
 * 지갑이 없는 브라우저(텔레그램 인앱)에서는 눌리지 않는 버튼 대신 옮겨 갈
 * 방법을 준다 (`NoWallet`).
 */

export default function MeLoginPage() {
  const t = useT();
  const lg = t.auth.login;
  const {state, dispatch, ready} = useApp();
  const router = useRouter();
  const [busy, setBusy] = useState<"wallet" | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const wallet = useWallet();
  /* 로그인 뒤 돌아갈 곳. 우리 사이트 안의 경로만 받는다 */
  const next = safeNext(router.query.next);

  useEffect(() => {
    if (ready && state.session) void router.replace(next ?? "/me");
  }, [ready, state.session, next, router]);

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
    /* 진짜 계정은 비어 있는 게 맞다 — 광고 목록은 체인에서 온다 */
    dispatch({type: "LOGIN_WALLET", id: r.id, address: r.address});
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
        lg.point4,
      ]}
      footer={
        <>
          {lg.brandPrompt}{" "}
          <Link href="/signup" className="text-tide hover:underline">
            {lg.brandLink}
          </Link>
        </>
      }
    >
      {!wallet.checking && !wallet.available ? (
        <NoWallet
          title={lg.noWalletTitle}
          body={lg.noWalletBody}
          copyLabel={lg.noWalletCopy}
          copiedLabel={lg.noWalletCopied}
        />
      ) : (
        <Button size="lg" className="w-full" onClick={withWallet} disabled={busy !== null}>
          {busy === "wallet" ? lg.signing : lg.startWithWallet}
        </Button>
      )}
      {/*
        버튼 아래 안내 문구(`signOnce`)는 뺐다 (2026-08-07). 눌러 보면 알게 되는
        내용을 미리 적어 둔 것이라, 결정 직전에 읽을 이유가 없었다. 오류는 남긴다 —
        그건 안내가 아니라 지금 무슨 일이 일어났는지다.
      */}
      {note ? (
        <p className="mt-3 rounded-lg border border-alert/30 bg-alert/8 p-3 text-[12px] leading-relaxed text-alert">
          {note}
        </p>
      ) : null}
    </AuthLayout>
  );
}
