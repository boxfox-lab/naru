/**
 * FAQ — 예상되는 반론을 우리가 먼저 꺼낸다.
 *
 * 유리한 질문만 고르지 않는다. Attestor가 유일한 신뢰 지점이라는 점과
 * 초기에 오프체인 우회를 막을 수단이 없다는 점을 그대로 적는다 (PLANNING §5.5, §9).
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
        인플루언서는 이메일 한 줄로 시작합니다. 코인을 직접 만질 일이 없어서 수수료를 낼 일도 없고,
        받는 것도 올리는 것도 GIWA 월렛 안에서 몇 번 누르면 끝납니다. 광고주는 돈을 넣을 때 지갑 서명을 한 번 합니다.
      </>
    ),
  },
  {
    q: "광고주가 지급을 거부하면요?",
    a: (
      <>
        거부할 수 없습니다. 캠페인이 열리는 순간 예산이 컨트랙트에 묶이고, 조건이 충족되면 컨트랙트가
        지급합니다. 광고주가 할 수 있는 일은{" "}
        <strong className="text-fg">달성하지 못한 몫을 돌려받는 것</strong>입니다. 광고주가 직접 판단하는
        자리는 게시 전 승인 한 번입니다.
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
        지금 쓸 수 있는 다른 방법은 계약서와 이메일, 그리고 국경을 넘으면 사실상 하지 못하는 소송입니다.
        이 점도 같이 보셔야 합니다.
      </>
    ),
  },
  {
    q: "설치할 SDK나 연동 작업이 있나요?",
    a: (
      <>
        없습니다. 인플루언서별 고유 할인코드와 트래킹 링크로 시작합니다. Shopify를 쓰신다면 주문 데이터를
        연결해 구매 전환까지 지급 조건으로 거실 수 있습니다.
      </>
    ),
  },
  {
    q: "광고주가 한 번 쓰고 다음부터 직접 송금하면요?",
    a: (
      <>
        지금은 막을 방법이 없습니다. 솔직히 말하면 초반에는 증빙을 자동으로 만들어 주고 여러 건을 한
        번에 정산해 주는{" "}
        <strong className="text-fg">편한 맛으로 버티는 구간</strong>입니다. 오래 버티는 힘은 인플루언서
        쪽에서 나옵니다. 실적이 NARU를 거쳐야만 쌓이니까, 인플루언서가 먼저
        &ldquo;NARU로 해주세요&rdquo;라고 말하게 됩니다.
      </>
    ),
  },
  {
    q: "세금계산서·증빙은 어떻게 되나요?",
    a: (
      <>
        국내 인플루언서는 사업자 확인을 통과한 사람만 캠페인에 참여합니다. 세금계산서를 발행하면 홈택스
        매입 내역에서 자동으로 확인하고, 확인되면 컨트랙트가 지급합니다. 해외 인플루언서는 국내 부가세
        대상이 아니라 세금계산서가 애초에 필요 없습니다. 대신 거래 내역과 성과 근거, 지급 기록을 파일
        하나로 뽑아 드립니다.{" "}
        <strong className="text-fg">세무 서류를 저희가 발행하지는 않습니다</strong>. 발행은 거래 당사자가
        하고, 세법상 무엇에 해당하는지는 광고주와 세무 대리인이 판단합니다.
      </>
    ),
  },
];

/** 역할별 랜딩은 각자의 질문을 넘긴다. 넘기지 않으면 공통 질문을 쓴다 */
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
