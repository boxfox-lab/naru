import {useEffect, useRef, useState} from "react";
import {cx} from "@/components/ui";
import {txUrl} from "@/lib/chain";
import {rawToTokenUnits} from "@/lib/chain/onchain";
import {dailyKey} from "@/lib/core/mission";
import type {Campaign} from "@/lib/core/types";
import {useLocale, useT} from "@/lib/i18n";
import {readEarnings, type EarningRowDto, type EarningsResponse} from "@/remotes";
import {Glyph, MissionIcon} from "./MissionIcon";
import type {Viewer} from "./MissionModal";
import {seasonLabel} from "./missionState";
import {useClaim, type ClaimDone} from "./ProjectSide";

/**
 * 적립 내역 (MISSION-GAPS.md A11 · 피그마 N4 `적립 내역 (체인 기준 · 기기 바꿔도 같다)`).
 *
 * 계정 전체 · 토큰별이다 — 받기가 토큰 단위라 한 프로젝트 몫만 받을 수 없다. 큰 숫자는 '모두 적립'(받은 것 + 받을 것)이고,
 * 금액은 모두 초록 · 상태는 칩이다 (검수 반영: 큰 숫자가 받은 돈처럼 읽혔다). 날짜는 한국 시간으로 묶는다.
 */

const amount = (raw: string | bigint, decimals: number) => rawToTokenUnits(BigInt(raw), decimals).toLocaleString("en-US", {maximumFractionDigits: 4});

export function useEarnings(open: boolean, tick: unknown) {
  const [data, setData] = useState<EarningsResponse | null | "loading">("loading");
  useEffect(() => {
    if (!open) return;
    let live = true;
    setData("loading");
    void readEarnings().then((r) => live && setData(r));
    return () => {
      live = false;
    };
  }, [open, tick]);
  return data;
}

