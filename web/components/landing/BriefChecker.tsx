import {useMemo, useState} from "react";
import {Button, cx} from "@/components/ui";
import {type Dict, useT} from "@/lib/i18n";

/**
 * 원고 컨펌 — 올리기 전에 걸리는 곳을 원고 위에 바로 표시한다.
 *
 * 이전 버전은 흐름 바 + 입력창 + 규칙 6줄 목록으로 세로가 너무 길었고,
 * "규칙 목록"을 읽어야 이해되는 구조였다. 지금은 원고 자체에 밑줄이 그어져서
 * 읽지 않아도 보인다. 통과한 규칙은 화면에 올리지 않는다 — 볼 이유가 없다.
 *
 * 규칙 세트는 앱(`checkBrief`)와 같다. 랜딩용으로 지어낸 규칙이 아니다.
 */

interface Flag {
  /** 화면에 보여줄 말 */
  word: string;
  why: string;
}

/**
 * 지워야 할 것은 원고에 실제로 있으므로 밑줄을 그을 수 있다.
 * 넣어야 할 것은 없으니 칩으로만 알린다.
 *
 * 검사할 낱말과 정규식을 사전에서 받는다. 한국어 낱말을 박아 두면 영어 원고에서는
 * 아무것도 안 걸려서, 도구가 고장 난 것처럼 보인다.
 */
function check(body: string, b: Dict["landing"]["parts"]["brief"]) {
  const head = body.split("\n").slice(0, 3).join("\n");

  const remove: Flag[] = [];
  const med = b.medical.find((w) => body.includes(w));
  if (med) remove.push({word: med, why: b.why.medical});
  const rival = b.competitors.find((w) => body.includes(w));
  if (rival) remove.push({word: rival, why: b.why.competitor});

  const add: Flag[] = [];
  if (!new RegExp(b.adTagPattern, "i").test(body)) {
    add.push({word: b.adTag, why: b.why.adTag});
  }
  if (!new RegExp(b.veganPattern, "i").test(body)) {
    add.push({word: b.veganLabel, why: b.why.vegan});
  }
  if (!head.includes(b.code)) {
    add.push({word: b.codeInHead(b.code), why: b.why.codePlace});
  }

  return {remove, add, total: remove.length + add.length};
}

/** 원고 본문 — 걸린 낱말에만 물결 밑줄을 그린다 */
function Draft({body, marks}: {body: string; marks: string[]}) {
  if (marks.length === 0) return <>{body}</>;
  const re = new RegExp(`(${marks.join("|")})`, "g");
  return (
    <>
      {body.split(re).map((part, i) =>
        marks.includes(part) ? (
          <mark
            key={i}
            className="rounded-[3px] bg-alert/12 px-0.5 text-alert underline decoration-alert/70 decoration-wavy underline-offset-[5px]"
          >
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function Chip({
  tone,
  label,
  why,
  name,
}: {
  tone: "remove" | "add" | "later";
  label: string;
  why: string;
  name: string;
}) {
  return (
    <li
      className={cx(
        "flex items-baseline gap-2 rounded-full py-1.5 pr-4 pl-3 text-[13px]",
        tone === "later" ? "bg-surface-2 text-dim" : "bg-alert/8 text-alert",
      )}
    >
      <span className="font-semibold">{name}</span>
      <span className={cx("font-semibold", tone === "later" ? "text-muted" : "text-fg")}>
        {label}
      </span>
      <span className={tone === "later" ? "text-dim" : "text-alert/80"}>{why}</span>
    </li>
  );
}

/**
 * 같은 화면을 양쪽에서 본다. 크리에이터에게는 "내가 받을 수 있나",
 * 광고주에게는 "이게 내 목록에 올라오나"가 결론이라 마지막 한 줄만 갈라 쓴다.
 */
type Variant = keyof Dict["landing"]["parts"]["brief"]["voice"];

export default function BriefChecker({variant = "influencer"}: {variant?: Variant}) {
  const t = useT();
  const b = t.landing.parts.brief;
  const [fixed, setFixed] = useState(false);
  const draft = fixed ? b.fixedDraft : b.failDraft;
  const {remove, add, total} = useMemo(() => check(draft, b), [draft, b]);
  const voice = b.voice[variant];

  return (
    <div className="mt-10 max-w-3xl overflow-hidden rounded-[22px] bg-surface shadow-[0_1px_2px_rgba(13,40,24,0.04),0_8px_24px_-12px_rgba(13,40,24,0.09)]">
      {/* 이 카드가 누구 화면인지가 안 보이면 도구의 의미가 통째로 사라진다.
          옅은 회색 캡션으로는 눈에 안 걸려서 딥그린 타이틀 바로 올렸다 */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-fg px-6 py-4">
        <p className="text-[15px] font-semibold text-ink">{voice.caption}</p>
        <span
          className={cx(
            "rounded-full px-3 py-1 text-[12px] font-semibold transition-colors duration-300",
            total > 0 ? "bg-alert text-white" : "bg-lime text-fg",
          )}
        >
          {total > 0 ? b.toFix(total) : b.allFixed}
        </span>
      </div>

      <div key={fixed ? "fixed" : "fail"} className="animate-[riseIn_.28s_ease-out] px-6 pt-5 pb-6">
        <p className="mb-2.5 text-[12px] text-dim">{voice.author}</p>
        <p className="text-[15px] leading-[1.9] whitespace-pre-line text-fg">
          <Draft body={draft} marks={remove.map((f) => f.word)} />
        </p>
      </div>

      <div className="border-t border-line-soft px-6 py-4">
        <ul className="flex flex-wrap gap-2">
          {remove.map((f) => (
            <Chip key={f.word} tone="remove" name={b.chip.remove} label={f.word} why={f.why} />
          ))}
          {add.map((f) => (
            <Chip key={f.word} tone="add" name={b.chip.add} label={f.word} why={f.why} />
          ))}
          <Chip tone="later" name={b.chip.later} label={b.retentionLabel} why={b.retentionWhy} />
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant={total > 0 ? "primary" : "outline"}
            onClick={() => setFixed(!fixed)}
          >
            {total > 0 ? b.fixIt : b.undo}
          </Button>
          <p className={cx("text-[13px]", total > 0 ? "text-dim" : "font-semibold text-tide")}>
            {total > 0 ? b.hint : voice.pass}
          </p>
        </div>
      </div>
    </div>
  );
}
