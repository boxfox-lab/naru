import {useMemo, useState} from "react";
import {Button, cx} from "@/components/ui";

/**
 * 원고 컨펌 — 올리기 전에 걸리는 곳을 원고 위에 바로 표시한다.
 *
 * 이전 버전은 흐름 바 + 입력창 + 규칙 6줄 목록으로 세로가 너무 길었고,
 * "규칙 목록"을 읽어야 이해되는 구조였다. 지금은 원고 자체에 밑줄이 그어져서
 * 읽지 않아도 보인다. 통과한 규칙은 화면에 올리지 않는다 — 볼 이유가 없다.
 *
 * 규칙 세트는 데모(`checkBrief`)와 같다. 랜딩용으로 지어낸 규칙이 아니다.
 */

const CODE = "MULGYEOL15";
const MEDICAL = ["완치", "치료", "의학적"];
const COMPETITORS = ["에스티로더", "설화수", "라네즈"];

const FAIL_DRAFT = `한 달 써본 딥오션 세럼 후기예요.
민감성 피부라 트러블이 잦았는데 완치됐어요.
라네즈 쓰다가 갈아탔습니다.

밤에 3방울씩 발랐어요. ${CODE} 코드로 15% 할인!`;

const FIXED_DRAFT = `#광고 ${CODE} 코드로 15% 할인!

한 달 써본 딥오션 세럼 후기예요. 비건 인증 받은 제품이라
민감성 피부인 저도 부담 없이 썼어요.

밤에 3방울씩, 건조한 부위 위주로 발랐습니다.`;

interface Flag {
  /** 화면에 보여줄 말 */
  word: string;
  why: string;
}

/** 지워야 할 것은 원고에 실제로 있으므로 밑줄을 그을 수 있다. 넣어야 할 것은 없으니 칩으로만 알린다 */
function check(body: string) {
  const head = body.split("\n").slice(0, 3).join("\n");

  const remove: Flag[] = [];
  const med = MEDICAL.find((w) => body.includes(w));
  if (med) remove.push({word: med, why: "효능을 단정하는 말이에요"});
  const rival = COMPETITORS.find((w) => body.includes(w));
  if (rival) remove.push({word: rival, why: "경쟁 브랜드예요"});

  const add: Flag[] = [];
  if (!/#ad\b|#광고|#paidpartnership/i.test(body)) {
    add.push({word: "#광고", why: "광고 표기가 빠졌어요"});
  }
  if (!/비건\s*인증/.test(body)) {
    add.push({word: "비건 인증", why: "꼭 넣어야 하는 문구예요"});
  }
  if (!head.includes(CODE)) {
    add.push({word: `${CODE}를 첫 3줄 안에`, why: "할인코드 자리가 정해져 있어요"});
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

function Chip({tone, label, why}: {tone: "remove" | "add" | "later"; label: string; why: string}) {
  return (
    <li
      className={cx(
        "flex items-baseline gap-2 rounded-full py-1.5 pr-4 pl-3 text-[13px]",
        tone === "later" ? "bg-surface-2 text-dim" : "bg-alert/8 text-alert",
      )}
    >
      <span className="font-semibold">
        {tone === "remove" ? "빼기" : tone === "add" ? "넣기" : "나중"}
      </span>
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
const VOICE = {
  influencer: {
    caption: "올리기 전에 이렇게 검수 받아요",
    author: "내가 쓴 원고",
    pass: "이대로 올리시면 돼요. 올린 뒤에 수정 요청은 오지 않아요.",
  },
  brand: {
    caption: "크리에이터가 올리기 전에 보는 화면입니다",
    author: "크리에이터가 쓴 원고",
    pass: "규칙은 통과했어요. 톤만 보시면 돼요.",
  },
} as const;

export default function BriefChecker({variant = "influencer"}: {variant?: keyof typeof VOICE}) {
  const [fixed, setFixed] = useState(false);
  const draft = fixed ? FIXED_DRAFT : FAIL_DRAFT;
  const {remove, add, total} = useMemo(() => check(draft), [draft]);
  const voice = VOICE[variant];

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
          {total > 0 ? `${total}곳 고치면 돼요` : "다 맞췄어요"}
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
            <Chip key={f.word} tone="remove" label={f.word} why={f.why} />
          ))}
          {add.map((f) => (
            <Chip key={f.word} tone="add" label={f.word} why={f.why} />
          ))}
          <Chip tone="later" label="30일 유지" why="올린 뒤에 확인해요" />
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant={total > 0 ? "primary" : "outline"}
            onClick={() => setFixed(!fixed)}
          >
            {total > 0 ? "짚어준 대로 고치기" : "고치기 전으로"}
          </Button>
          <p className={cx("text-[13px]", total > 0 ? "text-dim" : "font-semibold text-tide")}>
            {total > 0 ? "고칠 곳은 올리기 전에 알려드려요." : voice.pass}
          </p>
        </div>
      </div>
    </div>
  );
}
