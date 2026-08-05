/**
 * FAQ — 예상되는 반론을 우리가 먼저 꺼낸다.
 *
 * 질문 목록은 여기 두지 않는다. 페이지마다 묻는 게 다르고(광고주는 정산·증빙,
 * 크리에이터는 참여 조건), 문구는 사전에 있다 — `t.landing.brandPage.faq` ·
 * `t.landing.creatorPage.faq`.
 *
 * details/summary를 쓰므로 JS 없이 동작하고 검색엔진에도 본문이 노출된다.
 */

export interface Qa {
  q: string;
  a: React.ReactNode;
}

/** 목록은 페이지가 넘긴다. 기본값을 두면 어느 페이지 질문인지 알 수 없게 된다 */
export default function Faq({items}: {items: readonly Qa[]}) {
  return (
    <div className="mt-14 max-w-3xl">
      {items.map((f, i) => (
        <details key={f.q} className={i > 0 ? "group border-t border-line-soft" : "group"}>
          <summary className="flex cursor-pointer list-none items-start gap-5 py-6 text-[17px] font-semibold text-fg transition-colors hover:text-tide">
            <span className="flex-1 leading-snug">{f.q}</span>
            <span className="mt-1 shrink-0 text-[15px] text-dim transition-transform group-open:rotate-45">
              ＋
            </span>
          </summary>
          <div className="max-w-2xl pb-8 text-[15px] leading-[1.8] text-muted">{f.a}</div>
        </details>
      ))}
    </div>
  );
}
