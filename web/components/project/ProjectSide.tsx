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
    <div className="flex flex-col items-stretch gap-1.5">
      <button className={className} disabled={busy} onClick={login}>
        {busy ? t.project.page.signing : label}
      </button>
      {note ? <p className={cx("text-[12px] leading-snug", note.rejected ? "text-dim" : "text-alert")}>{note.text}</p> : null}
    </div>
  );
}

/** 로그인 전 — 보트 타일 + 안내 + 앰버 연결 버튼. 상태를 아직 못 읽었으면 그리지 않는다(깜빡임 방지) */
export function LoginCard({viewer}: {viewer: Viewer}) {
  const S = useT().project.page;
  if (viewer.status === null || viewer.status.session) return null;
  return (
    <div className="a-card px-5 py-5">
      <span className="flex size-11 items-center justify-center rounded-[12px] bg-acc-weak">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/naru-boat-icon.webp" alt="" className="size-7" />
      </span>
      <p className="mt-4 text-[18px] font-bold text-fg">{S.loginTitle}</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{S.loginLead}</p>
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
 * 계정 카드 — 신원 줄 + 받을 보상 + 받기 버튼을 한 판에 (🖥 대시보드 v2 시안).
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
  const name = viewer.xHandle ? `@${viewer.xHandle}` : short(session.address);
  /* 받을 보상이 0 일 때도 단위는 보여 준다 (시안). 미션 시즌 토큰을 먼저 쓴다 */
  const primarySymbol = campaigns.find((c) => c.terms.some((t) => t.mission))?.token ?? campaigns[0]?.token ?? "";

  const rows = (viewer.status?.claimable ?? [])
    .filter((c) => c.raw && c.raw !== "0")
    .map((c) => {
      const owner = campaigns.find((x) => (x.chainToken ?? x.tokenAddress ?? "").toLowerCase() === c.token);
      const decimals = owner?.tokenDecimals ?? 18;
      const num = rawToTokenUnits(BigInt(c.raw!), decimals).toLocaleString("en-US", {maximumFractionDigits: 4});
      return {token: c.token, num, symbol: owner?.token ?? ""};
    });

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
    <div className="a-card px-5 py-5">
      {/* 신원 */}
      <p className="truncate text-[16px] font-bold text-fg">{name}</p>
      <p className="mt-0.5 text-[12px] font-semibold text-dim">{S.creator}</p>

      <dl className="mt-4 space-y-2.5">
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <dt className="font-medium text-dim">{S.xLabel}</dt>
          {viewer.xHandle ? (
            <dd className="inline-flex items-center gap-1.5 font-bold text-tide">
              <Glyph name="check" />
              {S.verified}
            </dd>
          ) : (
            <dd>
              <Link href="/me/profile" className="font-bold text-acc-deep">
                {S.linkX} →
              </Link>
            </dd>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <dt className="font-medium text-dim">{S.walletLabel}</dt>
          <dd className="font-mono font-bold text-muted">{short(session.address)}</dd>
        </div>
        {/* 평판 — 온도(당근 모티프)는 아직 집계 전이라 숫자를 지어내지 않는다. 자리는 시안대로 두고 상태를 적는다 */}
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <dt className="font-medium text-dim">{S.reputationLabel}</dt>
          <dd className="font-medium text-dim">{S.reputationPending}</dd>
        </div>
      </dl>

      <div className="my-4 h-px bg-line" />

      {/* 받을 보상 */}
      {done && rows.length === 0 ? (
        <div className="rounded-[12px] bg-tide/10 px-4 py-4">
          <p className="text-[13px] font-bold text-tide">{S.claimDone}</p>
          <p className="tnum mt-1.5 text-[26px] leading-none font-bold text-tide">{done.amount}</p>
          <a href={txUrl(done.tx)} target="_blank" rel="noreferrer" className="mt-2.5 inline-block text-[13px] font-bold text-tide underline">
            {S.claimTx} ↗
          </a>
        </div>
      ) : (
        <>
          <p className="text-[11px] font-bold tracking-wide text-dim uppercase">{S.claimLabel}</p>
          {rows.length === 0 ? (
            <>
              <p className="tnum mt-1.5 flex items-baseline gap-1.5">
                <span className="font-mono text-[28px] leading-none font-bold text-dim">0</span>
                {primarySymbol ? <span className="text-[13px] font-bold text-dim">{primarySymbol}</span> : null}
              </p>
              <p className="mt-2.5 text-[13px] text-dim">{S.claimNoneLead}</p>
              <button disabled className="a-btn-acc mt-4 flex h-14 w-full items-center justify-center rounded-[14px] text-[15px] font-bold">
                {S.claimNone}
              </button>
            </>
          ) : (
            <>
              {rows.length === 1 ? (
                <p className="tnum mt-1.5 flex items-baseline gap-1.5">
                  <span className="font-mono text-[28px] leading-none font-bold text-acc-deep">{rows[0].num}</span>
                  <span className="text-[13px] font-bold text-dim">{rows[0].symbol}</span>
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {rows.map((r) => (
                    <li key={r.token} className="flex items-baseline gap-1.5">
                      <span className="font-mono text-[20px] leading-none font-bold text-acc-deep">{r.num}</span>
                      <span className="text-[12px] font-bold text-dim">{r.symbol}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2.5 text-[13px] text-dim">{S.claimLead}</p>
              <button
                disabled={working}
                onClick={claim}
                aria-live="polite"
                className="a-btn-acc mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-[14px] text-[15px] font-bold"
              >
                {working ? <span className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : null}
                {label}
              </button>
              {phase.kind === "fail" ? (
                <p role="alert" className={cx("mt-3 text-[13px] leading-snug", phase.soft ? "text-dim" : "font-bold text-alert")}>
                  {phase.text}
                </p>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  );
}

/**
 * 시즌 보너스 (🖥 v2 시안). 이 시즌에 게시 유지 보너스(M4)가 실제로 걸렸을 때만 그린다 —
 * 부르는 쪽(`[slug].tsx`)이 조건을 보고 넣는다. 앰버로 옅게 띄운 알림 카드다.
 */
export function SeasonBonusCard() {
  const S = useT().project.page;
  return (
    <div className="rounded-[14px] border border-[color-mix(in_srgb,var(--color-acc)_28%,transparent)] bg-acc-weak px-5 py-4">
      <p className="text-[11px] font-bold tracking-wide text-acc-deep uppercase">{S.bonusTitle}</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-fg">{S.bonusLead}</p>
    </div>
  );
}

/** 순위표 — 표형(# · 크리에이터 · 적립). 하위 행은 흐려지고 끝에 전체 인원 */
export function RankCard({leaderboards, unreadable, status}: {leaderboards: Leaderboard[]; unreadable: boolean; status: MissionStatusResponse | null}) {
  const P = useT().project;
  const me = status?.session?.address?.toLowerCase() ?? null;
  return (
    <div className="a-card px-5 py-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-bold text-fg">{P.rankTitle}</h2>
        <span className="text-[11px] text-dim">{P.page.rankSub}</span>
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
            <div key={board.tokenAddress} className="mt-3">
              {leaderboards.length > 1 ? <p className="mt-3 text-[12px] font-bold text-dim">{board.token}</p> : null}
              {me && mine ? (
                <div className="mt-3 rounded-[11px] bg-acc-weak px-4 py-3">
                  <p className="text-[13px] font-bold text-acc-deep">{mine.rank ? P.rankMine(mine.rank, `${amount(mine.amount)} ${board.token}`) : P.rankMineNone}</p>
                  {mine.gap !== null ? <p className="mt-0.5 text-[12px] text-dim">{P.rankGap(`${amount(mine.gap)} ${board.token}`)}</p> : null}
                </div>
              ) : null}
              {/* 컬럼 머리 */}
              <div className="mt-2 grid grid-cols-[28px_1fr_auto] items-center gap-2.5 border-b border-line px-1 pt-2 pb-2 text-[11px] font-bold tracking-wide text-dim uppercase">
                <span className="text-center">#</span>
                <span>{P.rankHead ?? ""}</span>
                <span className="text-right">{P.rankHeadAmount ?? ""}</span>
              </div>
              <ol>
                {board.rows.map((row, i) => {
                  /* 끝 두 줄을 꼬리(+N명)로 흐린다 (🖥 v2 시안: 마지막 2행 그라데이션). 꼬리가 없으면(다 보이면) 안 흐린다 */
                  const fromEnd = board.rows.length - 1 - i;
                  const fade = board.total > board.rows.length ? (fromEnd === 0 ? 2 : fromEnd === 1 ? 1 : 0) : 0;
                  return <RankLine key={row.address} rank={i + 1} handle={row.handle} address={row.address} amount={amount(row.amount)} isMe={row.address === me} you={P.rankYou} fade={fade} />;
                })}
                {/* 상위 20명 밖이면 맨 아래에 내 줄 — 정적 페이지라 내 줄은 로그인 요청이 따로 가져온다 */}
                {me && mine?.rank && !board.rows.some((r) => r.address === me) ? (
                  <RankLine rank={mine.rank} handle={status?.session?.xHandle?.replace(/^@/, "") ?? null} address={me} amount={amount(mine.amount)} isMe you={P.rankYou} />
                ) : null}
              </ol>
              {/* 표에 안 뜬 나머지 적립 크리에이터 수 (🖥 v2 "+N명"). 체인 적립 기록으로 센 실제 인원이다 */}
              {board.total > board.rows.length ? (
                <p className="tnum mt-2 text-center text-[12px] font-medium text-dim">{P.page.rankMore(board.total - board.rows.length)}</p>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}

function RankLine({
  rank,
  handle,
  address,
  amount,
  isMe,
  you,
  fade = 0,
}: {
  rank: number;
  handle: string | null;
  address: string;
  amount: string;
  isMe: boolean;
  you: string;
  /** 꼬리로 흐리는 정도 — 2: 맨 끝 줄, 1: 그 위 줄, 0: 안 흐림 (내 줄은 항상 안 흐림) */
  fade?: number;
}) {
  return (
    <li
      className={cx(
        "grid grid-cols-[28px_1fr_auto] items-center gap-2.5 px-1 py-2.5 text-[13px]",
        isMe && "-mx-1 rounded-[8px] bg-acc-weak px-2",
        !isMe && fade === 2 && "opacity-45",
        !isMe && fade === 1 && "opacity-70",
      )}
    >
      <span className={cx("tnum text-center font-mono font-bold", rank === 1 ? "text-acc-deep" : "text-dim")}>{rank}</span>
      <span className={cx("min-w-0 truncate font-mono font-semibold", rank === 1 || isMe ? "text-fg" : "text-muted")}>
        {handle ? `@${handle}` : short(address)}
        {isMe ? <span className="ml-2 font-sans text-[11px] text-acc-deep">{you}</span> : null}
      </span>
      <span className="tnum text-right font-mono font-bold text-fg">{amount}</span>
    </li>
  );
}

/** 작은 아이콘 — 확인됨 체크 */
function Glyph({name}: {name: "check"}) {
  if (name === "check")
    return (
      <svg viewBox="0 0 16 16" className="size-3.5" fill="none" aria-hidden>
        <path d="m3.5 8.5 3 3 6-6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return null;
}
