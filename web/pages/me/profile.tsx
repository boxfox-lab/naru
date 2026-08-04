import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useMemo, useState} from "react";
import MeShell from "@/components/me/MeShell";
import TempGauge from "@/components/TempGauge";
import {Button, Card, Input} from "@/components/ui";
import {shortHash} from "@/lib/chain";
import {bindPayoutAddress, bindReason, currentSession, linkX} from "@/lib/creatorSession";
import {useApp, useMe, useMyCampaigns} from "@/lib/core/store";
import {amountText, resolveToken, won} from "@/lib/core/tokens";
import {xLinkCode} from "@/lib/xLink";
import type {Influencer} from "@/lib/core/types";

/**
 * X 계정 연결.
 *
 * 우리가 준 코드를 그 계정으로 한 번 올리게 하고, 그 게시물을 읽어 작성자를 묶는다.
 * 이게 없으면 게시물 제출에서 "이 사람이 올렸다"를 말할 수 없다 (UX.md §8.2).
 */
function XLinkPanel({me, address}: {me: Influencer; address: string | null}) {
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
      if (!r.onchain) setNote("계정은 확인됐지만 체인에 기록하지 못했어요. 정산 전에 다시 시도해 주세요.");
      return;
    }
    if (r.status === "no_wallet") return setNote(r.reason);
    if (r.status === "deleted") return setNote("그 주소에 게시물이 없어요.");
    if (r.status === "no_code") {
      return setNote(`그 게시물에 ${code} 가 없어요. 코드를 넣어서 올린 글의 주소를 넣어주세요.`);
    }
    if (r.status === "unavailable") {
      return setNote("지금은 X에서 읽지 못했어요. 잠시 뒤 다시 해주세요.");
    }
    setNote(r.status === "error" ? r.reason : "확인하지 못했어요.");
  };

  if (linked) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
        <span className="text-[12px] text-dim">X 계정</span>
        <span className="text-[13px] text-tide">
          @{linked.handle} · 확인됨
          {linked.followers !== null ? (
            <span className="tnum ml-1 text-muted">
              팔로워 {linked.followers.toLocaleString()}
            </span>
          ) : null}
        </span>
      </div>
    );
  }

  return (
    <div className="px-5 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] text-dim">X 계정</span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          disabled={!address}
          className="text-[13px] text-tide underline-offset-2 hover:underline disabled:text-dim"
        >
          {!address ? "지갑 연결 먼저" : open ? "접기" : "인증하기"}
        </button>
      </div>

      {!address ? (
        <p className="mt-2 text-[11px] leading-relaxed text-dim">
          위에서 지갑을 먼저 연결해 주세요. 계정 인증을 그 주소에 묶어 둬요.
        </p>
      ) : null}

      {open && code ? (
        <div className="mt-3 rounded-lg border border-line bg-ink/40 p-3">
          <p className="text-[12px] leading-relaxed text-muted">
            아래 코드를 넣은 글을 내 X 계정으로 올리고, 그 글 주소를 넣어주세요. 그 계정에
            글을 쓸 수 있는 사람만 올릴 수 있으니 이걸로 본인 확인이 돼요. 팔로워 수도 그때
            같이 읽어 두니 직접 적을 건 없어요.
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
            {busy ? "확인 중…" : "인증하기"}
          </Button>
          <p className="mt-2 text-[11px] leading-relaxed text-dim">
            확인 결과가 체인에 남아서 다시 로그인해도 인증이 유지돼요. 올린 글은 지워도 돼요.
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
    if (!r.ok) return setNote(bindReason(r));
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
        <span className="text-[12px] text-dim">대금 받을 지갑</span>
        {linked ? (
          <span className="font-mono text-[12px] text-tide">{shortHash(linked, 8, 6)}</span>
        ) : (
          <button
            type="button"
            onClick={connect}
            disabled={busy}
            className="text-[13px] text-tide underline-offset-2 hover:underline"
          >
            {busy ? "연결 중…" : "연결하기"}
          </button>
        )}
      </div>
      {note ? <p className="mt-2 text-[11px] leading-relaxed text-alert">{note}</p> : null}
      {!linked && !note ? (
        <p className="mt-2 text-[11px] leading-relaxed text-dim">
          지갑으로 로그인하시면 그 주소로 대금이 들어와요. 둘러보기 중에는 연결할 수 없어요.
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

  /* 광고마다 정산 토큰이 달라서 누적 정산만 환산값이다. 그 사실을 카드에 적는다 */
  const stats: {k: string; v: string; hint?: string}[] = [
    {k: "완주", v: `${me.completed + records.length}건`},
    {k: "게시물 유지율", v: `${me.retentionRate}%`},
    {k: "누적 정산", v: won(total), hint: "원화 환산"},
  ];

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
          광고를 끝까지 마치면 오르고, 게시물을 약속보다 일찍 지우면 내려가요.
          온도가 높을수록 조건이 좋은 광고에 들어갈 수 있어요.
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
                  {amountText(r.earned, r.token)}
                </div>
              </div>
            ))}
          </Card>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-dim">
          이 기록은 NARU를 떠나도 계속 내 것으로 남아요. 다음 광고주에게 그대로 보여줄 수 있어요.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-[13px] font-semibold text-fg">계정</h2>
        <Card className="divide-y divide-line">
          {/*
            지갑으로 들어온 사람은 이메일이 없다. 전에는 이 줄이 오른쪽만 텅 빈 채로
            남아서, 등록할 데가 없는 건지 불러오지 못한 건지 알 수 없었다.
          */}
          <div className="flex items-center justify-between gap-3 px-5 py-3.5">
            <span className="text-[12px] text-dim">이메일</span>
            {state.sessionEmail ?? me.email ? (
              <span className="truncate text-[13px] text-fg">{state.sessionEmail ?? me.email}</span>
            ) : (
              <span className="text-[13px] text-dim">지갑으로 들어와서 등록된 이메일이 없어요</span>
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
            <span className="text-[12px] text-dim">받는 계좌</span>
            {me.payout?.last4 ? (
              <span className="text-[13px] text-fg">
                {me.payout.bank} ···{me.payout.last4}
              </span>
            ) : (
              <Link href="/me/earnings" className="text-[13px] text-tide hover:underline">
                계좌 등록하기
              </Link>
            )}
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
            둘러보기 데이터 초기화
          </Button>
        ) : null}
      </section>
    </MeShell>
  );
}
