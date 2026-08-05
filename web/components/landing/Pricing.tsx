import {cx} from "@/components/ui";
import {useT} from "@/lib/i18n";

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
 *
 * 표의 값은 사전에 있다. 여기 남은 건 **순서와 어느 줄이 우리인가**뿐이다.
 */
const ROWS = ["affiliate", "agency", "paypal", "naru"] as const;
const GUARANTEE: Record<(typeof ROWS)[number], boolean> = {
  affiliate: false,
  agency: false,
  paypal: false,
  naru: true,
};

export default function Pricing() {
  const t = useT();
  const pr = t.landing.parts.pricing;

  return (
    <div className="mt-14">
      <div>
        {/* 열이 4개라 좁은 화면에서는 표가 깨진다. 스크롤은 표에만 준다 */}
        <div className="-mx-6 overflow-x-auto px-6">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line">
                {pr.head.map((h) => (
                  <th key={h} className="pb-3 text-[12px] font-semibold tracking-wide text-dim">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((key) => {
                const c = pr.rows[key];
                const us = key === "naru";
                const guarantee = GUARANTEE[key];
                return (
                  <tr
                    key={key}
                    className={cx("border-b border-line-soft last:border-0", us && "bg-lime/45")}
                  >
                    <td className={cx("py-4 pr-4 text-[14px]", us ? "font-bold text-fg" : "text-muted")}>
                      {c.label}
                    </td>
                    <td
                      className={cx(
                        "tnum py-4 pr-4 text-[14px]",
                        us ? "font-semibold text-fg" : "text-muted",
                      )}
                    >
                      {c.rate}
                    </td>
                    <td className={cx("py-4 pr-4 text-[14px]", us ? "text-fg" : "text-muted")}>
                      {c.when}
                    </td>
                    <td
                      className={cx(
                        "py-4 pr-4 text-[14px] font-semibold",
                        guarantee ? "text-tide" : "text-dim",
                      )}
                    >
                      {guarantee ? pr.yes : pr.no}
                    </td>
                    <td className={cx("py-4 text-[14px]", us ? "text-fg" : "text-muted")}>{c.start}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="mt-6 max-w-2xl text-[14px] leading-[1.8] text-dim">
          {pr.note}
        </p>
      </div>
    </div>
  );
}
