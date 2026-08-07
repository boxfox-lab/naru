/** 크리에이터 앱 공용 — 셸·단계 막대·내 광고의 단계 */
export const shared = {
  tabs: {
    home: "내 광고",
    find: "광고 찾기",
    earnings: "대금",
    profile: "내 기록",
  },
  balanceLabel: "내 대금",

  /* ── 내 광고의 단계 (lib/core/selectors.ts) ── */
  stage: {
    open: {label: "참여 전", todo: "참여하기"},
    joined: {label: "참여함", todo: "초안 검수받기"},
    review: {label: "검수 중", todo: ""},
    /* `고쳐야 함`은 무엇을 고치라는 건지가 없다. 되돌아온 건 원고다 */
    rejected: {label: "원고 수정 필요", todo: "고쳐서 다시 보내기"},
    approved: {label: "검수 통과", todo: "게시하고 주소 넣기"},
    ready: {label: "올릴 차례", todo: "게시하고 주소 넣기"},
    posted: {label: "확인 중", todo: ""},
    earning: {label: "정산 중", todo: ""},
    done: {label: "끝남", todo: ""},
  },

  /* ── 단계 막대 (components/me/StageSteps.tsx) ── */
  steps: {
    join: "참여",
    review: "검수",
    post: "게시",
    settle: "정산",
  },
};
