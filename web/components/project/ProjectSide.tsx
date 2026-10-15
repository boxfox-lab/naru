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
 * 프로젝트 페이지 오른쪽 열 — 내 계정(또는 로그인 안내) → 받기 판 → 순위 (`🖥 대시보드 v2`).
 * 라임은 받기 판 하나에만 쓴다 — 돈이 들어오는 자리다 (DESIGN-SYSTEM.md 원칙 5).
 */

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function AccountCard({viewer}: {viewer: Viewer}) {
  const S = useT().project.page;
  const session = viewer.status?.session;
  if (!session) return null;
  const name = viewer.xHandle ? `@${viewer.xHandle}` : short(session.address);
  return (
    <div className="plate flex items-center gap-3.5 px-5 py-5">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-lime/50 text-[15px] font-bold text-fg">
        {(viewer.xHandle ?? session.address.slice(2)).slice(0, 1).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] font-bold text-fg">{name}</p>
        <p className="truncate font-mono text-[12px] text-dim">{short(session.address)}</p>
      </div>
      {viewer.xHandle ? (
        <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-tide/10 px-3 text-[12px] font-bold text-tide">
          <span className="size-1.5 rounded-full bg-current" />
          {S.xLinked}
        </span>
      ) : (
        <Link href="/me/profile" className="text-[13px] font-bold text-tide">
          {S.linkX} →
        </Link>
      )}
    </div>
  );
}

/**
 * 그 자리에서 로그인 — 페이지를 옮기지 않는다 (SCREENS-ACCOUNT.md §1 원칙 1).
 * 지갑 고르기는 공용 시트(`WalletSheet` · `ensureWalletProvider`)가 하고, 여기는 서명 한 번과 그 뒤 다시 읽기만 한다.
 * 미션 모달 안에서 누르면 모달이 그대로 남아 막혀 있던 버튼이 풀린다 — 하던 일로 돌아가는 게 아니라 떠나지 않는다.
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
    <div className="flex flex-col items-stretch gap-1.5">
      <button className={className} disabled={busy} onClick={login}>
        {busy ? t.project.page.signing : label}
      </button>
      {note ? <p className={cx("text-[12px] leading-snug", note.rejected ? "text-dim" : "text-alert")}>{note.text}</p> : null}
    </div>
  );
}

/** 로그인 전 — 오른쪽 열 맨 위. 상태를 아직 못 읽었으면 그리지 않는다(로그인한 사람에게 깜빡이지 않게) */
export function LoginCard({viewer}: {viewer: Viewer}) {
  const S = useT().project.page;
  if (viewer.status === null || viewer.status.session) return null;
  return (
    <div className="plate px-5 py-5">
      <p className="text-[18px] font-bold text-fg">{S.loginTitle}</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{S.loginLead}</p>
      <div className="mt-5">
        <LoginButton viewer={viewer} label={S.loginButton} className="flex h-12 w-full items-center justify-center rounded-full bg-fg text-[15px] font-bold text-white hover:bg-fg/90 disabled:bg-fg/60" />
      </div>
    </div>
  );
}

/**
 * 받기 판 (v2 · ESCROW-V2.md §3.6 · SCREENS-CLAIM.md · 피그마 `💸 받기 흐름`).
 *
 * 받는 사람은 EIP-712 서명만 한다. 받을 주소가 서명 안에 있고, 우리 서버가 `claimBySig` 를 대신 내며 가스를 낸다.
 * 토큰 이름 · 자릿수는 이 페이지의 캠페인에서 꺼낸다 — 잔고는 토큰별이다.
 *
 * 확인 단계를 따로 두지 않는다 — 지갑의 서명 창이 확인이다. 기다리는 동안은 버튼 자리 글자만 바뀐다.
 * 토큰이 둘 이상이면 버튼은 `모두 받기` 하나고, 서명이 토큰마다 차례로 뜬다(`서명 1/2`). 한 번에 받는
 * `claimManyBySig` 는 컨트랙트 업그레이드 뒤다 (`TODO.md` §2.7).
 *
 * 받은 결과(`done`)는 부르는 쪽이 들고 있는다. 판이 들고 있으면 받은 뒤 잔고가 0 이 되면서
 * "받았어요 · tx" 도 같이 사라져 받혔는지 알 수 없었다 (2026-10-08 화면 QA). 모바일 · 데스크톱에
 * 판이 두 번 그려져도 결과가 하나다.
 */
