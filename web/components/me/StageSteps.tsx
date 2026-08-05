import {cx} from "../ui";
import type {MyStage} from "@/lib/core/store";
import {useT} from "@/lib/i18n";

/**
 * 어디까지 왔나 — 참여 · 검수 · 게시 · 정산.
 *
 * 금액 막대가 아니라 단계 막대다. 크리에이터가 궁금한 건 "얼마나 남았나"가 아니라
 * "지금 누구 차례인가"다. 되돌아온 건은 검수 자리를 빨갛게 표시해 눈에 걸리게 한다.
 */

/**
 * 검수를 안 거는 광고에는 `검수` 칸을 그리지 않는다.
 * 지나갈 수 없는 칸을 그려 두면 "여기서 막힌 건가" 로 읽힌다.
 */
const STEPS_REVIEW = ["join", "review", "post", "settle"] as const;
const STEPS_DIRECT = ["join", "post", "settle"] as const;

/** 몇 개까지 끝났는지 */
const DONE: Record<MyStage, number> = {
  open: 0,
  joined: 1,
  review: 1,
  rejected: 1,
  approved: 2,
  /* 검수 칸이 없는 막대에서 `게시` 가 두 번째다 */
  ready: 1,
  posted: 3,
  earning: 3,
  done: 4,
};

/** 검수 칸을 뺀 막대의 자리. `검수` 이후 단계는 한 칸씩 당겨진다 */
const DONE_DIRECT: Partial<Record<MyStage, number>> = {
  open: 0,
  ready: 1,
  posted: 2,
  earning: 2,
  done: 3,
};

export default function StageSteps({
  stage,
  hasReview = true,
}: {
  stage: MyStage;
  hasReview?: boolean;
}) {
  const t = useT();
  const STEPS = hasReview ? STEPS_REVIEW : STEPS_DIRECT;
  const done = (hasReview ? DONE[stage] : DONE_DIRECT[stage]) ?? DONE[stage];
  const failed = stage === "rejected";

  return (
    <div className="flex items-center">
      {STEPS.map((key, i) => {
        const complete = i < done;
        const current = i === done && stage !== "done";
        const bad = failed && i === 1;

        return (
          <div key={key} className={cx("flex items-center", i > 0 && "flex-1")}>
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
                {t.me.shared.steps[key]}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
