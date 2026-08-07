import type {ReactNode} from "react";
import {cx} from "@/components/ui";
import {useT} from "@/lib/i18n";
import {STEPS} from "./steps";

/** 위저드가 쓰는 껍데기 — 왼쪽 단계 목록과 각 단계의 머리말 */

/**
 * 단계 표시.
 *
 * 가로로 두면 스크롤하는 순간 사라져서, 긴 폼 중간에 "지금 어디냐"를 잃는다.
 * 왼쪽에 붙여 두면 항상 보이고 세로 공간도 돌려받는다.
 */
export function StepNav({step, onJump}: {step: number; onJump: (i: number) => void}) {
  const t = useT();
  return (
    <nav className="md:sticky md:top-20">
      <ol className="flex gap-x-4 gap-y-2 overflow-x-auto md:block md:space-y-1 md:overflow-visible">
        {STEPS.map(({slug}, i) => {
          const done = i < step;
          const now = i === step;
          return (
            <li key={slug} className="shrink-0">
              <button
                type="button"
                /* 지나온 단계로만 돌아간다. 앞질러 가면 빈 값으로 다음 화면이 뜬다 */
                disabled={!done}
                onClick={() => onJump(i)}
                className={cx(
                  "flex w-full items-center gap-2.5 rounded-lg py-2 text-left text-[13px] transition-colors md:px-3",
                  now && "md:bg-fg/5 font-semibold text-fg",
                  done && "text-tide hover:md:bg-fg/5",
                  !now && !done && "text-dim",
                  done ? "cursor-pointer" : "cursor-default",
                )}
              >
                <span
                  className={cx(
                    "grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold",
                    done
                      ? "bg-tide text-ink"
                      : now
                        ? "border border-tide text-tide"
                        : "border border-line",
                  )}
                >
                  {done ? "✓" : i + 1}
                </span>
                {t.app.newCampaign.steps[slug]}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * 단계 머리말.
 *
 * 한 단계가 한 가지만 물어보게 쪼갠 뒤로는, 카드 제목이 곧 화면 제목이 됐다.
 * 둘을 겹쳐 두면 같은 말이 두 번 보인다. 제목은 카드 밖으로 꺼내고
 * 지금 값(노출 인원·예치 예정액)은 그 줄 오른쪽에 붙인다.
 */
export function StepHead({title, guide, meter}: {title: string; guide: ReactNode; meter?: ReactNode}) {
  return (
    <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
      <div className="min-w-0">
        <h2 className="text-[17px] font-bold text-fg">{title}</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">{guide}</p>
      </div>
      {meter}
    </div>
  );
}