type Phase =
  | {kind: "idle"}
  | {kind: "wallet"}
  | {kind: "network"}
  | {kind: "sign"; i: number; n: number}
  | {kind: "record"}
  | {kind: "fail"; text: string; soft: boolean};

export function ClaimCard({
  viewer,
  campaigns,
  done,
  onClaimed,
}: {
  viewer: Viewer;
  campaigns: Campaign[];
  done: {amount: string; tx: string} | null;
  onClaimed: (amount: string, tx: string) => void;
}) {
  const t = useT();
  const S = t.project.page;
  const A = t.project.act;
  const [phase, setPhase] = useState<Phase>({kind: "idle"});
  const session = viewer.status?.session;
  if (!session) return null;
  const rows = (viewer.status?.claimable ?? [])
    .filter((c) => c.raw && c.raw !== "0")
    .map((c) => {
      const owner = campaigns.find((x) => (x.chainToken ?? x.tokenAddress ?? "").toLowerCase() === c.token);
      const decimals = owner?.tokenDecimals ?? 18;
      const num = rawToTokenUnits(BigInt(c.raw!), decimals).toLocaleString("en-US", {maximumFractionDigits: 4});
      return {token: c.token, num, symbol: owner?.token ?? ""};
    });

  /* 받은 직후에만 초록 확정 — 새로고침하면 "받을 보상 없음" 으로 돌아간다 */
  if (done && rows.length === 0) {
    return (
      <div className="rounded-[22px] bg-tide/10 px-5 py-5">
        <p className="text-[14px] font-bold text-tide">{S.claimDone}</p>
        <p className="tnum mt-2 text-[28px] leading-none font-bold text-tide">{done.amount}</p>
        <a href={txUrl(done.tx)} target="_blank" rel="noreferrer" className="mt-3 inline-block text-[13px] font-bold text-tide underline">
          {S.claimTx} ↗
        </a>
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div className="plate px-5 py-5">
        <p className="text-[14px] font-bold text-muted">{S.claimNone}</p>
        <p className="tnum mt-2 text-[32px] leading-none font-bold text-dim">0</p>
        <p className="mt-3 text-[13px] text-dim">{S.claimNoneLead}</p>
      </div>
    );
  }

  const fail = (code?: string) => {
    if (code === "nothing_to_claim") viewer.refresh();
    setPhase({kind: "fail", text: A.claimFailed[code ?? ""] ?? A.claimFailed.default, soft: code === "rejected"});
  };

  const claim = async () => {
    setPhase({kind: "wallet"});
    const claimed: string[] = [];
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
        lastTx = res.txHash ?? lastTx;
      }
      setPhase({kind: "idle"});
      if (lastTx) onClaimed(claimed.join(" · "), lastTx);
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

  return (
    <div className="plate-lime px-5 py-5">
      <p className="text-[14px] font-bold text-fg">{S.claimNow}</p>
      {rows.length === 1 ? (
        <p className="mt-2 flex items-baseline gap-1.5">
          <span className="tnum text-[28px] leading-none font-bold text-fg">{rows[0].num}</span>
          <span className="text-[13px] font-bold text-fg/70">{rows[0].symbol}</span>
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.map((r) => (
            <li key={r.token} className="flex items-baseline gap-1.5 rounded-full bg-white/70 px-4 py-2.5">
              <span className="tnum text-[18px] font-bold text-fg">{r.num}</span>
              <span className="text-[12px] font-bold text-fg/60">{r.symbol}</span>
            </li>
          ))}
        </ul>
      )}
      <button
        disabled={working}
        onClick={claim}
        aria-live="polite"
        className={cx(
          "mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-bold transition-colors",
          working ? "bg-white/60 text-fg/70" : "bg-fg text-white hover:bg-fg/90",
        )}
      >
        {working ? <span className="size-3.5 animate-spin rounded-full border-2 border-fg/25 border-t-fg/70" /> : null}
        {label}
      </button>
      {phase.kind === "fail" ? (
        <p role="alert" className={cx("mt-3 text-[13px] leading-snug", phase.soft ? "text-fg/60" : "font-bold text-alert")}>
          {phase.text}
        </p>
      ) : (
        <p className="mt-3 text-[13px] text-fg/70">{A.claimHow}</p>
      )}
    </div>
  );
}

