import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useMemo, useState} from "react";
import MeShell from "@/components/me/MeShell";
import TempGauge from "@/components/TempGauge";
import {Button, Card, Input} from "@/components/ui";
import {shortHash} from "@/lib/chain";
import {bindPayoutAddress, bindReason, closeSession, currentSession} from "@/lib/identity/creatorSession";
import {useApp, useMe, useMyCampaigns} from "@/lib/core/store";
import {amountText, resolveToken, won} from "@/lib/core/tokens";
import {BCP47, useLocale, useT} from "@/lib/i18n";
import {apiErrorText, platformName} from "@/lib/i18n/format";
import {linkCode} from "@/lib/identity/link";
import {LINKABLE_CHOICES, PLATFORM_CHOICES, type PlatformChoice} from "@/lib/observe/catalog";
import {linkAccount, type AccountLink} from "@/remotes";
import type {Influencer} from "@/lib/core/types";

/**
 * 계정 연결 — 매체를 가리지 않는다.
 *
 * 우리가 준 코드를 그 계정에 한 번 남기게 하고(게시물 또는 소개글), 서버가 읽어
 * 확인한다. Farcaster 는 계정에 이미 붙어 있는 지갑을 대조하므로 코드가 없다.
 * 이게 없으면 게시물 제출에서 "이 사람이 올렸다"를 말할 수 없다 (UX.md §8.2).
 *
 * ⚠️ **매체를 서버에 보내지 않는다.** 아래 선택은 안내 문구를 고르는 것뿐이고,
 * 실제 매체는 서버가 주소의 호스트에서 정한다 — 보내면 주소와 다른 매체를 주장할
 * 수 있다.
 */
