import {useEffect, useState} from "react";
import {cx} from "@/components/ui";
import {campaignEnd, seasonStats} from "@/lib/core/seasonStats";
import {amountText, resolveToken} from "@/lib/core/tokens";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";

/**
 * 마감 늘리기 (MISSION-GAPS.md C1 · 피그마 `🧭 미션 보강 시안` N6b).
 *
 * 칩이 위(+7 · +14 · +30 · 예산 맞춤 · 날짜 고르기) → 지금 · 새 마감 · 남은 예산 → 예산이 모자라면 경고 + 충전 **링크** →
 * 되돌릴 수 없다는 한 줄을 버튼 바로 위에 굵게. 서명은 늘리기 한 번뿐이다 — 충전과 섞지 않는다(충전은 이 모달을 닫고 충전 모달을 연다).
 *
 * 하루 평균은 `seasonStats` 의 "지금까지 적립 ÷ 지난 날" 이다 (적립 이벤트에 시각이 없다). 그래서 문구도 "지금까지" 라고 말한다.
 */

const DAY = 86_400_000;
const PLUS = [7, 14, 30] as const;
const MAX_FIT_DAYS = 180;

/** 그날 23:59:59 (보는 사람의 시간대) — 날짜를 고르면 그날 끝까지다 */
function endOfDay(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 59).getTime();
}
/** 올해면 MM.DD, 해가 바뀌면 YYYY.MM.DD — 12.05 와 이듬해 01.06 이 같은 해로 읽히지 않게 */
const mmdd = (ms: number) => {
  const d = new Date(ms);
  const md = `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}.${md}`;
};
const ymd = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

type Choice = {kind: "plus"; days: number} | {kind: "fit"} | {kind: "pick"; date: string};

export function ExtendDeadlineModal({
  c,
  busy,
  onClose,
  onExtend,
  onTopUp,
}: {
  c: Campaign;
  busy: boolean;
  onClose: () => void;
  /** 새 마감(초). 서명 · 결과 문구는 부르는 쪽(`useRunner`)이 한다 */
  onExtend: (deadlineSec: number) => void;
  /** 예산이 모자랄 때 — 이 모달을 닫고 남은 예산이 가장 적은 미션의 충전을 연다 */
  onTopUp: () => void;
}) {
  const t = useT();
  const E = t.project.admin.dash.extend;
  const now = Date.now();
  const current = campaignEnd(c);
  const st = seasonStats(c, now);
  const token = resolveToken(c.token, c.tokenRate);
  /* 이 속도면 예산이 바닥나는 날 — 적립이 없으면 모른다 */
  const runOut = st.perDay > 0 ? now + (st.left / st.perDay) * DAY : null;
  /* 예산이 반년 넘게 남으면 '예산 맞춤' 은 뜻이 없다 — 적립이 막 시작된 캠페인은 수천 년 뒤가 나온다 */
  const fit = runOut !== null && runOut > current + DAY && runOut < current + MAX_FIT_DAYS * DAY ? runOut : null;
  const [choice, setChoice] = useState<Choice>({kind: "plus", days: 30});

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const next =
    choice.kind === "plus"
      ? current + choice.days * DAY
      : choice.kind === "fit"
        ? (fit ?? current)
        : choice.date
          ? endOfDay(choice.date)
          : current;
  const later = next > current + 60_000;
  const addDays = Math.round((next - current) / DAY);
  /* 새 마감까지 이 속도로 가면 모자라는 양 */
  const need = st.perDay > 0 ? Math.max(0, Math.round(st.perDay * ((next - now) / DAY) - st.left)) : 0;
  const short = later && runOut !== null && runOut < next && need > 0;

  const chip = (active: boolean) =>
    cx("h-9 rounded-full px-4 text-[13px] font-bold whitespace-nowrap transition-colors", active ? "bg-fg text-white" : "bg-surface-2 text-fg hover:bg-fg/10");

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="extend-title">
      <button aria-label={E.cancel} tabIndex={-1} className="absolute inset-0 cursor-default bg-fg/35" onClick={onClose} />
      <div className="rise relative max-h-[90vh] w-full overflow-y-auto rounded-t-[28px] bg-surface p-6 sm:max-w-[480px] sm:rounded-[28px]">
        <h2 id="extend-title" className="text-[18px] font-bold text-fg">
          {E.title}
        </h2>

        <div className="mt-4 flex flex-wrap gap-2">
          {PLUS.map((d) => (
            <button key={d} className={chip(choice.kind === "plus" && choice.days === d)} onClick={() => setChoice({kind: "plus", days: d})}>
              {E.plus(d)}
            </button>
          ))}
          {fit ? (
            <button className={chip(choice.kind === "fit")} onClick={() => setChoice({kind: "fit"})}>
              {E.fitBudget(mmdd(fit))}
            </button>
          ) : null}
          <button className={chip(choice.kind === "pick")} onClick={() => setChoice({kind: "pick", date: ymd(current + 14 * DAY)})}>
            {E.pick}
          </button>
        </div>
        {choice.kind === "pick" ? (
          <input
            type="date"
            min={ymd(current + DAY)}
            value={choice.date}
            onChange={(e) => setChoice({kind: "pick", date: e.target.value})}
            aria-label={E.pick}
            className="tnum mt-3 block w-full rounded-[14px] bg-surface-2 px-4 py-3 text-base text-fg outline-none focus:ring-2 focus:ring-tide sm:text-[14px]"
          />
        ) : null}

        <dl className="mt-5 space-y-3 rounded-[18px] bg-surface-2 px-4 py-4 text-[13px]">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{E.now}</dt>
            <dd className="tnum font-bold text-fg">{E.nowValue(mmdd(current), Math.max(0, Math.ceil((current - now) / DAY)))}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{E.next}</dt>
            <dd className={cx("tnum font-bold", later ? "text-tide" : "text-dim")}>{later ? E.nextValue(mmdd(next), addDays) : "—"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{E.left}</dt>
            <dd className="tnum font-bold text-fg">{amountText(st.left, token)}</dd>
          </div>
        </dl>

        {short ? (
          <div className="mt-4 rounded-[18px] bg-[#fbeedd] px-4 py-4">
            <p className="text-[14px] font-bold text-fg">{E.shortTitle(mmdd(next))}</p>
            <p className="mt-1 text-[13px] text-muted">{E.shortLead(amountText(Math.round(st.perDay), token), mmdd(runOut!))}</p>
            <button onClick={onTopUp} className="mt-2 text-[13px] font-bold text-tide hover:underline">
              {E.topUpLink(amountText(need, token))}
            </button>
          </div>
        ) : null}

        <p className="mt-5 text-[14px] font-bold text-fg">{later ? E.final(mmdd(next)) : E.notLater}</p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <button onClick={onClose} className="h-12 px-4 text-[15px] font-bold text-fg hover:text-tide">
            {E.cancel}
          </button>
          <button
            disabled={busy || !later}
            onClick={() => onExtend(Math.floor(next / 1000))}
            className="h-12 rounded-full bg-fg px-6 text-[15px] font-bold text-white hover:bg-fg/90 disabled:bg-fg/25"
          >
            {busy ? t.project.admin.saving : E.confirm(mmdd(next))}
          </button>
        </div>
      </div>
    </div>
  );
}
