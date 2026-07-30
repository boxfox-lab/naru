/**
 * FAQ — 예상되는 반론을 우리가 먼저 꺼낸다.
 *
 * 유리한 질문만 고르지 않는다. Attestor가 유일한 신뢰 지점이라는 점과
 * 초기에 오프체인 우회를 막을 수단이 없다는 점을 그대로 적는다 (PLANNING §5.5, §9).
 * details/summary를 쓰므로 JS 없이 동작하고 검색엔진에도 본문이 노출된다.
 */

interface Qa {
  q: string;
  a: React.ReactNode;
}

const FAQS: Qa[] = [
  {
    q: "지갑도 없고 코인도 모릅니다. 쓸 수 있나요?",
    a: (
      <>
        인플루언서는 이메일 한 줄로 시작합니다. 트랜잭션을 직접 보내지 않으므로 가스비를 낼 일이 없고,
        수령·제출은 GIWA 월렛 안에서 짧은 탭으로 끝납니다. 광고주는 예치 시 한 번 지갑 서명이 필요합니다.
      </>
    ),
  },
  {
    q: "브랜드가 지급을 거부하면요?",
    a: (
      <>
        거부할 수 없습니다. 캠페인이 열리는 순간 예산이 컨트랙트에 잠기고, 조건이 충족되면 컨트랙트가
        지급합니다. 브랜드가 할 수 있는 일은 <strong className="text-fg">미이행분을 환불받는 것</strong>
        뿐입니다.
      </>
    ),
  },
  {
    q: "성과 판정은 누가 하나요? 그 판정을 믿어야 하나요?",
    a: (
      <>
        조건 충족 여부는 어테스터가 판정하고, 금액은 컨트랙트가 계산합니다. 그리고{" "}
        <strong className="text-fg">어테스터가 현재 유일한 신뢰 지점인 것은 사실입니다.</strong> 그래서
        &ldquo;트러스트리스&rdquo;라고 하지 않고 <strong className="text-fg">검증 가능한 신뢰</strong>라고
        씁니다. 판정 근거의 원본 해시를 온체인에 남기고, 이의제기를 받고, 다음 단계에서 다중 서명으로
        분산합니다. 지금의 대안이 &ldquo;계약서 + 이메일 + 국경 넘어 소송 불가&rdquo;라는 점도 함께 보셔야
        합니다.
      </>
    ),
  },
  {
    q: "설치할 SDK나 연동 작업이 있나요?",
    a: (
      <>
        없습니다. 인플루언서별 고유 할인코드와 트래킹 링크로 시작합니다. Shopify를 쓰는 브랜드는 주문
        데이터를 연결하면 구매 전환까지 지급 조건으로 걸 수 있습니다.
      </>
    ),
  },
  {
    q: "브랜드가 한 번 쓰고 다음부터 직접 송금하면요?",
    a: (
      <>
        막을 수단이 지금은 없습니다. 정직하게 말하면 초기에는 증빙 자동화와 다건 일괄 정산 같은{" "}
        <strong className="text-fg">편의성으로 버티는 구간</strong>입니다. 중장기 방어는 공급 측에서
        나옵니다. 평판 이력이 Naru를 경유해야만 쌓이므로, 인플루언서가 &ldquo;Naru로 해주세요&rdquo;라고
        요구하게 됩니다.
      </>
    ),
  },
  {
    q: "세금계산서·증빙은 어떻게 되나요?",
    a: (
      <>
        해외 인플루언서는 국내 부가세 과세 대상이 아니라 세금계산서가 애초에 필요하지 않습니다. 대신 거래
        내역·성과 근거·지급 기록을 일괄 출력해 드립니다.{" "}
        <strong className="text-fg">세무 서류를 우리가 발행하지는 않습니다</strong>. 발행 주체는 거래
        당사자입니다.
      </>
    ),
  },
];

export default function Faq() {
  return (
    <div className="mt-14 max-w-3xl">
      {FAQS.map((f, i) => (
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
