/** 콘솔 전체가 나눠 쓰는 것 — 내비·계정 메뉴·캠페인 상태 */
export const shared = {
  nav: {
    campaigns: "캠페인",
    billing: "정산·증빙",
    settings: "설정",
  },
  /** 반복 시연용. 시드 캠페인을 들고 있는 계정에만 보인다 */
  resetSample: "둘러보기 데이터 초기화",

  /* ── 캠페인 상태 ── */
  status: {
    draft: "작성 중",
    funding: "예치 대기",
    active: "진행 중",
    closed: "종료",
  },

  /* ── 참여자 한 명의 진행 상태 (lib/core/store.tsx) ── */
  participantStage: {
    joined: "참여함",
    ready: "게시 대기",
    review: "검토 요청함",
    rejected: "수정 요청함",
    approved: "승인함 · 게시 대기",
    posted: "게시함",
    paid: "지급 완료",
  },

  untitled: "제목 없는 캠페인",
};
