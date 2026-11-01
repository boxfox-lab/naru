import Link from "next/link";
import {useState} from "react";
import {cx} from "@/components/ui";
import {switchToGiwa, txUrl} from "@/lib/chain";
import {rawToTokenUnits} from "@/lib/chain/onchain";
import {ensureWalletProvider} from "@/lib/chain/walletConnect";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import type {Leaderboard} from "@/lib/server/projectPage";
import {loginReason, loginWithWalletFlow} from "@/lib/identity/creatorSession";
import {useApp} from "@/lib/core/store";
import {prepareClaim, submitClaim, type MissionStatusResponse} from "@/remotes";
import type {Viewer} from "./MissionModal";

/**
 * 프로젝트 페이지 오른쪽 열 — 내 계정(또는 로그인 안내) → 순위 (`🖥 대시보드 v2` 앰버 시안).
 *
 * 시안은 신원과 받을 보상을 한 판에 둔다 — 누구인지 보고 그 자리에서 받는다. 그래서
 * 계정 카드가 신원 줄 + 받을 보상 + 받기 버튼을 모두 들고 있다. 받는 흐름(서명·가스)은
 * 그대로다 (v2 · ESCROW-V2.md §3.6 · SCREENS-CLAIM.md).
 */

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * 그 자리에서 로그인 — 페이지를 옮기지 않는다 (SCREENS-ACCOUNT.md §1 원칙 1).
 * 지갑 고르기는 공용 시트(`ensureWalletProvider`)가 하고, 여기는 서명 한 번과 그 뒤 다시 읽기만 한다.
 */
export function LoginButton({viewer, label, className}: {viewer: Viewer; label: string; className: string}) {
  const t = useT();
  const {dispatch} = useApp();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{rejected: boolean; text: string} | null>(null);
  const login = async () => {
    setBusy(true);
    setNote(null);
    const r = await loginWithWalletFlow();
    setBusy(false);
    /* 취소는 고장이 아니다 — 빨강이 아니라 회색 한 줄 (SCREENS-CLAIM.md §3 과 같은 규칙) */
    if (!r.ok) return setNote({rejected: r.reason === "rejected", text: loginReason(t, r)});
    dispatch({type: "LOGIN_WALLET", id: r.id, address: r.address});
    viewer.refresh();
  };
  return (
    <div className="flex flex-1 flex-col items-stretch gap-1.5">
      <button className={className} disabled={busy} onClick={login}>
        {busy ? t.project.page.signing : label}
      </button>
      {note ? <p className={cx("text-[12px] leading-snug", note.rejected ? "text-dim" : "text-alert")}>{note.text}</p> : null}
    </div>
  );
}

/** 로그인 전 — 보트 타일 + 안내 + 앰버 연결 버튼. 상태를 아직 못 읽었으면 그리지 않는다(깜빡임 방지) */
/**
 * @param nextMember 지금 시작해 첫 적립을 받으면 몇 번째 멤버인가 — 순위표(전체)의 적립자 수 + 1.
 *   순위를 못 읽었으면 null 이고 그 줄을 그리지 않는다 (MISSIONS.md §개편 · "초기 멤버가 됐다")
 */
/** Phosphor wallet-duotone (MIT) */
const WALLET_ICON = "<g fill=\"currentColor\"><path d=\"M224 80v112a8 8 0 0 1-8 8H56a16 16 0 0 1-16-16V56a16 16 0 0 0 16 16h160a8 8 0 0 1 8 8\" opacity=\".2\"/><path d=\"M216 64H56a8 8 0 0 1 0-16h136a8 8 0 0 0 0-16H56a24 24 0 0 0-24 24v128a24 24 0 0 0 24 24h160a16 16 0 0 0 16-16V80a16 16 0 0 0-16-16m0 128H56a8 8 0 0 1-8-8V78.63A23.8 23.8 0 0 0 56 80h160Zm-48-60a12 12 0 1 1 12 12a12 12 0 0 1-12-12\"/></g>";