function AccountLinkPanel({address}: {address: string | null}) {
  const t = useT();
  const P = t.me.profile.link;
  const {dispatch} = useApp();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<PlatformChoice>(LINKABLE_CHOICES[0]!);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** 서버가 아는 연결 상태. 로컬 저장소가 아니라 이걸 진실로 삼는다 */
  const [links, setLinks] = useState<AccountLink[]>([]);
  /** 서버가 그걸 **못 읽었다**. 비어 있는 것과 다르게 말해야 한다 */
  const [unknown, setUnknown] = useState(false);

  /*
   * 코드는 **주소 + 매체**에서 나온다. 주소로 만들어야 다시 로그인해도 같은
   * 코드고, 매체를 섞어야 X 에 올린 코드로 텔레그램을 인증하지 못한다.
   */
  const code = address ? linkCode(choice.platform, address) : null;

  /*
   * 서버에 물어서 연결 상태를 정한다.
   *
   * ⚠️ 전에는 로컬 저장소를 보고 "연결됨" 을 띄웠다. 세션이 만료되면 서버는
   * 연결을 잊는데 화면은 계속 연결됐다고 해서, 정산에서 원인 모르게 막혔다.
   */
  useEffect(() => {
    void currentSession().then((s) => {
      if (!s) return;
      /*
       * ⚠️ 못 읽었으면 빈 목록으로 받지 않는다. 받으면 이미 인증한 사람에게
       * "아직 연결한 계정이 없어요" 를 띄우게 된다 — 인증이 풀린 게 아니라
       * 그 순간 체인을 못 읽은 것이라, 다시 인증해도 원인과 무관하다.
       */
      if (s.linksUnreadable) {
        setUnknown(true);
        return;
      }
      setUnknown(false);
      setLinks(s.links ?? []);
      /*
       * 프로필에도 적는다. 참여 자격 판정이 프로필의 팔로워를 보기 때문에,
       * 다른 브라우저에서 다시 로그인했을 때도 여기서 되찾아야 광고가 안 잠긴다.
       */
      if (s.xHandle) dispatch({type: "LINK_X", handle: s.xHandle, followers: s.followers ?? null});
    });
  }, [dispatch]);

  const verify = async () => {
    setBusy(true);
    setNote(null);
    const r = await linkAccount(url.trim());
    setBusy(false);

    if (r.status === "linked") {
      setLinks((prev) => [
        ...prev.filter((l) => l.platform.toLowerCase() !== r.platform.toLowerCase()),
        {platform: r.platform, handle: r.handle, followers: r.followers ?? 0},
      ]);
      /* 방금 하나는 확실히 안다. 다만 목록 전체를 안다는 뜻은 아니다 */
      setUnknown(false);
      /* X 만 프로필에 적는다 — 화면의 X 전용 경로가 아직 그 값을 본다 */
      if (r.platform.toLowerCase() === "x") {
        dispatch({type: "LINK_X", handle: r.handle, followers: r.followers});
      }
      setUrl("");
      setOpen(false);
      /* 체인 기록이 안 됐으면 그것도 알려 준다. 확인은 됐지만 반쪽이다 */
      if (!r.onchain) setNote(P.onchainFailed);
      return;
    }
    /*
     * ⚠️ **매체는 서버가 주소의 호스트로 정한다** (`adapterForUrl`). 아래 칩은
     * 사람이 따로 고른 것이라 둘이 갈릴 수 있다 — 칩을 X 에 둔 채 텔레그램 글
     * 주소를 넣는 것이 흔한 경우다. 갈린 채로 안내하면 화면이 **한 번도 보여준
     * 적 없는 코드**를 두고 "거기에 이 코드가 없어요" 라고 말하고, 시키는 대로
     * 다시 해도 영영 안 풀린다. 서버가 판정한 매체로 화면을 맞춘 뒤 안내한다.
     */
    const routed = ("platform" in r ? r.platform : null) ?? null;
    const detected = routed ? PLATFORM_CHOICES.find((c) => c.platform === routed) : undefined;
    if (detected && detected.platform !== choice.platform) setChoice(detected);

    if (r.status === "deleted") return setNote(P.deleted);
    if (r.status === "unavailable") return setNote(P.unreadable);
    if (r.status === "no_code") {
      const shown = address ? linkCode(detected?.platform ?? choice.platform, address) : "";
      return setNote(P.noCode(shown));
    }
    /* 나머지는 전부 서버가 코드를 준다 — 문장은 사전이 만든다 */
    setNote(apiErrorText(t, r as {code?: string}, P.failed));
  };

  const guide = P.guide[
    choice.ownership === "wallet_proof" ? "wallet" : choice.ownership === "bio_code" ? "bio" : "post"
  ](platformName(t, choice.platform));

  return (
    <div className="px-5 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] text-dim">{P.label}</span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          disabled={!address}
          className="text-[13px] text-tide underline-offset-2 hover:underline disabled:text-dim"
        >
          {!address ? P.needWallet : open ? P.collapse : links.length > 0 ? P.add : P.verify}
        </button>
      </div>

      {links.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {links.map((l) => (
            <li key={l.platform} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] text-muted">{platformName(t, l.platform)}</span>
              <span className="text-[13px] text-tide">
                {l.handle} · {P.verified}
                {l.followers > 0 ? (
                  <span className="tnum ml-1 text-muted">
                    {P.followers(l.followers.toLocaleString("en-US"))}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : !open ? (
        <p className="mt-2 text-[11px] text-dim">
          {!address ? P.needWalletBody : unknown ? P.unknown : P.none}
        </p>
      ) : null}

      {open && code ? (
        <div className="mt-3 rounded-lg border border-line bg-ink/40 p-3">
          <p className="text-[12px] text-dim">{P.choose}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {LINKABLE_CHOICES.map((c) => (
              <button
                key={c.platform}
                type="button"
                onClick={() => setChoice(c)}
                className={`rounded-md border px-2 py-1 text-[12px] ${
                  c.platform === choice.platform
                    ? "border-tide text-tide"
                    : "border-line text-muted hover:text-fg"
                }`}
              >
                {platformName(t, c.platform)}
              </button>
            ))}
          </div>

          <p className="mt-3 text-[12px] leading-relaxed text-muted">
            {guide} {P.followersNote}
          </p>

          {/* 지갑 대조로 확인하는 매체는 코드가 없다. 없는 것을 보여주지 않는다 */}
          {choice.ownership === "wallet_proof" ? null : (
            <div className="mt-2 break-all rounded-md border border-line bg-surface px-3 py-2 font-mono text-[13px] text-fg">
              {code}
            </div>
          )}

          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={choice.example}
            className="mt-2"
            inputMode="url"
          />
          {note ? <p className="mt-2 text-[11px] text-alert">{note}</p> : null}
          <Button size="sm" className="mt-2 w-full" disabled={!url.trim() || busy} onClick={verify}>
            {busy ? P.checking : P.verify}
          </Button>
          <p className="mt-2 text-[11px] leading-relaxed text-dim">
            {P.kept} {P.unsupported}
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
          <AccountLinkPanel address={boundAddress} />
          {/*
            은행 계좌 칸이 있었다. 대금은 지갑으로 직접 가므로 받을 이유가 없다 —
            받아 두면 언젠가 그리로 보내 준다는 약속이 된다 (2026-08-05에 지웠다).
          */}
        </Card>

        <Button variant="ghost" size="sm" className="mt-4 w-full" onClick={signOut}>
          {P.signOut}
        </Button>
      </section>
    </MeShell>
  );
}
