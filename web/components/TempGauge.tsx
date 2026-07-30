import {cx} from "./ui";

/**
 * 평판 온도 — 당근 온도 모티프. 36.5°가 기준선.
 * 캠페인을 완주하면 오르고, 유지 의무를 어기면 내려간다.
 */
const MIN = 0;
const MAX = 99;
const BASE = 36.5;

function toneOf(temp: number) {
  if (temp >= 50) return {bar: "bg-tide", text: "text-tide", label: "매우 좋음"};
  if (temp >= BASE) return {bar: "bg-lantern", text: "text-lantern", label: "양호"};
  return {bar: "bg-alert", text: "text-alert", label: "주의"};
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
        <span className="text-[12px] text-dim">{tone.label}</span>
      </div>

      <div className="relative mt-2">
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/6">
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
          <span>기준 36.5</span>
          <span>99</span>
        </div>
      ) : null}
    </div>
  );
}
