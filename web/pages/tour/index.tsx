import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {Logo} from "@/components/Header";
import {Button, Card} from "@/components/ui";
import {SAMPLE_INFLUENCER_EMAIL} from "@/lib/core/seed";
import {hasSampleData, useApp} from "@/lib/core/store";
import {useT} from "@/lib/i18n";

/**
 * 둘러보기 진입.
 *
 * 예전엔 열자마자 시드를 심고 광고주 화면으로 밀어냈다. 그런데 dispatch가
 * 커밋되기 전에 이동해서, 저장된 상태가 없는 브라우저(= 처음 열어보는 사람)는
 * 로그인 화면으로 튕겼다. 효과 순서에 기대는 구조를 없앤다.
 *
 * 대신 누구로 볼지 먼저 고르게 한다. 이 서비스는 양쪽이 있고,
 * 처음 온 사람이 제일 먼저 정해야 하는 게 그거다.
 */
export default function TourPage() {
  const tr = useT().landing.misc.tour;
  const {state, dispatch, ready} = useApp();
  const router = useRouter();
  const [busy, setBusy] = useState<"brand" | "influencer" | null>(null);

  /*
   * dispatch와 이동을 같은 틱에 하지 않는다.
   * 상태가 커밋되기 전에 옮기면 도착한 화면이 "로그인 안 됨"으로 보고 도로 밀어낸다.
   * 원하는 상태가 실제로 들어온 걸 확인하고 나서 옮긴다.
   */
  useEffect(() => {
    if (busy === "brand" && state.brand) void router.push("/app");
    if (busy === "influencer" && state.session) void router.push("/me");
  }, [busy, state.brand, state.session, router]);

  const seedOnce = () => {
    /* 체인 캠페인은 세지 않는다 — 그게 들어와 있으면 시드를 건너뛰게 된다 */
    if (!hasSampleData(state)) dispatch({type: "SEED"});
  };

  const asBrand = () => {
    seedOnce();
    setBusy("brand");
  };

  const asInfluencer = () => {
    seedOnce();
    dispatch({type: "LOGIN", email: SAMPLE_INFLUENCER_EMAIL});
    setBusy("influencer");
  };

  return (
    <div className="tide-bg grid min-h-screen place-items-center px-5 py-12">
      <div className="w-full max-w-[420px]">
        <Logo />

        <h1 className="mt-8 text-[28px] leading-tight font-bold tracking-tight">{tr.title}</h1>
        <p className="mt-3 text-[14px] leading-relaxed text-muted">{tr.lead}</p>

        <Card className="mt-7 space-y-2 p-6">
          <Button size="lg" className="w-full" disabled={!ready || busy !== null} onClick={asBrand}>
            {busy === "brand" ? tr.opening : tr.asBrand}
          </Button>
          <p className="pb-2 text-center text-[11px] leading-relaxed text-dim">
            {tr.asBrandHint}
          </p>

          <Button
            size="lg"
            variant="outline"
            className="w-full"
            disabled={!ready || busy !== null}
            onClick={asInfluencer}
          >
            {busy === "influencer" ? tr.opening : tr.asCreator}
          </Button>
          <p className="text-center text-[11px] leading-relaxed text-dim">
            {tr.asCreatorHint}
          </p>
        </Card>

        <p className="mt-6 text-center text-[12px] leading-relaxed text-dim">
          {tr.note1}
          <br />
          {tr.note2}
        </p>
      </div>
    </div>
  );
}