export function LoginCard({viewer, nextMember = null}: {viewer: Viewer; nextMember?: number | null}) {
  const t = useT().project;
  const S = t.page;
  if (viewer.status === null || viewer.status.session) return null;
  return (
    <div className="a-card px-5 py-5">
      {/* 지갑 — 미션 아이콘과 같은 Phosphor 듀오톤 · 중립 타일 (갈색 배 이미지는 결이 달랐다, 2026-11-01) */}
      <span className="flex size-11 items-center justify-center rounded-[12px] bg-surface-2 text-fg" aria-hidden>
        <svg viewBox="0 0 256 256" className="size-6" dangerouslySetInnerHTML={{__html: WALLET_ICON}} />
      </span>
      <p className="mt-4 text-[18px] font-bold text-fg">{S.loginTitle}</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{S.loginLead}</p>
      {nextMember ? (
        <p className="tnum mt-3 rounded-[12px] bg-acc-weak px-3 py-2 text-[13px] font-bold text-acc-deep">{t.ranking.nextMember(nextMember)}</p>
      ) : null}
      <div className="mt-5">
        <LoginButton
          viewer={viewer}
          label={S.loginButton}
          className="a-btn-acc flex h-14 w-full items-center justify-center rounded-[14px] text-[15px] font-bold"
        />
      </div>
    </div>
  );
}

/**
 * 받기 흐름 상태 (v2 · ESCROW-V2.md §3.6).
 * 받는 사람은 EIP-712 서명만 한다 — 받을 주소가 서명 안에 있고 우리 서버가 `claimBySig` 를 대신 내며 가스를 낸다.
 */
type Phase =
  | {kind: "idle"}
  | {kind: "wallet"}
  | {kind: "network"}
  | {kind: "sign"; i: number; n: number}
  | {kind: "record"}
  | {kind: "fail"; text: string; soft: boolean};

/**
 * 받기 — 토큰마다 서명 한 번, 우리가 `claimBySig` 를 낸다 (v2 · ESCROW-V2.md §3.6).
 * 계정 카드와 적립 내역 시트가 같이 쓴다 — 받는 길이 둘이면 문구 · 실패 처리가 갈린다.
 */
/** 받은 결과 — 받은 토큰 → 그때 받은 양(최소 단위). 받은 직후 다시 읽은 잔고가 이 값 그대로면 낡은 읽기다 */
export type ClaimDone = {amount: string; tx: string; raws?: Record<string, string>};

export function useClaim(viewer: Viewer, campaigns: Campaign[], onClaimed: (done: ClaimDone) => void, done?: ClaimDone | null) {
  const t = useT();
  const S = t.project.page;
  const A = t.project.act;
  const [phase, setPhase] = useState<Phase>({kind: "idle"});
  const session = viewer.status?.session ?? null;

  const rows = (viewer.status?.claimable ?? [])
    .filter((c) => c.raw && c.raw !== "0")
    /*
     * 받은 직후 다시 읽으면 노드가 몇 블록 뒤처져 받기 전 잔고를 그대로 줄 수 있다 — 그러면 판이 "받았어요" 대신
     * 같은 금액의 받기 버튼으로 돌아가 한 번 더 누르게 된다 (2026-10-28 실체인 QA). 방금 받은 양과 똑같은 잔고는 감춘다.
     * 그 사이 새로 적립되면 양이 달라져 다시 보인다
     */
    .filter((c) => done?.raws?.[c.token] !== c.raw)
    .map((c) => {
      const owner = campaigns.find((x) => (x.chainToken ?? x.tokenAddress ?? "").toLowerCase() === c.token);
      const decimals = owner?.tokenDecimals ?? 18;
      const num = rawToTokenUnits(BigInt(c.raw!), decimals).toLocaleString("en-US", {maximumFractionDigits: 4});
      return {token: c.token, num, symbol: owner?.token ?? "", raw: c.raw!};
    });

  const fail = (code?: string) => {
    if (code === "nothing_to_claim") viewer.refresh();
    setPhase({kind: "fail", text: A.claimFailed[code ?? ""] ?? A.claimFailed.default, soft: code === "rejected"});
  };

  const claim = async () => {
    if (!session) return;
    setPhase({kind: "wallet"});
    const claimed: string[] = [];
    const raws: Record<string, string> = {};
    let lastTx = "";
    try {
      /* 심어진 지갑이 없으면 WalletConnect 시트 — 로그인 때 연결해 뒀으면 그대로 쓴다 */
      const provider = await ensureWalletProvider();
      if (!provider) return fail("no_wallet");
      setPhase({kind: "network"});
      await switchToGiwa(provider);
      const [address] = (await provider.request({method: "eth_requestAccounts"})) as string[];
      /* 서명자는 로그인한 지갑이어야 한다 — 다르면 서명해도 `BadSignature` 다. 서명 전에 막는다 */
      if (address?.toLowerCase() !== session.address.toLowerCase()) {
        return setPhase({kind: "fail", text: S.claimWrongWallet(short(session.address), short(address ?? "0x")), soft: false});
      }
      for (const [i, r] of rows.entries()) {
        const prep = await prepareClaim(r.token, address);
        if (!prep || prep.status !== "ready" || !prep.typedData || !prep.deadline) return fail(prep?.code);
        setPhase({kind: "sign", i: i + 1, n: rows.length});
        /* 지갑이 도메인 타입을 같이 받아야 한다 (eth_signTypedData_v4) */
        const typed = {
          ...prep.typedData,
          types: {
            EIP712Domain: [
              {name: "name", type: "string"},
              {name: "version", type: "string"},
              {name: "chainId", type: "uint256"},
              {name: "verifyingContract", type: "address"},
            ],
            ...prep.typedData.types,
          },
        };
        const signature = (await provider.request({method: "eth_signTypedData_v4", params: [address, JSON.stringify(typed)]})) as string;
        setPhase({kind: "record"});
        const res = await submitClaim({token: r.token, to: address, deadline: prep.deadline, signature});
        if (res.status !== "claimed") return fail(res.code);
        claimed.push(`${r.num} ${r.symbol}`);
        raws[r.token] = r.raw;
        lastTx = res.txHash ?? lastTx;
      }
      setPhase({kind: "idle"});
      if (lastTx) onClaimed({amount: claimed.join(" · "), tx: lastTx, raws});
    } catch (err) {
      fail((err as {code?: number})?.code === 4001 ? "rejected" : undefined);
    } finally {
      /* 일부만 받고 멈췄어도 받은 만큼은 판에서 빠져야 한다 */
      if (claimed.length > 0) viewer.refresh();
    }
  };

  const working = phase.kind !== "idle" && phase.kind !== "fail";
  const label =
    phase.kind === "wallet"
      ? S.claimWallet
      : phase.kind === "network"
        ? S.claimNetwork
        : phase.kind === "sign"
          ? S.claimSign(phase.i, phase.n)
          : phase.kind === "record"
            ? S.claimRecord
            : phase.kind === "fail"
              ? S.claimRetry
              : rows.length > 1
                ? S.claimAll
                : A.claim;
  return {rows, phase, working, label, claim};
}

