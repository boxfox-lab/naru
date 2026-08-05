/**
 * 서버가 돌려준 코드를 문장으로.
 *
 * API 는 문장을 만들지 않는다 — 서버는 보는 사람이 어느 언어로 읽는지 모른다.
 * 대신 `code` 를 돌려주고, 화면이 여기서 옮긴다 (`apiErrorText`).
 * `error` 필드에는 영어 한 줄이 같이 온다. 그건 curl 로 두드리는 사람 몫이고
 * 화면에는 코드가 없을 때의 최후 수단으로만 쓰인다.
 */
export const errors = {
  /* ── 참여 (`/api/join`) ── */
  attestor_disabled: "어테스터 설정이 없어서 참여를 체인에 기록하지 못했어요.",
  no_session_address: "대금 받을 주소가 없어요. 지갑을 먼저 연결해 주세요.",
  not_reputation: "이 캠페인은 참여 기록을 체인에 두지 않아요.",
  /* 무엇을 해야 하는지 적는다. "확인할 수 없다"만 쓰면 크리에이터가 할 게 없다 */
  unverifiable_platform:
    "내 기록에서 지갑을 연결하고 X 계정을 인증해 주세요. 인증되면 팔로워도 같이 확인됩니다.",
  unverifiable_other: (fields: string) => `${fields}는 지금 확인할 방법이 없어서, 이 광고에는 참여를 기록할 수 없습니다.`,

  /* ── 정산 (`/api/payout`) ── */
  no_x_link: "X 계정 연결이 확인되지 않았어요.",
  post_deleted: "게시물이 없어요.",
  brief_missing: "이 캠페인의 요청사항이 체인에 없어 규칙을 확인할 수 없어요.",
  brief_mismatch: "체인에 공개된 요청사항이 예치할 때 고정된 해시와 달라요.",
  awaiting_approval: "광고주 승인이 아직 체인에 기록되지 않았어요. 승인 후 다시 시도해 주세요.",

  /* ── 사전승인 (`/api/approve`) ── */
  preapproval_disabled: "사전승인 설정이 없습니다.",

  /* ── X 인증 (`/api/session/x`) ── */
  need_wallet_first: "대금 받을 지갑을 먼저 연결해 주세요. 그 주소로 계정 인증을 묶습니다.",

  /* ── 체인이 되돌린 이유 (`lib/server/attestor.ts` REVERT_HELP) ── */
  revert: {
    UnitCapReached: "이미 이 조건으로 지급받았습니다 (1인 상한).",
    AttestationReused: "이미 사용된 어테스테이션입니다.",
    TermBudgetExhausted: "이 항목의 예산이 소진됐습니다.",
    ClaimWindowClosed: "정산 유예기간이 끝났습니다.",
    UntrustedAttester: "이 캠페인이 신뢰하는 어테스터가 아닙니다.",
    WrongSchema: "어테스테이션 스키마가 항목의 스키마와 다릅니다.",
    NotEligible: "참여 자격이 없습니다 (joinCampaign 필요).",
    ScoreTooLow: "평판 온도가 캠페인 기준에 못 미칩니다.",
    FollowersTooLow: "팔로워 수가 캠페인 기준에 못 미칩니다.",
    CategoryMismatch: "분야가 캠페인 조건과 다릅니다.",
    PlatformMismatch: "플랫폼이 캠페인 조건과 다릅니다.",
    PreApprovalRequired: "이 항목은 광고주 승인이 먼저 필요합니다.",
    PreApprovalMissing: "광고주 승인이 아직 체인에 기록되지 않았습니다.",
    BriefMismatch: "승인받은 요청사항과 이 항목의 요청사항이 다릅니다.",
  } as Record<string, string>,
};
