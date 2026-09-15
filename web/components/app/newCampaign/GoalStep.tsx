import {Tag} from "@/components/ui";
import {GOALS, defaultPlatform} from "@/lib/core/presets";
import type {Goal} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {termCopy, termSource} from "@/lib/i18n/format";
import {StepHead} from "./Chrome";

/* ─────────────────────────── 1. 목표 선택 ─────────────────────────── */

export default function GoalStep({onPick}: {onPick: (goal: Goal) => void}) {
  const t = useT();
  const N = t.app.newCampaign;
  return (
    <>
      <StepHead title={N.goalStep.title} guide={N.goalStep.guide} />

      {(["web3", "commerce"] as const).map((seg) => (
        <section key={seg} className="mb-7 last:mb-0">
          <h2 className="mb-2.5 text-[12px] font-semibold text-dim">{N.segment[seg]}</h2>
          <div className="space-y-2.5">
        {GOALS.filter((g) => g.segment === seg).map((goal) => {
          const g = N.goal[goal.id as keyof typeof N.goal];
          return (
          <button
            key={goal.id}
            onClick={() => onPick(goal)}
            className="group block w-full rounded-xl border border-line bg-surface p-5 text-left transition-colors hover:border-tide/50"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-[16px] font-bold text-fg">{g.title}</span>
                  <span className="text-[11px] text-dim">{g.forWhom}</span>
                  {goal.popular ? <Tag tone="good">{N.goalStep.popular}</Tag> : null}
                </div>
                <p className="mt-1.5 text-[13px] text-muted">{g.desc}</p>
              </div>
              {/* 눌리는 줄이라는 표시. 한국 서비스 목록은 화살표가 관습이다 */}
              <span
                className="mt-1 shrink-0 text-[15px] text-dim transition-transform group-hover:translate-x-0.5 group-hover:text-tide"
                aria-hidden
              >
                ›
              </span>
            </div>

            {/* 이 목표가 조립하는 KPI와 각각의 검증 방법 */}
            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-line-soft pt-3.5">
              {goal.termKinds.map((kind) => {
                const copy = termCopy(t, kind);
                return (
                  <div key={kind} className="flex items-baseline gap-2">
                    <dt className="text-[12px] font-medium text-fg">{copy.label}</dt>
                    {/* 아직 초안이 없다 — 이 목표를 고르면 정해질 매체로 말한다 */}
                    <dd className="text-[11px] text-dim">
                      {termSource(t, kind, defaultPlatform(goal.segment))}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </button>
          );
        })}
          </div>
        </section>
      ))}
    </>
  );
}
