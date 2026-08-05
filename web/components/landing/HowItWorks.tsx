import {cx} from "@/components/ui";
import {type Dict, useT} from "@/lib/i18n";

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

/**
 * 번호만 여기 남는다. 문구는 사전에 있다 (`t.landing.parts.how.steps`) —
 * 순서가 곧 의미라, 두 언어의 배열 길이와 차례가 같아야 한다.
 */
const STEP_NUMBERS = ["01", "02", "03"];

type StepCopy = Dict["landing"]["parts"]["how"]["steps"][number];

/** 한쪽 관점. 레일을 향해 정렬한다 — 광고주는 오른쪽 끝, 크리에이터는 왼쪽 끝 */
function Col({
  label,
  step,
  align,
}: {
  label: string;
  step: StepCopy["brand"];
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
function RailNode({
  n,
  onchain,
  first,
  last,
}: {
  n: string;
  onchain: string;
  first: boolean;
  last: boolean;
}) {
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
          <span className="font-mono text-[13px] font-bold text-tide">{n}</span>
        </div>
        <p className="relative mt-2.5 bg-ink px-2 text-center text-[11px] leading-tight text-dim">
          {onchain}
        </p>
      </div>
    </div>
  );
}

export default function HowItWorks() {
  const t = useT();
  const {colBrand, colCreator, steps} = t.landing.parts.how;

  return (
    <div className="mt-14">
      {/* 열 헤더 — 행마다 반복하지 않고 여기서 한 번만. 양쪽 색은 같게 둔다 */}
      <div className="hidden items-center gap-8 pb-6 md:flex">
        <p className="flex-1 text-right text-[12px] font-semibold tracking-wide text-dim">{colBrand}</p>
        <span className="w-[132px] shrink-0" aria-hidden />
        <p className="flex-1 text-[12px] font-semibold tracking-wide text-dim">{colCreator}</p>
      </div>

      {steps.map((s, i) => (
        <div
          key={STEP_NUMBERS[i]}
          className={cx(
            "flex flex-col gap-6 py-8 md:flex-row md:items-stretch md:gap-8 md:py-0",
            // 모바일에는 레일이 없으니 행 구분선으로 끊는다
            i > 0 && "border-t border-line-soft md:border-0",
          )}
        >
          {/* 모바일 전용 단계 머리 — 번호와 온체인 이벤트 */}
          <div className="flex items-baseline gap-3 md:hidden">
            <span className="font-mono text-[22px] leading-none font-bold text-tide">
              {STEP_NUMBERS[i]}
            </span>
            <span className="text-[12px] text-dim">{s.onchain}</span>
          </div>

          <div className="flex-1 md:self-center md:py-10">
            <Col label={colBrand} step={s.brand} align="right" />
          </div>

          <RailNode
            n={STEP_NUMBERS[i]}
            onchain={s.onchain}
            first={i === 0}
            last={i === steps.length - 1}
          />

          <div className="flex-1 md:self-center md:py-10">
            <Col label={colCreator} step={s.creator} align="left" />
          </div>
        </div>
      ))}
    </div>
  );
}
