import {cx} from "@/components/ui";

/**
 * 수수료 — 숨기지 않고 먼저 밝힌다 (PLANNING §5).
 *
 * 비교표의 프레임은 "왜 우리가 비싸지 않은가"가 아니라 "지금 쓰는 방법과 어떻게 다른가"다.
 * 광고주는 Stripe 요율을 궁금해하지 않는다 — 그 반론은 심사·투자 검토에서 나오므로
 * 덱이 맡는다. 랜딩에서 먼저 꺼내면 없던 의심을 만든다.
 */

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
      <div>
        {/* 열이 4개라 좁은 화면에서는 표가 깨진다. 스크롤은 표에만 준다 */}
        <div className="-mx-6 overflow-x-auto px-6">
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
          지급 보증 칸을 눈여겨보세요. 대금이 이미 보관돼 있는 걸 직접 확인할 수 있어야 크리에이터가 성과형
          조건을 받아들입니다. 위 세 가지는 그 칸이 비어 있어서, 결국 팔로워 수로 계약하게 됩니다.
        </p>
      </div>
    </div>
  );
}
