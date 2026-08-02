import {useRouter} from "next/router";
import {useMemo} from "react";
import MeShell from "@/components/me/MeShell";
import TempGauge from "@/components/TempGauge";
import {Button, Card} from "@/components/ui";
import {useApp, useMe, useMyCampaigns, won} from "@/lib/demo/store";

/**
 * 내 기록.
 *
 * 이 화면의 쓸모는 하나다 — 다음 광고에서 더 좋은 조건을 받는 근거.
 * 그래서 온도와 완주 기록을 같이 놓는다. 숫자 뒤에 실제 광고 이름이 붙어야
 * "이 사람이 뭘 했는지"가 읽힌다.
 */
export default function ProfilePage() {
  const {state, dispatch} = useApp();
  const {me} = useMe();
  const {done} = useMyCampaigns();
  const router = useRouter();

  const records = useMemo(() => {
    if (!me) return [];
    return done
      .map((row) => {
        /* 언제 마쳤는지는 마지막 정산일로 본다. 캠페인 종료일은 따로 들고 있지 않다 */
        const last = state.payouts
          .filter((p) => p.campaignId === row.campaign.id && p.influencerId === me.id)
          .reduce((max, p) => Math.max(max, p.at), 0);
        return {
          id: row.campaign.id,
          title: row.campaign.title,
          brand: row.campaign.brand,
          earned: row.earned,
          when: last
            ? new Date(last).toLocaleDateString("ko-KR", {year: "numeric", month: "long"})
            : "완주",
        };
      })
      .sort((a, b) => b.earned - a.earned);
  }, [done, me, state.payouts]);

  if (!me) return <MeShell title="내 기록">{null}</MeShell>;

  const total = state.payouts
    .filter((p) => p.influencerId === me.id)
    .reduce((s, p) => s + p.amount, 0);

  const signOut = () => {
    dispatch({type: "SIGN_OUT"});
    void router.replace("/me/login");
  };

  return (
    <MeShell title="내 기록">
      <Card className="p-6">
        <div className="flex items-center gap-3">
          <span
            className="grid size-12 shrink-0 place-items-center rounded-full text-[17px] font-bold text-ink"
            style={{background: `hsl(${me.hue} 60% 62%)`}}
          >
            {me.name[0]}
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-bold text-fg">{me.name}</div>
            <div className="truncate text-[12px] text-dim">
              {me.handle} · {me.countryFlag} {me.city}
            </div>
          </div>
        </div>

        <div className="mt-6">
          <TempGauge temp={me.temp} />
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-dim">
          광고를 끝까지 마치면 오르고, 게시물을 약속보다 일찍 지우면 내려갑니다.
          온도가 높을수록 조건이 좋은 광고에 들어갈 수 있어요.
        </p>
      </Card>

      {/* 금액이 들어가는 칸이라 3단이면 좁다. 좁은 화면에서는 2단 */}
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          {k: "완주", v: `${me.completed + records.length}건`},
          {k: "게시물 유지율", v: `${me.retentionRate}%`},
          {k: "누적 정산", v: won(total)},
        ].map((s) => (
          <Card key={s.k} className="px-3 py-4 text-center">
            <div className="tnum text-[15px] font-bold text-fg">{s.v}</div>
            <div className="mt-1 text-[10px] text-dim">{s.k}</div>
          </Card>
        ))}
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-[13px] font-semibold text-fg">끝까지 마친 광고</h2>
        {records.length === 0 ? (
          <Card className="px-5 py-10 text-center text-[12px] text-dim">
            광고를 하나 마치면 여기부터 쌓여요
          </Card>
        ) : (
          <Card className="divide-y divide-line">
            {records.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-fg">{r.title}</div>
                  <div className="text-[11px] text-dim">
                    {r.brand} · {r.when}
                  </div>
                </div>
                <div className="tnum shrink-0 text-[13px] font-semibold text-tide">
                  {won(r.earned)}
                </div>
              </div>
            ))}
          </Card>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-dim">
          이 기록은 NARU를 떠나도 계속 내 것으로 남습니다. 다음 브랜드에게 그대로 보여줄 수 있어요.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-[13px] font-semibold text-fg">계정</h2>
        <Card className="divide-y divide-line">
          <div className="flex items-center justify-between gap-3 px-5 py-3.5">
            <span className="text-[12px] text-dim">이메일</span>
            <span className="truncate text-[13px] text-fg">{state.sessionEmail ?? me.email}</span>
          </div>
          <div className="flex items-center justify-between gap-3 px-5 py-3.5">
            <span className="text-[12px] text-dim">받는 계좌</span>
            <span className="text-[13px] text-fg">
              {me.payout?.last4 ? `${me.payout.bank} ···${me.payout.last4}` : "아직 등록 전"}
            </span>
          </div>
        </Card>

        <Button variant="ghost" size="sm" className="mt-4 w-full" onClick={signOut}>
          로그아웃
        </Button>

        {/*
          반복 시연용 — 승인·지급·출금은 되돌릴 방법이 없다 (UX.md §3.4).
          헤더에 있었는데, 매 화면 맨 위에 붙어 있으니 앱 전체가 시연용으로 읽혔다.
          시드 데이터를 들고 있는 계정에만 보인다.
        */}
        {state.campaigns.some((c) => c.id === "cmp_seed") ? (
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 w-full text-dim"
            onClick={() => dispatch({type: "SEED"})}
          >
            데모 데이터 초기화
          </Button>
        ) : null}
      </section>
    </MeShell>
  );
}
