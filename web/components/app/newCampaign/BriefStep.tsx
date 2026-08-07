import {Button, Card, Tag} from "@/components/ui";
import {computeBriefHash, shortBrief} from "@/lib/core/brief";
import {RULE_TONE} from "@/lib/core/labels";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {StepHead} from "./Chrome";

/* ─────────────────────────── 6. 요청사항 ─────────────────────────── */

export default function BriefStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  const t = useT();
  const BR = t.app.newCampaign.brief;
  /* 규칙이 바뀌면 해시도 바뀐다. 이게 안 움직이면 "고정된다"는 말이 거짓이 된다 */
  const setRules = (rules: Campaign["rules"]) =>
    setDraft({...draft, rules, briefHash: computeBriefHash(rules)});

  return (
    <>
      <StepHead
        title={BR.title}
        guide={
          <>
            {BR.guide1}
            <strong className="text-fg">{BR.guideStrong}</strong>
            {BR.guide2}
          </>
        }
        /*
         * 규칙을 고치면 이 값이 즉시 바뀐다. 고정된다는 말의 근거다.
         * `온체인 고정`으로 쓰지 않는다 — 체인에 들어가는 건 예치하는 순간이고,
         * 이 화면에서는 아직 계산만 하고 있다.
         */
        meter={
          <span className="shrink-0 text-right text-[11px] text-dim">
            <span className="font-mono">briefHash {shortBrief(draft.briefHash)}</span>
            <span className="mt-0.5 block">{BR.hashNote}</span>
          </span>
        }
      />

      <Card className="p-6">
        <div className="space-y-2">
          {draft.rules.map((rule) => (
            <div
              key={rule.id}
              className="flex items-start gap-3 rounded-lg border border-line bg-ink/40 p-3"
            >
              <Tag tone={RULE_TONE[rule.kind]}>{t.common.rule[rule.kind]}</Tag>
              <input
                value={rule.text}
                onChange={(e) =>
                  setRules(draft.rules.map((r) => (r.id === rule.id ? {...r, text: e.target.value} : r)))
                }
                className="min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none"
              />
              <button
                onClick={() => setRules(draft.rules.filter((r) => r.id !== rule.id))}
                className="shrink-0 text-[12px] text-dim hover:text-alert"
              >
                {t.common.action.remove}
              </button>
            </div>
          ))}
        </div>

        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => setRules([...draft.rules, {id: `r${Date.now()}`, kind: "must", text: ""}])}
        >
          {BR.addRule}
        </Button>
      </Card>
    </>
  );
}
