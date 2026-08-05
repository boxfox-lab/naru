import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useMemo, useState} from "react";
import MeShell from "@/components/me/MeShell";
import TempGauge from "@/components/TempGauge";
import {Button, Card, Input} from "@/components/ui";
import {shortHash} from "@/lib/chain";
import {bindPayoutAddress, bindReason, closeSession, currentSession, linkX} from "@/lib/creatorSession";
import {useApp, useMe, useMyCampaigns} from "@/lib/core/store";
import {amountText, resolveToken, won} from "@/lib/core/tokens";
import {BCP47, useLocale, useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {xLinkCode} from "@/lib/xLink";
import type {Influencer} from "@/lib/core/types";

/**
 * X 계정 연결.
 *
 * 우리가 준 코드를 그 계정으로 한 번 올리게 하고, 그 게시물을 읽어 작성자를 묶는다.
 * 이게 없으면 게시물 제출에서 "이 사람이 올렸다"를 말할 수 없다 (UX.md §8.2).
 */
function XLinkPanel({me, address}: {me: Influencer; address: string | null}) {
  const t = useT();
  const P = t.me.profile;
  const {dispatch} = useApp();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** 서버가 아는 연결 상태. 로컬 저장소가 아니라 이걸 진실로 삼는다 */
  const [linked, setLinked] = useState<{handle: string; followers: number | null} | null>(null);

  /*
   * 코드는 **주소**에서 나온다. 크리에이터 id 로 만들면 다시 로그인할 때 코드가
   * 달라져서, 이미 올려 둔 글로 재인증을 못 한다.
   */
  const code = address ? xLinkCode(address) : null;

  /*
   * 서버에 물어서 연결 상태를 정한다.
   *
   * ⚠️ 전에는 `me.xHandle`(로컬 저장소)을 보고 "연결됨" 을 띄웠다. 세션이 만료되면
   * 서버는 연결을 잊는데 화면은 계속 연결됐다고 해서, 정산에서 원인 모르게 막혔다.
   */
  useEffect(() => {
    void currentSession().then((s) => {
      if (!s?.xHandle) return;
      setLinked({handle: s.xHandle, followers: s.followers ?? null});
      /*
       * 프로필에도 적는다. 참여 자격 판정이 프로필의 팔로워를 보기 때문에,
       * 다른 브라우저에서 다시 로그인했을 때도 여기서 되찾아야 광고가 안 잠긴다.
       */
      dispatch({type: "LINK_X", handle: s.xHandle, followers: s.followers ?? null});
    });
  }, [dispatch]);

  /*
   * 코드 확인을 서버가 한다.
   *
   * 전에는 여기서 글을 읽고 코드가 들어 있는지 브라우저가 판정한 다음 핸들을
   * 저장했다. 그러면 아무 핸들이나 적어 넣을 수 있고, 그 핸들로 남의 게시물을
   * 자기 성과라고 낼 수 있다. 서버가 확인해서 서명된 세션에 적어야 지급 판정에
   * 쓸 수 있다 (`/api/session/x`).
   */
  const verify = async () => {
    setBusy(true);
    setNote(null);
    const r = await linkX(url.trim());
    setBusy(false);

    if (r.status === "linked") {
      dispatch({type: "LINK_X", handle: r.handle, followers: r.followers});
      setLinked({handle: r.handle, followers: r.followers});
      setOpen(false);
      /* 체인 기록이 안 됐으면 그것도 알려 준다. 확인은 됐지만 반쪽이다 */
      if (!r.onchain) setNote(P.x.onchainFailed);
      return;
    }
    if (r.status === "no_wallet") return setNote(apiErrorText(t, r, P.x.failed));
    if (r.status === "deleted") return setNote(P.x.deleted);
    if (r.status === "no_code") {
      return setNote(P.x.noCode(code ?? ""));
    }
    if (r.status === "unavailable") {
      return setNote(P.x.unreadable);
    }
    setNote(r.status === "error" ? apiErrorText(t, r, P.x.failed) : P.x.failed);
  };

  if (linked) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
        <span className="text-[12px] text-dim">{P.x.label}</span>
        <span className="text-[13px] text-tide">
          @{linked.handle} · 확인됨
          {linked.followers !== null ? (
            <span className="tnum ml-1 text-muted">
              {P.x.followers(linked.followers.toLocaleString("en-US"))}
            </span>
          ) : null}
        </span>
      </div>
    );
  }

  return (
    <div className="px-5 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] text-dim">{P.x.label}</span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          disabled={!address}
          className="text-[13px] text-tide underline-offset-2 hover:underline disabled:text-dim"
        >
          {!address ? P.x.needWallet : open ? P.x.collapse : P.x.verify}
        </button>
      </div>

      {!address ? (
        <p className="mt-2 text-[11px] leading-relaxed text-dim">
          {P.x.needWalletBody}
        </p>
      ) : null}

      {open && code ? (
        <div className="mt-3 rounded-lg border border-line bg-ink/40 p-3">
          <p className="text-[12px] leading-relaxed text-muted">
            {P.x.guide}
          </p>
          <div className="mt-2 rounded-md border border-line bg-surface px-3 py-2 font-mono text-[13px] text-fg">
            {code}
          </div>
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://x.com/…"
            className="mt-2"
            inputMode="url"
          />
          {note ? <p className="mt-2 text-[11px] text-alert">{note}</p> : null}
          <Button size="sm" className="mt-2 w-full" disabled={!url.trim() || busy} onClick={verify}>
            {busy ? P.x.checking : P.x.verify}
          </Button>
          <p className="mt-2 text-[11px] leading-relaxed text-dim">
            {P.x.kept}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 대금 받을 지갑.
 *
 * ⚠️ 예전에는 브라우저에서 키를 만들어 localStorage 에 넣었다. 저장소를 비우면
 * 그 주소로 받은 돈을 영영 못 꺼낸다 — 실제 대금에는 쓸 수 없는 방식이었다.
 * 이제 크리에이터 본인 지갑을 연결한다.
 *
 * 서명은 묶을 때 한 번뿐이다. 지급은 서버가 대신 부르므로 매번 서명하지 않는다.
 * 정산하는 순간에 처음 지갑을 마주치면 당황하니까 여기서 미리 연결하게 둔다.
 */
/**
 * 지갑 로그인이면 주소가 이미 세션에 있다 — 그때는 보여주기만 한다.
 * 둘러보기 세션에는 주소가 없어서 연결할 수 없다(그게 맞다. 남의 프로필로 돈을
 * 움직일 수는 없어야 한다).
 */
function PayoutWallet({me, onBound}: {me: Influencer; onBound: (a: string | null) => void}) {
  const t = useT();
  const P = t.me.profile;
  const {dispatch} = useApp();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [bound, setBound] = useState<string | null>(null);

  useEffect(() => {
    void currentSession().then((s) => setBound(s?.address ?? null));
  }, []);

  const connect = async () => {
    setBusy(true);
    setNote(null);
    const r = await bindPayoutAddress(me.id);
    setBusy(false);
    if (!r.ok) return setNote(bindReason(t, r));
    setBound(r.address);
    if (me.address !== r.address) dispatch({type: "SET_CREATOR_ADDRESS", address: r.address});
  };

  const linked = bound ?? me.address ?? null;

  /*
   * 화면에 띄우는 주소와 위로 올려보내는 주소가 같아야 한다.
   *
   * 전에는 서버 세션 주소(`bound`)만 올려보내면서 화면에는 `me.address`까지 폴백해
   * 띄웠다. 지갑 로그인 직후처럼 로컬에만 주소가 있는 동안, 이 줄에는 주소가 떠 있는데
   * 바로 아래 X 인증 줄은 `지갑 연결 먼저`로 잠겼다 — 한 카드 안에서 서로 반대말을 했다.
   */
  useEffect(() => {
    onBound(linked);
  }, [linked, onBound]);

  return (
    <div className="px-5 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] text-dim">{P.wallet.label}</span>
        {linked ? (
          <span className="font-mono text-[12px] text-tide">{shortHash(linked, 8, 6)}</span>
        ) : (
          <button
            type="button"
            onClick={connect}
            disabled={busy}
            className="text-[13px] text-tide underline-offset-2 hover:underline"
          >
            {busy ? P.wallet.connecting : P.wallet.connect}
          </button>
        )}
      </div>
      {note ? <p className="mt-2 text-[11px] leading-relaxed text-alert">{note}</p> : null}
      {!linked && !note ? (
        <p className="mt-2 text-[11px] leading-relaxed text-dim">
          {P.wallet.note}
        </p>
      ) : null}
    </div>
  );
}

/**
 * 내 기록.
 *
 * 이 화면의 쓸모는 하나다 — 다음 광고에서 더 좋은 조건을 받는 근거.
 * 그래서 온도와 완주 기록을 같이 놓는다. 숫자 뒤에 실제 광고 이름이 붙어야
 * "이 사람이 뭘 했는지"가 읽힌다.
 */
export default function ProfilePage() {
  const t = useT();
  const P = t.me.profile;
  const locale = useLocale();
  const {state, dispatch} = useApp();
  const {me} = useMe();
  const {done} = useMyCampaigns();
  const router = useRouter();
  /* 지갑 패널이 정한 주소를 계정 인증 패널이 같이 쓴다 */
  const [boundAddress, setBoundAddress] = useState<string | null>(null);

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
          /* 광고마다 정산 토큰이 다르다 */
          token: resolveToken(row.campaign.token, row.campaign.tokenRate),
          when: last
            ? new Date(last).toLocaleDateString(BCP47[locale], {year: "numeric", month: "long"})
            : P.completedFallback,
        };
      })
      .sort((a, b) => b.earned - a.earned);
  }, [done, me, state.payouts]);

  if (!me) return <MeShell title={P.title}>{null}</MeShell>;

  const total = state.payouts
    .filter((p) => p.influencerId === me.id)
    .reduce((s, p) => s + p.amount, 0);

  /* 광고마다 정산 토큰이 달라서 누적 정산만 환산값이다. 그 사실을 카드에 적는다 */
  const stats: {k: string; v: string; hint?: string}[] = [
    {k: P.statCompleted, v: P.statCompletedValue(me.completed + records.length)},
    {k: P.statRetention, v: `${me.retentionRate}%`},
    {k: P.statTotal, v: won(total), hint: P.statTotalHint},
  ];

  /*
   * 서버 쿠키를 먼저 지운다.
   *
   * 전에는 로컬 `SIGN_OUT` 만 했다. 화면은 로그아웃됐는데 쿠키에 묶인 수취 주소와
   * X 핸들은 그대로 살아 있어서, `/api/join`·`/api/payout` 이 계속 통했다 —
   * 공용 브라우저면 다음 사람이 그 세션을 쥔 채로 앉는다.
   * 서버가 못 지워도 화면 로그아웃은 그대로 간다 (`closeSession` 이 삼킨다).
   */
  const signOut = async () => {
    await closeSession();
    dispatch({type: "SIGN_OUT"});
    void router.replace("/me/login");
  };

  return (
    <MeShell title={P.title}>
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
          {P.tempNote}
        </p>
      </Card>

      {/* 금액이 들어가는 칸이라 3단이면 좁다. 좁은 화면에서는 2단 */}
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {/* hint를 적어 두고 그리지 않아서, 여러 토큰을 더한 값이 원화처럼 보이고 있었다 */}
        {stats.map((s) => (
          <Card key={s.k} className="px-3 py-4 text-center">
            <div className="tnum text-[15px] font-bold text-fg">{s.v}</div>
            <div className="mt-1 text-[10px] text-dim">{s.k}</div>
            {s.hint ? <div className="text-[10px] text-dim">{s.hint}</div> : null}
          </Card>
        ))}
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-[13px] font-semibold text-fg">{P.recordsTitle}</h2>
        {records.length === 0 ? (
          <Card className="px-5 py-10 text-center text-[12px] text-dim">
            {P.recordsEmpty}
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
                  {amountText(r.earned, r.token)}
                </div>
              </div>
            ))}
          </Card>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-dim">
          {P.portable}
        </p>
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-[13px] font-semibold text-fg">{P.accountTitle}</h2>
        <Card className="divide-y divide-line">
          {/*
            지갑으로 들어온 사람은 이메일이 없다. 전에는 이 줄이 오른쪽만 텅 빈 채로
            남아서, 등록할 데가 없는 건지 불러오지 못한 건지 알 수 없었다.
          */}
          <div className="flex items-center justify-between gap-3 px-5 py-3.5">
            <span className="text-[12px] text-dim">{P.email}</span>
            {state.sessionEmail ?? me.email ? (
              <span className="truncate text-[13px] text-fg">{state.sessionEmail ?? me.email}</span>
            ) : (
              <span className="text-[13px] text-dim">{P.noEmail}</span>
            )}
          </div>
          {/* 지갑이 먼저다 — 계정 인증 기록의 수신자가 그 주소다 */}
          <PayoutWallet me={me} onBound={setBoundAddress} />
          <XLinkPanel me={me} address={boundAddress} />
          {/*
            `아직 등록 전`은 막다른 말이었다 — 어디서 등록하는지가 없다.
            계좌는 출금할 때 받으므로 그 화면으로 보낸다.
          */}
          <div className="flex items-center justify-between gap-3 px-5 py-3.5">
            <span className="text-[12px] text-dim">{P.payoutAccount}</span>
            {me.payout?.last4 ? (
              <span className="text-[13px] text-fg">
                {me.payout.bank} ···{me.payout.last4}
              </span>
            ) : (
              <Link href="/me/earnings" className="text-[13px] text-tide hover:underline">
                {P.registerAccount}
              </Link>
            )}
          </div>
        </Card>

        <Button variant="ghost" size="sm" className="mt-4 w-full" onClick={signOut}>
          {P.signOut}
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
            {P.resetSample}
          </Button>
        ) : null}
      </section>
    </MeShell>
  );
}
