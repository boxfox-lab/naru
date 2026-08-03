import {cx} from "../ui";
import type {MyStage} from "@/lib/core/store";

/**
 * 어디까지 왔나 — 참여 · 검수 · 게시 · 정산.
 *
 * 금액 막대가 아니라 단계 막대다. 크리에이터가 궁금한 건 "얼마나 남았나"가 아니라
 * "지금 누구 차례인가"다. 되돌아온 건은 검수 자리를 빨갛게 표시해 눈에 걸리게 한다.
 */

const STEPS = ["참여", "검수", "게시", "정산"];

/** 몇 개까지 끝났는지 */
const DONE: Record<MyStage, number> = {
  open: 0,
  joined: 1,
  review: 1,
  rejected: 1,
  approved: 2,
  posted: 3,
  earning: 3,
  done: 4,
};

export default function StageSteps({stage}: {stage: MyStage}) {
  const done = DONE[stage];
  const failed = stage === "rejected";

  return (
    <div className="flex items-center">
      {STEPS.map((label, i) => {
        const complete = i < done;
        const current = i === done && stage !== "done";
        const bad = failed && i === 1;

        return (
          <div key={label} className={cx("flex items-center", i > 0 && "flex-1")}>
            {i > 0 ? (
              <span
                className={cx("mx-1.5 h-px flex-1", complete ? "bg-tide/45" : "bg-line")}
                aria-hidden
              />
            ) : null}
            <span className="flex items-center gap-1.5">
              <span
                className={cx(
                  "grid size-[15px] shrink-0 place-items-center rounded-full text-[9px] font-bold transition-colors",
                  bad
                    ? "bg-alert text-ink"
                    : complete
                      ? "bg-tide text-ink"
                      : current
                        ? "border-[1.5px] border-tide bg-surface"
                        : "border border-line bg-surface",
                )}
                aria-hidden
              >
                {bad ? "!" : complete ? "✓" : ""}
              </span>
              <span
                className={cx(
                  "text-[11px] whitespace-nowrap",
                  bad ? "font-semibold text-alert" : complete || current ? "text-fg" : "text-dim",
                )}
              >
                {label}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
