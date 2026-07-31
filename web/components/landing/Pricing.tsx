import {cx} from "@/components/ui";

/**
 * 수수료 — 숨기지 않고 먼저 밝힌다 (PLANNING §5).
 *
 * 요율만 적으면 "Stripe는 0.5%인데?"가 즉시 나온다. 그래서 비교군을 함께 둔다.
 * 우리는 결제 수수료가 아니라 에스크로·대행 카테고리에 있다 (§5.3).
 */

const PLANS = [
  {
    who: "인플루언서 · KOL",
    price: "0원",
    sub: "언제나 무료",
    body: "받는 사람한테 떼면 앞뒤가 안 맞습니다. 그리고 부담이 없어야 사람이 모입니다.",
    highlight: true,
  },
  {
    who: "광고주 (파일럿)",
    price: "무료",
    sub: "현재 단계",
    body: "지금은 데이터와 평판을 쌓는 구간입니다. 그랜트로 버팁니다.",
  },
  {
    who: "광고주 (상용)",
    price: "1.5~2.5%",
    sub: "실제 지급액 기준",
    body: "환불된 금액에는 0원입니다. 성사되지 않으면 우리도 받지 않습니다.",
  },
];

const COMPARE = [
  {label: "결제 (Stripe · PayPal USDC)", rate: "0.5~1%", note: "다른 상품", us: false},
  {label: "에스크로 서비스", rate: "2~5%", note: "우리가 있는 곳", us: true},
  {label: "어필리에이트 네트워크", rate: "커미션의 20~30%", note: "우리가 있는 곳", us: true},
  {label: "마케팅 에이전시 대행", rate: "15~20%", note: "우리가 대체하는 것", us: false},
];

export default function Pricing() {
  return (
    <div className="mt-14">
      <div className="grid gap-12 sm:grid-cols-3 lg:gap-16">
        {PLANS.map((p) => (
          <div key={p.who}>
            <div className="text-[13px] font-semibold text-dim">{p.who}</div>
            <div
              className={cx(
                "tnum display mt-4 text-[34px] md:text-[40px]",
                p.highlight ? "text-tide" : "text-fg",
              )}
            >
              {p.price}
            </div>
            <div className="mt-2 text-[13px] text-dim">{p.sub}</div>
            <p className="mt-4 text-[14px] leading-[1.75] text-muted">{p.body}</p>
          </div>
        ))}
      </div>

      <div className="mt-20 max-w-2xl border-t border-line-soft pt-10">
        <p className="text-[17px] leading-snug font-bold text-fg">
          &ldquo;Stripe가 0.5%인데 왜 2%인가&rdquo;
        </p>
        <p className="mt-3 text-[15px] leading-[1.75] text-muted">
          비교군이 다릅니다. 우리가 파는 건 결제가 아니라 이행 보증입니다.
        </p>

        <dl className="mt-8 space-y-2.5">
          {COMPARE.map((c) => (
            <div
              key={c.label}
              className={cx(
                "flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-[14px] px-5 py-4",
                c.us ? "bg-lime/45" : "bg-surface-2",
              )}
            >
              <dt className={cx("text-[14px]", c.us ? "font-semibold text-fg" : "text-muted")}>
                {c.label}
              </dt>
              <dd className={cx("tnum ml-auto text-[14px] font-semibold", c.us ? "text-fg" : "text-muted")}>
                {c.rate}
              </dd>
              <dd className="w-full text-[12px] text-dim">{c.note}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