/** 목록 — 시트와 `/me/earnings` 가 같이 쓴다 */
export function EarningsList({data, projectName}: {data: EarningsResponse | null | "loading"; projectName?: string}) {
  const t = useT();
  const E = t.project.earnings;
  const P = t.project;
  const locale = useLocale();
  const season = (r: {title: string; campaignId: number}) => (r.title ? seasonLabel({title: r.title, onchainId: r.campaignId}, projectName ?? "", locale, P.page.seasonLabel) : "");
  if (data === "loading") return <div className="mt-6 h-40 animate-pulse rounded-[18px] bg-surface-2" />;
  if (!data || data.status !== "ok") return <p className="mt-6 text-[14px] text-muted">{E.unreadable}</p>;
  const rows = data.rows ?? [];
  if (rows.length === 0) return <p className="mt-6 text-[14px] text-muted">{E.empty}</p>;

  /* 한국 시간 날짜로 묶는다 — 매일 체크인의 하루와 같은 경계 */
  const today = dailyKey(Date.now());
  const groups: {day: string; rows: EarningRowDto[]}[] = [];
  for (const r of rows) {
    const day = dailyKey(r.at * 1000);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.rows.push(r);
    else groups.push({day, rows: [r]});
  }
  const time = (at: number) => new Date(at * 1000).toLocaleTimeString("ko-KR", {timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false});
  const name = (r: EarningRowDto) => (r.keepReferral ? P.referralKeep.title : r.template ? P.template[r.template] : E.legacy);

  return (
    <div className="mt-6 space-y-5">
      {groups.map((g) => (
        <section key={g.day}>
          <h3 className="tnum px-1 text-[12px] font-bold text-dim">
            {g.day.slice(4, 6)}.{g.day.slice(6)}
            {g.day === today ? ` ${E.today}` : ""}
          </h3>
          <ul className="mt-2 divide-y divide-line rounded-[18px] bg-surface-2 px-4">
            {g.rows.map((r) => (
              <li key={r.key} className="flex items-center gap-3 py-3">
                {r.template ? <MissionIcon template={r.template} /> : <span className="size-9 shrink-0 rounded-[10px] bg-surface" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold text-fg">{name(r)}</span>
                  <a href={txUrl(r.txHash)} target="_blank" rel="noreferrer" className="tnum block truncate text-[12px] text-dim hover:text-fg">
                    {time(r.at)}
                    {season(r) ? ` · ${season(r)}` : ""}
                  </a>
                </span>
                <span
                  className={cx(
                    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold",
                    r.status === "waiting" ? "bg-acc-weak text-acc-deep" : "bg-surface text-muted",
                  )}
                >
                  <span className="size-1.5 rounded-full bg-current" />
                  {r.status === "waiting" ? E.chipWaiting : E.chipReceived}
                </span>
                <span className="tnum w-24 shrink-0 text-right text-[14px] font-bold text-tide">+{amount(r.amountRaw, r.decimals)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** 토큰별 머리 — 큰 숫자는 '모두 적립', 받음 · 받을 수 있음은 칩 */
export function EarningsTotals({data}: {data: EarningsResponse | null | "loading"}) {
  const E = useT().project.earnings;
  if (data === "loading" || !data || data.status !== "ok") return null;
  return (
    <div className="mt-4 space-y-4">
      {(data.tokens ?? []).map((tk) => (
        <div key={tk.token}>
          <p className="tnum flex items-baseline gap-2">
            <span className="text-[40px] leading-none font-extrabold tracking-tight text-fg">{amount(tk.earnedRaw, tk.decimals)}</span>
            <span className="text-[14px] font-bold text-dim">
              {tk.symbol} · {E.allEarned}
            </span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-tide/10 px-3 text-[12px] font-bold text-tide">
              <span className="size-1.5 rounded-full bg-current" />
              {E.received(amount(tk.receivedRaw, tk.decimals))}
            </span>
            {BigInt(tk.waitingRaw) > 0n ? (
              <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-acc-weak px-3 text-[12px] font-bold text-acc-deep">
                <span className="size-1.5 rounded-full bg-current" />
                {E.waiting(amount(tk.waitingRaw, tk.decimals))}
              </span>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * 프로젝트 페이지의 시트 (`?earnings=1`) — 모바일은 아래에서 올라오고 데스크톱은 가운데. 받을 것이 있으면 아래에 받기.
 * 받기는 계정 카드와 같은 흐름(`useClaim`)이다.
 */
export function EarningsSheet({viewer, campaigns, done, onClose, onClaimed}: {viewer: Viewer; campaigns: Campaign[]; done: ClaimDone | null; onClose: () => void; onClaimed: (done: ClaimDone) => void}) {
  const t = useT();
  const E = t.project.earnings;
  const [tick, setTick] = useState(0);
  const data = useEarnings(true, `${tick}`);
  const {rows, phase, working, label, claim} = useClaim(
    viewer,
    campaigns,
    (d) => {
      onClaimed(d);
      setTick((n) => n + 1);
    },
    done,
  );
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    boxRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  const symbol = data !== "loading" && data?.tokens?.[0]?.symbol ? data.tokens.map((x) => x.symbol).join(" · ") : (rows[0]?.symbol ?? "");

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="earnings-title">
      <button aria-label={E.close} tabIndex={-1} className="absolute inset-0 cursor-default bg-fg/35 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={boxRef} tabIndex={-1} className="rise relative flex max-h-[92vh] w-full flex-col overflow-y-auto rounded-t-[28px] bg-surface outline-none sm:max-h-[calc(100vh-96px)] sm:w-[560px] sm:rounded-[28px]">
        <button onClick={onClose} aria-label={E.close} className="absolute top-5 right-5 z-10 flex size-9 items-center justify-center rounded-full bg-surface-2 text-muted hover:text-fg">
          <Glyph name="close" />
        </button>
        <div className="px-6 pt-7 pb-6 sm:px-7">
          <div className="flex items-center gap-3.5 pr-12">
            <MissionIcon template="hold" size="lg" />
            <div className="min-w-0">
              {symbol ? <p className="truncate text-[12px] text-dim">{E.eyebrow(symbol)}</p> : null}
              <h2 id="earnings-title" className="text-[22px] leading-tight font-bold text-fg">
                {E.title}
              </h2>
            </div>
          </div>
          <EarningsTotals data={data} />
          <EarningsList data={data} projectName={viewer.projectName} />
        </div>
        {rows.length > 0 ? (
          <div className="sticky bottom-0 mt-auto border-t border-line-soft bg-surface px-6 py-4 sm:px-7">
            <p className="text-center text-[12px] text-dim">{E.claimNote(rows.map((r) => r.symbol).join(" · "))}</p>
            <button
              disabled={working}
              onClick={claim}
              className="mt-3 flex h-13 w-full items-center justify-center gap-2 rounded-full bg-fg text-[15px] font-bold text-white hover:bg-fg/90 disabled:bg-fg/40"
            >
              {working ? <span className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : null}
              {phase.kind === "idle" ? E.claimButton(rows.map((r) => `${r.num} ${r.symbol}`).join(" · ")) : label}
            </button>
            {phase.kind === "fail" ? <p className={cx("mt-2 text-center text-[13px]", phase.soft ? "text-dim" : "font-bold text-alert")}>{phase.text}</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
