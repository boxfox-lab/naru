/**
 * FAQ — 예상되는 반론을 우리가 먼저 꺼낸다.
 *
 * 기본 목록은 `/brand`가 쓴다. 그래서 광고주가 실제로 묻는 것만 담는다 —
 * 사업 모델이나 경쟁 이야기(왜 우회를 못 막나 같은)는 피치덱이 맡는다.
 *
 * 유리한 질문만 고르지 않는다. Attestor가 유일한 신뢰 지점이라는 점은
 * 그대로 적는다 (PLANNING §5.5).
 * details/summary를 쓰므로 JS 없이 동작하고 검색엔진에도 본문이 노출된다.
 */

export interface Qa {
  q: string;
  a: React.ReactNode;
}

const FAQS: Qa[] = [
  {
    q: "지갑도 없고 코인도 모릅니다. 쓸 수 있나요?",
    a: (
      <>
        광고주가 하실 일은 예산을 넣을 때 지갑 서명 한 번입니다. 그 뒤로는 웹 대시보드에서 캠페인을 만들고
        원고를 보고 승인하시면 됩니다. 크리에이터는 이메일 한 줄로 시작하고 코인을 직접 만질 일이 없습니다.
      </>
    ),
  },
  {
    q: "결과가 마음에 안 들면 지급을 막을 수 있나요?",
    a: (
      <>
        막으실 수 있는 자리는 <strong className="text-fg">게시 전 승인 한 번</strong>입니다. 원고가 조건에
        맞지 않으면 그때 거부하시면 됩니다. 승인하신 뒤에는 조건이 확인되는 순간 컨트랙트가 지급하고, 저희도
        광고주도 그 지급을 막을 수 없습니다. 대신 승인본과 다르게 올라가거나 약속한 기간 전에 지워지면
        대금이 지급되지 않습니다. 이 비대칭이 크리에이터가 성과형 조건을 받아들이는 이유입니다.
      </>
    ),
  },
  {
    q: "성과 판정은 누가 하나요? 그 판정을 믿어야 하나요?",
    a: (
      <>
        조건을 채웠는지는 어테스터가 판정하고, 금액은 컨트랙트가 계산합니다. 그리고{" "}
        <strong className="text-fg">지금은 어테스터 한 곳만 믿어야 하는 게 맞습니다.</strong> 그래서
        &ldquo;아무도 안 믿어도 된다&rdquo;고 하지 않고{" "}
        <strong className="text-fg">확인할 수 있는 신뢰</strong>라고 씁니다. 무엇을 보고 그렇게
        판단했는지를 온체인에 남기고, 이의를 받고, 다음 단계에서는 여러 곳이 나눠서 판정하게 만듭니다.
      </>
    ),
  },
  {
    q: "예치한 돈은 어디에 있나요? NARU가 없어지면요?",
    a: (
      <>
        저희 계좌를 거치지 않습니다. 예산은 캠페인 컨트랙트에 바로 들어가고, 잔액과 지급 기록은 누구나
        직접 확인할 수 있습니다. 캠페인이 끝나고 유예기간이 지나면{" "}
        <strong className="text-fg">광고주가 직접 남은 대금을 회수합니다</strong> — 저희 승인이 필요 없고,
        저희가 대신 꺼낼 수도 없습니다. 유예기간을 두는 건 구매 전환처럼 성과가 늦게 확인되는 경우가 있기
        때문입니다.
      </>
    ),
  },
  {
    q: "설치할 SDK나 연동 작업이 있나요?",
    a: (
      <>
        없습니다. 크리에이터별 고유 할인코드와 트래킹 링크로 시작합니다. Shopify를 쓰신다면 주문 데이터를
        연결해 구매 전환까지 지급 조건으로 거실 수 있습니다.
      </>
    ),
  },
  {
    q: "세금계산서·증빙은 어떻게 되나요?",
    a: (
      <>
        국내 크리에이터는 사업자 확인을 통과한 사람만 캠페인에 참여합니다. 세금계산서를 발행하면 홈택스
        매입 내역에서 자동으로 확인하고, 확인되면 컨트랙트가 지급합니다. 해외 크리에이터는 국내 부가세
        대상이 아니라 세금계산서가 애초에 필요 없습니다. 대신 거래 내역과 성과 근거, 지급 기록을 파일
        하나로 뽑아 드립니다.{" "}
        <strong className="text-fg">세무 서류를 저희가 발행하지는 않습니다</strong>. 발행은 거래 당사자가
        하고, 세법상 무엇에 해당하는지는 광고주와 세무 대리인이 판단합니다.
      </>
    ),
  },
];

/** 역할별 랜딩은 각자의 질문을 넘긴다. 넘기지 않으면 광고주 질문을 쓴다 */
export default function Faq({items = FAQS}: {items?: Qa[]}) {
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
