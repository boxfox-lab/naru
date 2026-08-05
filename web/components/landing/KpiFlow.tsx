import {useEffect, useMemo, useRef, useState} from "react";
import {cx} from "@/components/ui";
import {preset} from "@/lib/core/presets";
import {won} from "@/lib/core/store";
import type {TermKind} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

/**
 * 정산 흐름 — 목표가 하나씩 확인되고, 그때마다 잔액이 오른다.
 *
 * 말로 "달성한 만큼 그때그때 들어옵니다"라고 쓰는 대신 그 일이 눈앞에서 일어나게 한다.
 * 화면에 들어오면 1.4초 간격으로 하나씩 확인되고, 잔액은 그 금액만큼 카운트업한다.
 * 원을 직접 눌러 켜고 끌 수도 있다 — 누르는 순간 자동 재생은 멈춘다(사용자가 주도권을 가진다).
 *
 * 금액·단위는 TERM_PRESETS에서 가져오므로 실제 지급 규칙과 어긋날 수 없다.
 * Web3 항목(지갑 유입·거래량·예치금)은 싣지 않는다 — 이 페이지를 보는 대부분에게 남의 얘기다.
 */

interface KpiOrb {
  /** 짧은 이름은 사전에 있다 (`t.landing.parts.kpi.short`) — 프리셋 라벨은 길다 */
  kind: keyof ReturnType<typeof useT>["landing"]["parts"]["kpi"]["short"];
  size: number;
  x: string;
  y: string;
  delay: string;
  dur: string;
}

const ORBS: KpiOrb[] = [
  {kind: "post", size: 128, x: "22%", y: "2%", delay: "0s", dur: "5.2s"},
  {kind: "engagement", size: 104, x: "0%", y: "40%", delay: "-1.7s", dur: "6.1s"},
  {kind: "conversion", size: 116, x: "48%", y: "24%", delay: "-3.4s", dur: "4.6s"},
  {kind: "install", size: 96, x: "26%", y: "62%", delay: "-2.3s", dur: "5.7s"},
  {kind: "retention", size: 100, x: "70%", y: "58%", delay: "-4.1s", dur: "6.4s"},
];

const STEP_MS = 1400;
/** 다 채운 뒤 결과를 보여주는 시간. 이 뒤에 처음부터 다시 돈다 */
const HOLD_MS = 2800;

