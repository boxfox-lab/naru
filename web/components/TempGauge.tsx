import {useT} from "@/lib/i18n";
import {cx} from "./ui";

/**
 * 평판 온도 — 당근 온도 모티프. 36.5°가 기준선.
 * 캠페인을 완주하면 오르고, 유지 의무를 어기면 내려간다.
 */
const MIN = 0;
const MAX = 99;
const BASE = 36.5;

/*
 * 36.5°는 등급이 아니라 출발점이다.
 *
 * 전에는 기준선에 딱 걸친 사람에게도 `양호`가 붙었다. 아직 아무것도 안 한 사람이
 * 자기가 평가받았다고 읽는다. 기준선에서는 등급 대신 그게 시작값이라고 말한다.
 */
function toneOf(temp: number) {
  if (temp >= 50) return {bar: "bg-tide", text: "text-tide", label: "great"} as const;
  if (temp > BASE) return {bar: "bg-lantern", text: "text-lantern", label: "good"} as const;
  if (temp === BASE) return {bar: "bg-lantern", text: "text-dim", label: "base"} as const;
  return {bar: "bg-alert", text: "text-alert", label: "low"} as const;
}

export default function TempGauge({
  temp,
  size = "md",
  showScale = true,
}: {
  temp: number;
  size?: "sm" | "md";
  showScale?: boolean;
}) {
  const t = useT();
  const tone = toneOf(temp);
  const pct = ((Math.min(MAX, Math.max(MIN, temp)) - MIN) / (MAX - MIN)) * 100;
  const basePct = ((BASE - MIN) / (MAX - MIN)) * 100;

  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span
          className={cx(
            "tnum font-bold tracking-tight",
            tone.text,
            size === "md" ? "text-[30px]" : "text-[19px]",
          )}
        >
          {temp.toFixed(1)}°
        </span>
        <span className="text-[12px] text-dim">{t.common.temp[tone.label]}</span>
      </div>

      <div className="relative mt-2">
        <div className="h-2 w-full overflow-hidden rounded-full bg-fg/6">
          <div
            className={cx("h-full rounded-full transition-[width] duration-1000", tone.bar)}
            style={{width: `${pct}%`}}
          />
        </div>
        {/* 기준선 36.5 */}
        <div
          className="absolute -top-0.5 h-3 w-px bg-dim"
          style={{left: `${basePct}%`}}
          aria-hidden
        />
      </div>

      {showScale ? (
        <div className="mt-1.5 flex justify-between text-[10px] text-dim">
          <span>0</span>
          <span>{t.common.temp.scaleBase}</span>
          <span>99</span>
        </div>
      ) : null}
    </div>
  );
}
