import {cx} from "@/components/ui";
import type {RuleCheck} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {ruleNoteText} from "@/lib/i18n/format";

export default function CheckList({checks}: {checks: RuleCheck[]}) {
  const t = useT();
  return (
    <ul className="space-y-1.5">
      {checks.map((c) => (
        <li key={c.ruleId} className="flex gap-2 text-[12px] leading-relaxed">
          <span
            className={cx(
              "font-bold",
              c.state === "pass" ? "text-tide" : c.state === "fail" ? "text-alert" : "text-dim",
            )}
          >
            {c.state === "pass" ? "✓" : c.state === "fail" ? "✕" : "◷"}
          </span>
          <span className={c.state === "fail" ? "text-fg" : "text-muted"}>
            {c.text}
            {c.note ? <span className="ml-1 text-dim">— {ruleNoteText(t, c.note)}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
