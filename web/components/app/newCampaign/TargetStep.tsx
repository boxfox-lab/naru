import {Card, Field, Input, Select, cx} from "@/components/ui";
import {CATEGORIES} from "@/lib/core/presets";
import type {Access, Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {StepHead} from "./Chrome";

/* ─────────────────────────── 3. 타겟 크리에이터 ─────────────────────────── */

/* `allowlist`(직접 지명)는 뺐다 — 고를 크리에이터 명단이 없으면 성립하지 않는다 */
const ACCESS_ORDER = ["open", "reputation"] as const satisfies readonly Access[];

/*
 * 크리에이터 얼굴·목록(`Avatar`·`Faces`·`Row`)이 여기 있었다. 그리려면 명단이
 * 있어야 하는데 그 명단이 우리가 지어낸 60명이었다 (2026-08-05에 지웠다).
 * 실제로 등록한 사람을 셀 수 있게 되면 그때 다시 만든다.
 */

/**
 * 3 · 타게팅.
 *
 * ⚠️ 여기에 "조건에 맞는 41명" 같은 수와 얼굴 목록이 있었다. 그 명단은 우리가
 * 지어낸 인플루언서 60명이었고, 실제로 등록한 사람과 아무 상관이 없었다
 * (2026-08-05에 지웠다). 셀 수 있는 출처가 생기기 전에는 수를 적지 않는다.
 *
 * `직접 지명`도 같이 없앴다 — 고를 명단이 있어야 성립하는 모드다. 남은 건
 * 전체 공개와 조건 타게팅 둘이고, 둘 다 체인에 그대로 실린다.
 */
export default function TargetStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  const t = useT();
  const T = t.app.newCampaign.target;

  const setEl = (patch: Partial<Campaign["eligibility"]>) =>
    setDraft({...draft, eligibility: {...draft.eligibility, ...patch}});

  return (
    <>
      <StepHead title={T.title} guide={T.guide} />

      <Card className="p-6">
        {/* 모집 방식 */}
        <div className="grid gap-2 sm:grid-cols-2">
          {ACCESS_ORDER.map((mode) => {
            const on = draft.access === mode;
            return (
              <button
                key={mode}
                onClick={() => setDraft({...draft, access: mode})}
                className={cx(
                  "rounded-xl border p-4 text-left transition-colors",
                  on ? "border-tide bg-tide/6" : "border-line bg-surface hover:border-tide/40",
                )}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cx(
                      "grid size-4 shrink-0 place-items-center rounded-full border",
                      on ? "border-tide bg-tide" : "border-line",
                    )}
                  >
                    {on ? <span className="size-1.5 rounded-full bg-ink" /> : null}
                  </span>
                  <span className={cx("text-[13px] font-semibold", on ? "text-tide" : "text-fg")}>
                    {T.access[mode].label}
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-dim">{T.access[mode].desc}</p>
              </button>
            );
          })}
        </div>

        {/* 조건 — reputation일 때만 */}
        {draft.access === "reputation" ? (
          <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
            {/* `기본 36.5°`가 무엇의 기본인지 없었다. 아무 기록 없는 사람의 출발점이다 */}
            <Field label={T.minTempLabel} hint={T.minTempHint}>
              <Input
                type="number"
                step="0.5"
                value={draft.eligibility.minTemp}
                onChange={(e) => setEl({minTemp: +e.target.value})}
                className="h-11"
              />
            </Field>
            <Field label={T.minFollowersLabel}>
              <Input
                type="number"
                step="1000"
                value={draft.eligibility.minFollowers}
                onChange={(e) => setEl({minFollowers: +e.target.value})}
                className="h-11"
              />
            </Field>
            <Field label={T.categoryLabel}>
              <Select
                value={draft.eligibility.category}
                onChange={(e) => setEl({category: e.target.value})}
                className="h-11"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {T.categoryName[c] ?? c}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}

        {/*
          조건이 무엇을 하는지만 적는다. 몇 명이 통과하는지는 세지 않는다 —
          등록한 크리에이터를 셀 수 있는 출처가 아직 없다 (UX.md §8.1).
        */}
        <p className="mt-5 border-t border-line pt-5 text-[12px] leading-relaxed text-muted">
          {draft.access === "open" ? T.openNote(draft.seats) : T.reputationNote}
        </p>
      </Card>
    </>
  );
}
