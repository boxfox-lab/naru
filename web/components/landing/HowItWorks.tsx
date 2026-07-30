import {cx} from "@/components/ui";

/**
 * 3단계 — "그래서 내가 뭘 하면 되나"에 대한 답.
 *
 * 같은 3단계가 지급자와 수령자에게 다르게 보인다. 두 관점을 나란히 둔다.
 * 표를 그리지 않고 행 구분선만 쓴다.
 */

interface Step {
  n: string;
  onchain: string;
  brand: {title: string; body: string};
  influencer: {title: string; body: string};
}

const STEPS: Step[] = [
  {
    n: "01",
    onchain: "예치 · 규칙 봉인",
    brand: {
      title: "캠페인을 만들고 예치한다",
      body: "목표를 고르면 단가와 상한이 채워집니다. 서명 한 번으로 예산이 잠깁니다.",
    },
    influencer: {
      title: "조건을 보고 수락한다",
      body: "무엇을 하면 얼마인지 숫자로 봅니다. 돈이 잠겼는지도 같이 봅니다.",
    },
  },
  {
    n: "02",
    onchain: "성과 어테스테이션",
    brand: {
      title: "초안을 검토하고 승인한다",
      body: "게시 전에 위반을 걸러냅니다. 올라간 뒤 분쟁하는 것보다 쌉니다.",
    },
    influencer: {
      title: "올리고 링크를 제출한다",
      body: "규칙 체크가 즉시 표시됩니다. 통과 못 할 초안에 시간을 쓰지 않습니다.",
    },
  },
  {
    n: "03",
    onchain: "조건부 자동 지급",
    brand: {
      title: "채운 만큼만 빠져나간다",
      body: "미이행분은 그대로 환불됩니다. 안 한 일에 돈이 나가지 않습니다.",
    },
    influencer: {
      title: "잔액이 오른다",
      body: "브랜드의 결심을 기다리지 않습니다. 컨트랙트가 지급합니다.",
    },
  },
];

function Col({label, tone, step}: {label: string; tone: "brand" | "kol"; step: Step["brand"]}) {
  return (
    <div>
      <div
        className={cx(
          "mb-3 text-[12px] font-semibold tracking-wide",
          tone === "kol" ? "text-tide" : "text-dim",
        )}
      >
        {label}
      </div>
      <p className="text-[17px] leading-snug font-bold text-fg">{step.title}</p>
      <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">{step.body}</p>
    </div>
  );
}

export default function HowItWorks() {
  return (
    <div className="mt-14">
      {STEPS.map((s, i) => (
        <div key={s.n} className={cx("py-10", i > 0 && "border-t border-line-soft")}>
          <div className="grid gap-8 md:grid-cols-[7rem_1fr_1fr] md:gap-10">
            <div>
              <div className="font-mono text-[28px] leading-none font-bold text-tide/50">{s.n}</div>
              <div className="mt-3 text-[12px] leading-tight text-dim">{s.onchain}</div>
            </div>
            <Col label="광고주" tone="brand" step={s.brand} />
            <Col label="인플루언서" tone="kol" step={s.influencer} />
          </div>
        </div>
      ))}
    </div>
  );
}