export function RankCard({leaderboards, unreadable, status}: {leaderboards: Leaderboard[]; unreadable: boolean; status: MissionStatusResponse | null}) {
  const P = useT().project;
  const me = status?.session?.address?.toLowerCase() ?? null;
  return (
    <div className="plate px-5 py-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[16px] font-bold text-fg">{P.rankTitle}</h2>
        <span className="text-[12px] text-dim">{P.page.rankSub}</span>
      </div>
      {unreadable ? (
        <p className="mt-4 text-[13px] text-muted">{P.rankUnreadable}</p>
      ) : leaderboards.length === 0 ? (
        <p className="mt-4 text-[13px] text-muted">{P.rankEmpty}</p>
      ) : (
        leaderboards.map((board) => {
          const mine = status?.ranks?.find((r) => r.tokenAddress === board.tokenAddress) ?? null;
          const amount = (n: number) => n.toLocaleString("en-US", {maximumFractionDigits: 2});
          return (
            <div key={board.tokenAddress}>
              {leaderboards.length > 1 ? <p className="mt-4 text-[12px] font-bold text-dim">{board.token}</p> : null}
              {me && mine ? (
                <div className="mt-4 rounded-[14px] bg-surface-2 px-4 py-3">
                  <p className="text-[14px] font-bold text-fg">{mine.rank ? P.rankMine(mine.rank, `${amount(mine.amount)} ${board.token}`) : P.rankMineNone}</p>
                  {mine.gap !== null ? <p className="mt-0.5 text-[12px] text-dim">{P.rankGap(`${amount(mine.gap)} ${board.token}`)}</p> : null}
                </div>
              ) : null}
              <ol className="mt-3">
                {board.rows.map((row, i) => (
                  <RankLine key={row.address} rank={i + 1} handle={row.handle} address={row.address} amount={amount(row.amount)} isMe={row.address === me} you={P.rankYou} />
                ))}
                {/* 상위 20명 밖이면 맨 아래에 내 줄 — 정적 페이지라 내 줄은 로그인 요청이 따로 가져온다 */}
                {me && mine?.rank && !board.rows.some((r) => r.address === me) ? (
                  <RankLine rank={mine.rank} handle={status?.session?.xHandle?.replace(/^@/, "") ?? null} address={me} amount={amount(mine.amount)} isMe you={P.rankYou} />
                ) : null}
              </ol>
            </div>
          );
        })
      )}
    </div>
  );
}

function RankLine({rank, handle, address, amount, isMe, you}: {rank: number; handle: string | null; address: string; amount: string; isMe: boolean; you: string}) {
  return (
    <li className={cx("flex items-center gap-3 rounded-[14px] py-2.5", isMe && "-mx-2 bg-tide/8 px-2")}>
      <span className="tnum flex size-8 shrink-0 items-center justify-center rounded-full bg-lime/35 text-[13px] font-bold text-tide">{rank}</span>
      <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-fg">
        {handle ? `@${handle}` : short(address)}
        {isMe ? <span className="ml-2 text-[11px] text-tide">{you}</span> : null}
      </span>
      <span className="tnum text-[14px] font-bold text-fg">{amount}</span>
    </li>
  );
}
