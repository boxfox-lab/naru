import {cx} from "@/components/ui";
import {useT} from "@/lib/i18n";
import {ruleNoteText} from "@/lib/i18n/format";
import type {RuleCheck} from "@/lib/core/types";

/*
 * 아이콘만으로는 상태가 안 읽힌다. ✓ 와 ✕ 는 색이 빠지면 구분이 안 되고,
 * 색맹이거나 화면이 밝으면 목록 전체가 그냥 회색 줄로 보인다. 말로도 적는다.
 */
export default function CheckRow({check}: {check: RuleCheck}) {
  const t = useT();
  const icon = check.state === "pass" ? "✓" : check.state === "fail" ? "✕" : "◷";
  const tone =
    check.state === "pass" ? "text-tide" : check.state === "fail" ? "text-alert" : "text-dim";
  return (
    <li className="flex gap-2.5 text-[12px] leading-relaxed">
      <span className={cx("mt-px shrink-0 font-bold", tone)}>{icon}</span>
      <span className={check.state === "fail" ? "text-fg" : "text-muted"}>
        {check.text}
        <span className={cx("ml-1", tone)}>({t.me.campaign.checkState[check.state]})</span>
        {check.note ? <span className="ml-1 text-dim">· {ruleNoteText(t, check.note)}</span> : null}
      </span>
    </li>
  );
}