/** 잔액은 튀지 않고 굴러 올라간다 */
function useCountUp(value: number) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    const start = from.current;
    if (start === value) return;

    /* 0으로 돌아갈 때는 굴리지 않는다. 돈이 빠져나가는 것처럼 보이면 안 된다 */
    if (value === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = value;
      setShown(value);
      return;
    }

    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 700);
      setShown(Math.round(start + (value - start) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return shown;
}

export default function KpiFlow() {
  const t = useT();
  const kpi = t.landing.parts.kpi;
  const ref = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState<TermKind[]>([]);
  const [auto, setAuto] = useState(false);
  /** 한 번이라도 직접 누르면 자동 재생은 다시 켜지 않는다 */
  const manual = useRef(false);
  /**
   * 방금 오른 금액 — 잠깐 보였다 사라진다.
   * 금액과 표시 여부를 나눠 둔다. 사라지는 동안 금액을 0으로 바꾸면 "+₩0"이 스쳐 보인다.
   */
  const [last, setLast] = useState(0);
  const [flash, setFlash] = useState(false);

  const total = useMemo(
    () => done.reduce((sum, k) => sum + preset(k).unitPrice, 0),
    [done],
  );
  const shown = useCountUp(total);

  /* 화면에 들어오면 시작한다. reduced-motion이면 결과만 세워 둔다 */
  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDone(ORBS.map((o) => o.kind));
      return;
    }

    /* 화면 밖으로 나가면 멈춘다. 안 보이는 곳에서 계속 돌 이유가 없다 */
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (manual.current) return;
        setAuto(entry.isIntersecting);
      },
      {threshold: 0.35},
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  /* 하나씩 확인하고, 다 채우면 잠깐 두었다가 처음부터 다시 돈다 */
  useEffect(() => {
    if (!auto) return;

    if (done.length >= ORBS.length) {
      const t = setTimeout(() => {
        setDone([]);
        setFlash(false);
      }, HOLD_MS);
      return () => clearTimeout(t);
    }

    const next = ORBS[done.length];
    const t = setTimeout(() => {
      setDone((prev) => [...prev, next.kind]);
      setLast(preset(next.kind).unitPrice);
      setFlash(true);
    }, STEP_MS);
    return () => clearTimeout(t);
  }, [auto, done.length]);

  /* 방금 오른 금액 배지는 잠깐만 남는다 */
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(false), 2200);
    return () => clearTimeout(t);
  }, [flash, last]);

  function toggle(kind: TermKind) {
    // 손을 대면 자동 재생은 끝. 주도권을 넘긴다
    manual.current = true;
    setAuto(false);
    setDone((prev) => {
      if (prev.includes(kind)) return prev.filter((k) => k !== kind);
      setLast(preset(kind).unitPrice);
      setFlash(true);
      return [...prev, kind];
    });
  }

  const all = done.length === ORBS.length;

  return (
    <div ref={ref} className="mt-12 grid items-center gap-6 md:grid-cols-[1fr_auto_auto]">
      <div>
        {/* 포인터가 영역에 들어오면 전부 멈춘다 — 움직이는 과녁을 쫓게 하지 않는다 */}
        <div className="group relative h-[300px]">
          {ORBS.map((o) => {
            const p = preset(o.kind);
            const on = done.includes(o.kind);
            return (
              <button
                key={o.kind}
                type="button"
                onClick={() => toggle(o.kind)}
                aria-pressed={on}
                aria-label={kpi.orbLabel(termCopy(t, o.kind).label, on)}
                className={cx(
                  "bob orb absolute grid place-items-center text-center transition-[box-shadow,transform,opacity] duration-500",
                  "group-hover:[animation-play-state:paused]",
                  on ? "ring-2 ring-tide/45" : "opacity-55 saturate-0",
                )}
                style={{
                  left: o.x,
                  top: o.y,
                  width: o.size,
                  height: o.size,
                  animationDelay: o.delay,
                  animationDuration: o.dur,
                }}
              >
                <div className="px-2">
                  <p className="text-[11px] text-dim">{kpi.short[o.kind]}</p>
                  <p
                    className={cx(
                      "tnum mt-0.5 text-[14px] leading-none font-bold transition-colors",
                      on ? "text-tide" : "text-fg",
                    )}
                  >
                    {won(p.unitPrice)}
                  </p>
                  <p className="mt-1 text-[10px] text-dim">/ {termCopy(t, o.kind).unitLabel}</p>
                </div>

                {/* 확인 도장 — 켜질 때만 나타난다 */}
                <span
                  className={cx(
                    "absolute -top-1 -right-1 grid size-6 place-items-center rounded-full bg-tide text-[12px] font-bold text-ink transition-all duration-300",
                    on ? "scale-100 opacity-100" : "scale-50 opacity-0",
                  )}
                  aria-hidden
                >
                  ✓
                </span>
              </button>
            );
          })}
        </div>

      </div>

      <div className="flex flex-col items-center md:flex-row">
        <span
          className={cx(
            "h-10 w-[3px] transition-opacity duration-500 md:h-[3px] md:w-24",
            done.length > 0 ? "flow opacity-100" : "bg-line opacity-60",
          )}
          aria-hidden
        />
      </div>

      <div className="plate mx-auto w-[248px] px-6 py-6 text-center">
        <p className="text-[12px] text-dim">{kpi.balance}</p>
        <p className="tnum display mt-1.5 text-[28px] text-fg">{won(shown)}</p>

        {/* 배지 자리는 항상 잡아 둔다. 나타났다 사라질 때 카드 높이가 흔들리면 안 된다 */}
        <div className="mt-3 h-8">
          <p
            className={cx(
              "tnum inline-block rounded-full bg-tide/8 px-3 py-1.5 text-[12px] font-semibold text-tide transition-all duration-300",
              flash ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
            )}
          >
            {kpi.justAdded(won(last))}
          </p>
        </div>

        <p className="mt-1 text-[12px] leading-relaxed text-dim">
          {all ? kpi.allDone : kpi.progress(done.length, ORBS.length)}
        </p>
      </div>
    </div>
  );
}
