/** 정산·증빙 (`/app/billing`) */
export const billing = {
  title: "정산·증빙",
  stats: {
    total: "총 지급액",
    totalHint: "원화 환산",
    count: "지급 건수",
    countValue: (n: number) => `${n}건`,
    withholding: "원천징수",
    withholdingValue: "해당 없음",
  },
  noticeStrong: "해외 거주 크리에이터에게 지급한 국외 용역 대가",
  noticeRest:
    "는 국내 원천징수와 세금계산서 발행 대상이 아닙니다. 회계 처리에 필요한 거래자료만 정리해 드립니다.",
  noticeSub: "세무 판단은 담당 세무사와 확인하세요. NARU는 자료를 정리할 뿐 세무 자문은 하지 않습니다.",
  /** 해외 크리에이터는 세금계산서가 불필요하므로 거래자료만 정리해 준다 */
  exports: {
    payouts: {label: "지급 내역", desc: "크리에이터별 지급일·금액·성과 근거"},
    campaigns: {label: "캠페인별 집행", desc: "예치·집행·반환 요약"},
    proof: {label: "성과 증빙", desc: "게시물 URL·주문 건수·확인 시점"},
    ledger: {label: "거래 원장", desc: "회계 입력용 CSV"},
  },
  empty: "지급이 발생하면 여기에 자료가 쌓입니다",
  table: ["지급일", "크리에이터", "항목", "수량", "금액"],
  csvHeader: "지급일,크리에이터,캠페인,지급 항목,수량,금액(KRW)",
};