/**
 * 계정 카드 — 신원 카드 + 받을 보상 판 (🖥 대시보드 v2 시안 · 오른쪽 열).
 *
 * 받은 결과(`done`)는 부르는 쪽이 들고 있는다. 판이 들고 있으면 받은 뒤 잔고가 0 이 되면서
 * "받았어요 · tx" 도 같이 사라져 받혔는지 알 수 없었다 (2026-10-08 화면 QA). 모바일 · 데스크톱에
 * 판이 두 번 그려져도 결과가 하나다.
 */
export function AccountCard({
  viewer,
  campaigns,
  done,
  onClaimed,
  member = null,
}: {
  viewer: Viewer;
  campaigns: Campaign[];
  done: ClaimDone | null;
  onClaimed: (done: ClaimDone) => void;
  /** 참여 번호 — 순위표 토큰으로 처음 적립된 순서. 적립 전이거나 못 읽었으면 null 이고 아무것도 안 그린다 */
  member?: number | null;
}) {
  const t = useT();
  const S = t.project.page;
  const A = t.project.act;
  const {rows, phase, working, label, claim} = useClaim(viewer, campaigns, onClaimed, done);
  const session = viewer.status?.session;
  if (!session) return null;
  const name = viewer.xHandle ? `@${viewer.xHandle}` : short(session.address);
  /* 받을 보상이 0 일 때도 단위는 보여 준다 (시안). 미션 캠페인 토큰을 먼저 쓴다 */
  const primarySymbol = campaigns.find((c) => c.terms.some((t) => t.mission))?.token ?? campaigns[0]?.token ?? "";

  return (
    <>
      {/* 신원 — 누구로 들어와 있나 (🖥 대시보드 v2 · 오른쪽 열 맨 위) */}
      <div className="a-card flex items-center gap-3 px-5 py-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-acc-weak text-[16px] font-bold text-acc-deep">
          {(viewer.xHandle ?? session.address.slice(2)).slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-bold text-fg">{name}</span>
          {viewer.xHandle ? <span className="block font-mono text-[12px] text-dim">{short(session.address)}</span> : null}
          {member ? (
            <span title={t.project.ranking.memberHint} className="tnum mt-1 inline-flex h-6 items-center rounded-full bg-acc-weak px-2.5 text-[12px] font-bold text-acc-deep">
              {t.project.ranking.member(member)}
            </span>
          ) : null}
        </span>
        {viewer.xHandle ? (
          <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-tide/10 px-3 text-[12px] font-bold text-tide">
            <span className="size-1.5 rounded-full bg-current" />
            {S.xLinked}
          </span>
        ) : (
          <Link href="/me/profile" className="shrink-0 text-[13px] font-bold text-acc-deep">
            {S.linkX} →
          </Link>
        )}
      </div>

      {/* 받을 보상 — 받으면 그 자리에 tx (받은 결과는 부르는 쪽이 들고 있다) */}
      {done && rows.length === 0 ? (
        <div className="rounded-[14px] bg-tide/10 px-5 py-5">
          <p className="text-[13px] font-bold text-tide">{S.claimDone}</p>
          <p className="tnum mt-1.5 text-[26px] leading-none font-bold text-tide">{done.amount}</p>
          <a href={txUrl(done.tx)} target="_blank" rel="noreferrer" className="mt-2.5 inline-block text-[13px] font-bold text-tide underline">
            {S.claimTx} ↗
          </a>
        </div>
      ) : rows.length === 0 ? (
        <div className="a-card px-5 py-5">
          <p className="text-[13px] font-bold text-muted">{S.claimNone}</p>
          <p className="tnum mt-2 flex items-baseline gap-1.5">
            <span className="text-[28px] leading-none font-bold text-dim">0</span>
            {primarySymbol ? <span className="text-[13px] font-bold text-dim">{primarySymbol}</span> : null}
          </p>
          <p className="mt-2.5 text-[13px] text-dim">{S.claimNoneLead}</p>
        </div>
      ) : (
        <div className="rounded-[14px] bg-[linear-gradient(135deg,var(--color-acc-weak),color-mix(in_srgb,var(--color-acc-2)_45%,var(--color-acc-weak)))] px-5 py-5">
          <p className="text-[13px] font-bold text-fg">{S.claimNow}</p>
          {rows.length === 1 ? (
            <p className="tnum mt-1.5 flex items-baseline gap-1.5">
              <span className="text-[30px] leading-none font-extrabold tracking-tight text-fg">{rows[0].num}</span>
              <span className="text-[13px] font-bold text-muted">{rows[0].symbol}</span>
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {rows.map((r) => (
                <li key={r.token} className="tnum flex items-baseline gap-1.5">
                  <span className="text-[20px] leading-none font-extrabold text-fg">{r.num}</span>
                  <span className="text-[12px] font-bold text-muted">{r.symbol}</span>
                </li>
              ))}
            </ul>
          )}
          <button
            disabled={working}
            onClick={claim}
            aria-live="polite"
            className="mt-4 flex h-13 w-full items-center justify-center gap-2 rounded-full bg-fg text-[15px] font-bold text-white transition-colors hover:bg-fg/90 disabled:bg-fg/40"
          >
            {working ? <span className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : null}
            {label}
          </button>
          <p className="mt-3 text-[12.5px] text-muted">{A.claimHow}</p>
          {phase.kind === "fail" ? (
            <p role="alert" className={cx("mt-2 text-[13px] leading-snug", phase.soft ? "text-dim" : "font-bold text-alert")}>
              {phase.text}
            </p>
          ) : null}
        </div>
      )}
    </>
  );
}

/**
 * 순위 — **한 표** (MISSION-GAPS.md A4 · 🖥 대시보드 v2). 전에는 토큰마다 표가 따로라(KRWx · NPT) 이 미션 캠페인의 순위로
 * 안 읽혔고, 옛 글 캠페인 적립이 섞여 머리의 참여자 수와 어긋났다. 부르는 쪽이 지금 미션 캠페인의 토큰 표 하나만 준다.
 * 내 줄은 표 위 회색 판(내 순위 · 한 계단 위까지), 상위 20 밖이면 표 끝에도 한 줄.
 */
export function RankCard({board, unreadable, status}: {board: Leaderboard | null; unreadable: boolean; status: MissionStatusResponse | null}) {
  const P = useT().project;
  const R = P.ranking;
  /* 기본은 이번 주 — 늦게 온 사람도 1위를 노릴 수 있는 표가 먼저다. 주 표가 없으면(주 경계를 몰랐다) 누적만 */
  const [tab, setTab] = useState<"week" | "all">("week");
  const me = status?.session?.address?.toLowerCase() ?? null;
  const mineAll = board ? (status?.ranks?.find((r) => r.tokenAddress === board.tokenAddress) ?? null) : null;
  const weekly = tab === "week" && board?.week ? board.week : null;
  const table = weekly ?? (board ? {rows: board.rows, total: board.total} : null);
  /* 옛 서버 응답엔 주간 자리가 없다 — 그때는 내 줄을 그리지 않는다(누적 자리를 이번 주 자리로 보이게 하지 않는다) */
  const mine = weekly ? (mineAll?.week ?? null) : mineAll;
  const amount = (n: number) => n.toLocaleString("en-US", {maximumFractionDigits: 2});
  const tabButton = (key: "week" | "all", label: string) => (
    <button
      role="tab"
      aria-selected={tab === key}
      onClick={() => setTab(key)}
      className={cx("h-7 rounded-full px-3 text-[12px] font-bold transition-colors", tab === key ? "bg-fg text-white" : "bg-surface-2 text-muted hover:text-fg")}
    >
      {label}
    </button>
  );
  return (
    <div className="a-card px-5 py-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-bold text-fg">{P.rankTitle}</h2>
        {board?.week && !unreadable ? (
          <div role="tablist" className="flex gap-1">
            {tabButton("week", R.week)}
            {tabButton("all", R.all)}
          </div>
        ) : null}
      </div>
      {board ? <p className="mt-1 text-[12px] text-dim">{weekly ? R.weekSub(board.token) : P.page.rankSub(board.token)}</p> : null}
      {unreadable ? (
        <p className="mt-4 text-[13px] text-muted">{P.rankUnreadable}</p>
      ) : !board || !table || board.rows.length === 0 ? (
        <p className="mt-4 text-[13px] text-muted">{P.rankEmpty}</p>
      ) : (
        <>
          {me && mine ? (
            <div className="mt-4 rounded-[12px] bg-surface-2 px-4 py-3">
              <p className="tnum text-[14px] font-bold text-fg">{mine.rank ? P.rankMine(mine.rank, `${amount(mine.amount)} ${board.token}`) : weekly ? R.weekMineNone : P.rankMineNone}</p>
              {mine.gap !== null ? <p className="tnum mt-0.5 text-[12px] text-dim">{P.rankGap(`${amount(mine.gap)} ${board.token}`)}</p> : null}
            </div>
          ) : null}
          {table.rows.length === 0 ? (
            <p className="mt-4 text-[13px] text-muted">{R.weekEmpty}</p>
          ) : (
            <ol className="mt-2">
              {table.rows.map((row) => (
                /* 동점은 같은 순위 — 내 순위 판(`myRanks`)과 같은 셈 */
                <RankLine key={row.address} rank={table.rows.findIndex((r) => r.amount === row.amount) + 1} handle={row.handle} address={row.address} amount={amount(row.amount)} isMe={row.address === me} you={P.rankYou} />
              ))}
              {me && mine?.rank && !table.rows.some((r) => r.address === me) ? (
                <RankLine rank={mine.rank} handle={status?.session?.xHandle?.replace(/^@/, "") ?? null} address={me} amount={amount(mine.amount)} isMe you={P.rankYou} />
              ) : null}
            </ol>
          )}
          {/* 표에 안 뜬 나머지 적립 크리에이터 수 — 체인 적립 기록으로 센 실제 인원이다 */}
          {table.total > table.rows.length ? <p className="tnum mt-2 text-[12px] text-dim">{P.page.rankMore(table.total - table.rows.length)}</p> : null}
        </>
      )}
    </div>
  );
}

function RankLine({rank, handle, address, amount, isMe, you}: {rank: number; handle: string | null; address: string; amount: string; isMe: boolean; you: string}) {
  return (
    <li className={cx("flex items-center gap-3 py-2.5 text-[14px]", isMe && "-mx-2 rounded-[10px] bg-acc-weak px-2")}>
      <span className={cx("tnum flex size-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold", rank <= 3 ? "bg-acc-weak text-acc-deep" : "bg-surface-2 text-muted")}>{rank}</span>
      <span className="min-w-0 flex-1 truncate font-bold text-fg">
        {handle ? `@${handle}` : short(address)}
        {isMe ? <span className="ml-2 text-[11px] font-bold text-acc-deep">{you}</span> : null}
      </span>
      <span className="tnum font-bold text-fg">{amount}</span>
    </li>
  );
}
