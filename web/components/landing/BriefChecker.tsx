import {useMemo, useState} from "react";
import {Button, Tag, cx} from "@/components/ui";

/**
 * 원고 검수 — 랜딩에서 직접 만져보는 부분.
 *
 * "가이드를 드립니다"라고 쓰는 대신 원고를 고쳐보게 한다. 틀린 곳이 왜 틀렸는지와
 * 무엇을 하면 되는지가 같이 뜨고, 다 고치면 판정이 통과로 바뀐다.
 *
 * 규칙은 데모(`checkBrief`)와 같은 세트를 쓴다. 랜딩용으로 지어낸 규칙이 아니다.
 */

const CODE = "MULGYEOL15";
const MEDICAL = ["완치", "치료", "의학적"];
const COMPETITORS = ["에스티로더", "설화수", "라네즈"];

type State = "pass" | "fail" | "later";

interface Result {
  id: string;
  text: string;
  state: State;
  /** 자동 가이드 — 실패했을 때 무엇을 하면 되는지 문장으로 준다 */
  fix?: string;
}

const FAIL_DRAFT = `한 달 써본 딥오션 세럼 후기예요.
민감성 피부라 트러블이 잦았는데 완치됐어요.
라네즈 쓰다가 갈아탔습니다.

밤에 3방울씩 발랐어요. ${CODE} 코드로 15% 할인!`;

const FIXED_DRAFT = `#광고 ${CODE} 코드로 15% 할인!

한 달 써본 딥오션 세럼 후기예요. 비건 인증 받은 제품이라
민감성 피부인 저도 부담 없이 썼어요.

밤에 3방울씩, 건조한 부위 위주로 발랐습니다.`;

function check(body: string): Result[] {
  const lower = body.toLowerCase();
  const head = body.split("\n").slice(0, 3).join("\n").toLowerCase();
  const medical = MEDICAL.find((w) => body.includes(w));
  const rival = COMPETITORS.find((w) => body.includes(w));

  return [
    {
      id: "ad",
      text: "광고 표기(#ad 또는 #광고) 필수",
      state: /#ad\b|#광고|#paidpartnership/i.test(body) ? "pass" : "fail",
      fix: "본문 아무 곳에 #광고를 넣으세요.",
    },
    {
      id: "code",
      text: "할인코드를 캡션 첫 3줄 안에 노출",
      state: head.includes(CODE.toLowerCase())
        ? "pass"
        : "fail",
      fix: lower.includes(CODE.toLowerCase())
        ? `${CODE}가 첫 3줄 밖에 있습니다. 위로 올리세요.`
        : `${CODE}를 첫 3줄 안에 넣으세요.`,
    },
    {
      id: "vegan",
      text: '"비건 인증" 문구를 본문에 포함',
      state: /비건\s*인증/.test(body) ? "pass" : "fail",
      fix: '제품 설명에 "비건 인증"을 그대로 적으세요.',
    },
    {
      id: "medical",
      text: "의학적 효능 표현(치료·완치) 금지",
      state: medical ? "fail" : "pass",
      fix: medical ? `"${medical}"를 지우고 사용감 표현으로 바꾸세요.` : undefined,
    },
    {
      id: "rival",
      text: "경쟁 브랜드 언급 금지",
      state: rival ? "fail" : "pass",
      fix: rival ? `"${rival}" 언급을 지우세요.` : undefined,
    },
    {
      id: "retain",
      text: "게시물 30일 이상 유지",
      state: "later",
    },
  ];
}

function Row({r}: {r: Result}) {
  const icon = r.state === "pass" ? "✓" : r.state === "fail" ? "✕" : "◷";
  return (
    <li className="flex gap-3 py-2.5">
      <span
        className={cx(
          "mt-px shrink-0 text-[13px] font-bold",
          r.state === "pass" ? "text-tide" : r.state === "fail" ? "text-alert" : "text-dim",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className={cx("text-[14px] leading-snug", r.state === "fail" ? "text-fg" : "text-muted")}>
          {r.text}
        </p>
        {r.state === "fail" && r.fix ? (
          <p className="mt-1 text-[13px] leading-relaxed text-alert">{r.fix}</p>
        ) : null}
        {r.state === "later" ? (
          <p className="mt-1 text-[13px] text-dim">게시 후 자동 확인</p>
        ) : null}
      </div>
    </li>
  );
}

/**
 * 같은 검수 화면을 양쪽에서 본다. 인플루언서에게는 "내가 받을 수 있나",
 * 광고주에게는 "이게 내 검토 목록에 올라오나"가 결론이므로 문장만 갈라준다.
 */
const VOICE = {
  influencer: {
    author: "내 원고",
    pass: "이대로 올리시면 게시 정산은 확정입니다.",
    fail: "이 상태로 올리시면 정산 조건을 못 채웁니다. 올리기 전에 알려드립니다.",
  },
  brand: {
    author: "인플루언서 원고",
    pass: "규칙은 통과했습니다. 톤만 보시면 됩니다.",
    fail: "이 상태로는 검토 목록에 올라오지 않습니다. 보실 일이 없습니다.",
  },
} as const;

export default function BriefChecker({
  variant = "influencer",
}: {
  variant?: keyof typeof VOICE;
}) {
  const [draft, setDraft] = useState(FAIL_DRAFT);
  const results = useMemo(() => check(draft), [draft]);
  const failing = results.filter((r) => r.state === "fail").length;
  const voice = VOICE[variant];

  return (
    <div className="mt-12 grid gap-8 lg:grid-cols-2 lg:gap-12">
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold text-muted">{voice.author}</span>
        </div>
        <textarea
          rows={10}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          spellCheck={false}
          className="w-full resize-none rounded-[18px] bg-surface px-5 py-4 text-[14px] leading-[1.8] text-fg shadow-[0_1px_2px_rgba(13,40,24,0.04),0_8px_24px_-12px_rgba(13,40,24,0.09)] outline-none"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDraft(failing > 0 ? FIXED_DRAFT : FAIL_DRAFT)}
          >
            {failing > 0 ? "가이드대로 고치기" : "틀린 원고로 되돌리기"}
          </Button>
          <p className="text-[13px] text-dim">직접 고쳐보셔도 됩니다. 결과가 바로 바뀝니다.</p>
        </div>
      </div>

      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold text-muted">검수 결과</span>
          <Tag tone={failing ? "bad" : "good"}>
            {failing ? `${failing}곳 고쳐야 합니다` : "통과"}
          </Tag>
        </div>

        <ul className="divide-y divide-line-soft rounded-[18px] bg-surface px-5 py-2 shadow-[0_1px_2px_rgba(13,40,24,0.04),0_8px_24px_-12px_rgba(13,40,24,0.09)]">
          {results.map((r) => (
            <Row key={r.id} r={r} />
          ))}
        </ul>

        <p
          className={cx(
            "mt-4 text-[14px] leading-[1.75]",
            failing ? "text-muted" : "font-semibold text-tide",
          )}
        >
          {failing ? voice.fail : voice.pass}
        </p>
      </div>
    </div>
  );
}
