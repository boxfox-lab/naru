import {cx} from "@/components/ui";

/**
 * 3단계 — "그래서 내가 뭘 하면 되나"에 대한 답.
 *
 * 같은 사건이 지급자와 수령자에게 다르게 보인다. 두 관점을 좌우에 두고
 * 가운데에 온체인 레일을 세운다. 위 섹션의 "광고주 → 금고 → 크리에이터"를
 * 세로로 세 번 반복하는 구조라, 페이지 전체가 한 줄기로 읽힌다.
 *
 * 레일 위 노드에 붙는 건 온체인에서 실제로 일어나는 일이다. 이게 이 제품의
 * 차별점이라 번호보다 크게 다루지는 않되 묻히지도 않게 둔다.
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
    onchain: "예치 · 조건 확정",
    brand: {
      title: "캠페인을 만들고 예산을 예치",
      body: "목표를 고르면 조건별 단가와 상한이 채워집니다. 서명 한 번으로 예산이 에스크로에 보관됩니다.",
    },
    influencer: {
      // UX.md §6 — 크리에이터에게 온체인·지갑·서명을 노출하지 않는다. "확인한다"까지만 쓴다
      title: "조건과 예치 금액을 확인하고 수락",
      body: "무엇을 하면 얼마인지, 그 대금이 실제로 보관돼 있는지를 수락 전에 확인합니다.",
    },
  },
  {
    n: "02",
    onchain: "성과 기록",
    brand: {
      title: "초안을 검수하고 승인",
      body: "필수 문구 누락과 금지 표현은 기계가 먼저 걸러냅니다. 직접 승인하신 원고와 다르게 올라가면 대금이 지급되지 않습니다.",
    },
    influencer: {
      title: "게시하고 링크를 제출",
      body: "규칙 위반이 즉시 표시되니, 통과하지 못할 초안에 시간을 쓰지 않습니다.",
    },
  },
  {
    n: "03",
    onchain: "조건부 자동 지급",
    brand: {
      // 지급액은 비율이 아니라 min(확인된 수량, 남은 상한) × 단가다. "비율"로 쓰면 틀린다
      title: "확인된 조건마다 나눠서 정산",
      body: "조건별로 확인된 수량에 단가를 곱해 지급합니다. 달성되지 않은 몫은 캠페인이 끝나면 돌려받으실 수 있습니다.",
    },
    influencer: {
      title: "기다리지 않고 수령",
      body: "광고주의 승인이나 변심을 기다리지 않습니다. 조건이 확인되면 그 자리에서 잔액에 들어옵니다.",
    },
  },
];

/** 한쪽 관점. 레일을 향해 정렬한다 — 광고주는 오른쪽 끝, 크리에이터는 왼쪽 끝 */
function Col({
  label,
  step,
  align,
}: {
  label: string;
  step: Step["brand"];
  align: "left" | "right";
}) {
  return (
    <div className={cx(align === "right" ? "md:text-right" : "md:text-left")}>
      {/* 데스크톱에선 열 헤더가 위에 한 번만 있으므로 여기선 숨긴다 */}
      <div className="mb-2 text-[12px] font-semibold tracking-wide text-dim md:hidden">{label}</div>
      <p className="text-[17px] leading-snug font-bold text-fg">{step.title}</p>
      <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">{step.body}</p>
    </div>
  );
}

/** 가운데 레일 한 칸. 선은 뒤로 깔고 노드와 라벨이 배경색으로 덮는다 */
function RailNode({step, first, last}: {step: Step; first: boolean; last: boolean}) {
  return (
    <div className="relative hidden w-[132px] shrink-0 flex-col items-center md:flex">
      <span
        className={cx(
          "absolute left-1/2 w-px -translate-x-1/2 bg-line",
          first ? "top-1/2" : "top-0",
          last ? "bottom-1/2" : "bottom-0",
        )}
        aria-hidden
      />

      <div className="flex flex-1 flex-col items-center justify-center">
        <div className="relative flex size-11 items-center justify-center rounded-full border border-line bg-surface">
          <span className="font-mono text-[13px] font-bold text-tide">{step.n}</span>
        </div>
        <p className="relative mt-2.5 bg-ink px-2 text-center text-[11px] leading-tight text-dim">
          {step.onchain}
        </p>
      </div>
    </div>
  );
}

export default function HowItWorks() {
  return (
    <div className="mt-14">
      {/* 열 헤더 — 행마다 반복하지 않고 여기서 한 번만. 양쪽 색은 같게 둔다 */}
      <div className="hidden items-center gap-8 pb-6 md:flex">
        <p className="flex-1 text-right text-[12px] font-semibold tracking-wide text-dim">광고주</p>
        <span className="w-[132px] shrink-0" aria-hidden />
        <p className="flex-1 text-[12px] font-semibold tracking-wide text-dim">크리에이터</p>
      </div>

      {STEPS.map((s, i) => (
        <div
          key={s.n}
          className={cx(
            "flex flex-col gap-6 py-8 md:flex-row md:items-stretch md:gap-8 md:py-0",
            // 모바일에는 레일이 없으니 행 구분선으로 끊는다
            i > 0 && "border-t border-line-soft md:border-0",
          )}
        >
          {/* 모바일 전용 단계 머리 — 번호와 온체인 이벤트 */}
          <div className="flex items-baseline gap-3 md:hidden">
            <span className="font-mono text-[22px] leading-none font-bold text-tide">{s.n}</span>
            <span className="text-[12px] text-dim">{s.onchain}</span>
          </div>

          <div className="flex-1 md:self-center md:py-10">
            <Col label="광고주" step={s.brand} align="right" />
          </div>

          <RailNode step={s} first={i === 0} last={i === STEPS.length - 1} />

          <div className="flex-1 md:self-center md:py-10">
            <Col label="크리에이터" step={s.influencer} align="left" />
          </div>
        </div>
      ))}
    </div>
  );
}
