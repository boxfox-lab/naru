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
    body: "먼저 써 보시는 분들께는 받지 않습니다. 지금은 실제 캠페인 기록이 저희에게 더 필요합니다.",
  },
  {
    who: "광고주 (상용)",
    price: "1.5~2.5%",
    sub: "실제 지급액 기준",
    body: "환불된 금액에는 0원입니다. 성사되지 않으면 저희도 받지 않습니다.",
  },
];

/**
 * 비교는 요율만으로 하지 않는다. 요율만 적으면 "Stripe는 0.5%인데?"가 즉시 나온다.
 * 받기까지 걸리는 시간과 시작 절차, 그리고 지급을 보증하는지까지 같이 놓아야
 * 우리가 결제가 아니라 다른 칸에 있다는 게 보인다 (덱 `11 — 수익 모델` 장과 같은 표).
 */
const COMPARE = [
  {
    label: "어필리에이트 네트워크",
    rate: "커미션의 20~30%",
    when: "월말 정산 후 익월 지급",
    guarantee: false,
    start: "네트워크 가입 · 심사",
  },
  {
    label: "마케팅 에이전시 대행",
    rate: "15~20%",
    when: "계약 조건마다 다름",
    guarantee: false,
    start: "계약서 작성 및 서류 제출",
  },
  {
    label: "해외 송금 (PayPal)",
    rate: "7~8%",
    when: "수 영업일",
    guarantee: false,
    start: "계정 개설 및 본인 확인",
  },
  {
    label: "NARU",
    rate: "1.5~2.5%",
    when: "조건 달성 즉시",
    guarantee: true,
    start: "지갑 주소 연결",
    us: true,
  },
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

      <div className="mt-20 border-t border-line-soft pt-10">
        <p className="text-[17px] leading-snug font-bold text-fg">
          &ldquo;Stripe가 0.5%인데 왜 2%인가&rdquo;
        </p>
        <p className="mt-3 max-w-2xl text-[15px] leading-[1.75] text-muted">
          비교군이 다릅니다. 결제 서비스는 보내라고 하면 보내 줍니다. 보내야 하는지는 판단해 주지 않습니다.
          그래서 요율만 놓지 않고 받기까지 걸리는 시간과 시작 절차를 같이 놓았습니다.
        </p>

        {/* 열이 4개라 좁은 화면에서는 표가 깨진다. 스크롤은 표에만 준다 */}
        <div className="mt-8 -mx-6 overflow-x-auto px-6">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line">
                {["방법", "수수료", "정산까지", "지급 보증", "시작 절차"].map((h) => (
                  <th key={h} className="pb-3 text-[12px] font-semibold tracking-wide text-dim">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((c) => (
                <tr
                  key={c.label}
                  className={cx("border-b border-line-soft last:border-0", c.us && "bg-lime/45")}
                >
                  <td className={cx("py-4 pr-4 text-[14px]", c.us ? "font-bold text-fg" : "text-muted")}>
                    {c.label}
                  </td>
                  <td
                    className={cx(
                      "tnum py-4 pr-4 text-[14px]",
                      c.us ? "font-semibold text-fg" : "text-muted",
                    )}
                  >
                    {c.rate}
                  </td>
                  <td className={cx("py-4 pr-4 text-[14px]", c.us ? "text-fg" : "text-muted")}>
                    {c.when}
                  </td>
                  <td
                    className={cx(
                      "py-4 pr-4 text-[14px] font-semibold",
                      c.guarantee ? "text-tide" : "text-dim",
                    )}
                  >
                    {c.guarantee ? "있음" : "없음"}
                  </td>
                  <td className={cx("py-4 text-[14px]", c.us ? "text-fg" : "text-muted")}>{c.start}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-6 max-w-2xl text-[14px] leading-[1.8] text-dim">
          위 세 가지는 중개를 해 줄 뿐 지급을 보증하지 않습니다. 대금을 못 받으면 결국 광고주에게 직접
          연락해야 합니다.
        </p>
      </div>
    </div>
  );
}
