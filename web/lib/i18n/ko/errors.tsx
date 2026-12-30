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
  attestor_disabled: "오라클 설정이 없어서 참여를 체인에 기록하지 못했어요.",
  no_session_address: "대금 받을 주소가 없어요. 지갑을 먼저 연결해 주세요.",
  not_reputation: "이 캠페인은 참여 기록을 체인에 두지 않아요.",
  /*
   * 무엇을 해야 하는지 적는다. "확인할 수 없다"만 쓰면 크리에이터가 할 게 없다.
   *
   * ⚠️ 매체를 X 로 못박지 않는다 — 이 광고가 요구하는 매체는 네이버 블로그일 수도
   * 있고, 그때 X 를 인증하라고 하면 시키는 대로 해도 광고가 계속 잠긴다.
   * 매체가 정해진 광고는 `verify_platform` 이 그 이름을 넣어 말한다.
   */
  unverifiable_platform:
    "내 기록에서 지갑을 연결하고 계정을 인증해 주세요. 인증되면 팔로워도 같이 확인됩니다.",
  verify_platform: (platform: string) =>
    `이 광고는 ${platform} 계정이 필요해요. 내 기록에서 지갑을 연결하고 ${platform} 계정을 인증해 주세요. 인증되면 팔로워도 같이 확인됩니다.`,
  unverifiable_other: (fields: string) => `${fields}는 지금 확인할 방법이 없어서, 이 광고에는 참여를 기록할 수 없습니다.`,
  /*
   * 미인증과 다른 상태다. 값은 읽었는데 매체가 유효숫자로 잘라 줘서 임계값이 그
   * 눈금 안에 든 것이라, 계정을 다시 인증해도 결과가 안 바뀐다 — "인증해 주세요"
   * 로 안내하면 시키는 대로 해도 광고가 계속 잠긴다.
   */
  followers_ambiguous:
    "이 매체가 팔로워 수를 반올림해서 알려 줘서, 이 광고의 기준을 넘었는지 저희가 단정할 수 없어요. 기준이 더 낮은 광고는 그대로 참여됩니다.",

  /* ── 정산 (`/api/payout`) ── */
  unverifiable_payout:
    "이 광고가 조건으로 건 값 중 아직 확인되지 않은 것이 있어 지급을 진행하지 못했어요. 내 기록에서 계정 인증을 확인해 주세요.",
  no_account_link: "이 매체의 계정 인증이 확인되지 않았어요. 내 기록에서 먼저 인증해 주세요.",
  post_deleted: "게시물이 없어요.",
  /* 주소 파싱 — 서버는 문장을 만들지 않는다. 코드로 넘겨서 여기서 옮긴다 */
  unsupported_host: "아직 읽지 못하는 주소예요. X · 텔레그램 · 네이버 블로그 · Farcaster 주소를 넣어주세요.",
  /*
   * 어댑터는 있는데 지금 켜 두지 않은 매체 (`lib/observe/catalog.ts` 의 `enabled`).
   * "읽지 못했어요" 로 말하면 다시 해 보라는 뜻이 되는데, 꺼진 매체는 몇 번을 해도
   * 안 된다. 지금은 안 된다고 분명히 말한다.
   */
  platform_disabled: "이 매체는 아직 연결할 수 없어요. 저희가 확인할 수 없는 상태라 열지 않았어요. X · 텔레그램 · 네이버 블로그 · Farcaster 를 쓸 수 있어요.",
  bad_post_url: "게시물 주소를 알아보지 못했어요. 글 하나의 주소를 그대로 넣어주세요.",
  short_link: "짧은 주소는 읽지 못해요. 그 링크를 열어서 나오는 주소를 넣어주세요.",
  /*
   * 세션은 만료된다. 화면은 로그인한 것처럼 보이는데 쿠키만 없는 상태가 흔하다 —
   * 무엇을 해야 하는지 적지 않으면 크리에이터가 할 수 있는 게 없다.
   */
  sign_in_required: "로그인이 풀렸어요. 지갑으로 다시 로그인한 뒤 같은 주소를 넣어주세요.",
  /* 관측은 우리 서버가 매체를 대신 두드리는 일이라 상한이 있다 (`lib/server/rateLimit.ts`) */
  rate_limited: "확인 요청이 너무 잦아요. 잠시 뒤에 다시 시도해 주세요.",
  platform_mismatch: "이 광고가 요구하는 매체와 인증한 계정의 매체가 달라요.",
  /*
   * 화면은 통과시켰는데 서버 판정에서 떨어졌다. 서버는 자기가 다시 읽은 본문으로
   * 판정하므로, 올린 글이 검수받은 원고와 갈렸을 때 여기로 온다.
   */
  rules_failed: "올라온 글이 요청사항과 달라서 지급하지 못했어요. 게시물을 고친 뒤 같은 주소를 다시 넣어주세요.",
  brief_missing: "이 캠페인의 미션 정보를 아직 읽지 못했어요. 방금 열린 캠페인이면 30초쯤 뒤 다시 해 주세요.",
  no_campaign: "이 캠페인을 아직 찾지 못했어요. 방금 열린 캠페인이면 30초쯤 뒤 다시 해 주세요.",
  no_term: "이 미션을 찾지 못했어요. 새로고침한 뒤 다시 해 주세요.",
  brief_mismatch: "체인에 공개된 요청사항이 예치할 때 고정된 해시와 달라요.",
  wrong_template: "이 미션은 게시물로 청구하는 미션이 아니에요.",
  keep_not_paid: "이 글로 기준 미션을 받은 기록이 없어요. 받은 그 글의 주소를 넣어 주세요.",
  keep_too_early: "아직 유지 기간이 안 지났어요.",
  tg_auth_invalid: "텔레그램 확인 값이 맞지 않아요. 다시 눌러 주세요.",
  tg_auth_expired: "텔레그램 확인이 오래됐어요. 다시 눌러 주세요.",
  tg_taken: "이 텔레그램 계정은 이미 다른 지갑에 연결돼 있어요.",
  tg_not_member: "아직 그룹에서 확인되지 않아요. 그룹에 들어간 뒤 다시 눌러 주세요.",
  project_needs_x: "공식 X 계정을 이 지갑에 먼저 연결해 주세요.",
  project_x_not_yours: "이 X 계정은 지금 이 지갑에 묶여 있지 않아요.",
  project_slug_from_x: "이 X 핸들로는 페이지 주소를 만들 수 없어요.",
  project_slug_taken: "이 주소는 이미 다른 지갑이 쓰고 있어요.",
  project_x_taken: "이 X 계정은 이미 다른 프로젝트에 쓰였어요.",
  project_cooldown: "방금 저장했어요. 1분 뒤 다시 시도해 주세요.",
  project_unreadable: "프로젝트 정보를 지금 읽지 못했어요. 잠시 뒤 다시 시도해 주세요.",
  project_failed: "체인에 기록하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
  project_name: "프로젝트 이름을 확인해 주세요(40자까지).",
  project_about: "소개는 160자까지예요.",
  project_url: "링크는 https 로 시작해야 해요.",
  project_telegram: "텔레그램 링크는 https://t.me/… 모양이어야 해요.",
  unjudged_term: "아직 판정할 수 없는 항목이 들어 있어요. 빼고 예치해 주세요.",
  join_first: "먼저 캠페인에 참여해 주세요.",
  tx_bad_hash: "tx 해시 모양이 아니에요 (0x 로 시작하는 66자).",
  tx_not_found: "그 체인에서 이 tx 를 찾지 못했어요. 방금 보냈다면 잠시 뒤 다시 눌러 주세요.",
  tx_failed: "실패한 tx 예요. 성공한 tx 만 인정돼요.",
  tx_not_sender: "이 tx 는 로그인한 지갑이 보낸 게 아니에요.",
  tx_not_actor: "이 tx 에 적힌 지갑이 로그인한 지갑이 아니에요.",
  tx_self_paid: "직접 건 바운티를 직접 받은 지급은 인정되지 않아요.",
  tx_wrong_target: "이 미션의 컨트랙트를 쓴 tx 가 아니에요.",
  tx_too_early: "미션이 열리기 전에 보낸 tx 예요.",
  tx_too_late: "캠페인 마감 뒤에 보낸 tx 예요.",
  tx_unreadable: "지금 체인을 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  grant_not_owner: "이 캠페인을 예치한 지갑으로 로그인해야 지급할 수 있어요.",
  grant_bad_recipient: "받을 사람을 찾지 못했어요. 지갑 주소나, X 를 연결한 사람의 @핸들을 넣어 주세요.",
  grant_bad_ref: "근거는 200자까지예요.",
  work_used: "이미 적립된 근거예요. 같은 tx · 같은 근거 · 같은 X 계정으로는 한 번만 받아요.",
  work_used_season: "지난 캠페인에서 같은 그룹 · 서버로 이미 받았어요. 한 번 들어간 곳은 다시 받지 않아요.",
  tx_multi_topic: "이 tx 에 여러 기록이 함께 들어 있어요. 기록마다 tx 를 따로 보내야 인정돼요.",
  tx_no_event: "이 tx 에서 미션이 요구하는 이벤트를 찾지 못했어요.",
  tx_too_small: "보낸 양이 미션 기준보다 적어요.",
  hold_too_small: "지금 잔고가 기준보다 적어요.",
  hold_unreadable: "지금 잔고를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  not_delegated: "이 지갑은 미션이 요구하는 스마트 계정으로 바뀌어 있지 않아요.",
  tx_not_delegated: "이 tx 를 남긴 지갑이 미션이 요구하는 스마트 계정이 아니에요.",
  connect_not_found: "아직 연결이 확인되지 않아요. 이 지갑으로 로그인했다면 AI 에서 캐시백베이크를 한 번 써 본 뒤 다시 눌러 주세요.",
  identity_pending: "X 계정 인증을 아직 기록하는 중이에요. 잠시 뒤 다시 해 주세요. 계속 안 되면 내 기록에서 X 계정을 다시 인증해 주세요.",
  identity_outdated: "예전에 인증한 기록이라 X 계정을 다시 인증해야 해요. 내 기록에서 같은 지갑으로 진행해 주세요.",
  connect_unreadable: "지금 연결 기록을 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  account_unreadable: "지금 지갑 정보를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  quiz_wrong: "틀렸어요.",
  quiz_too_many: "시도를 다 썼어요. 한 시간 뒤 다시 할 수 있어요.",
  quiz_unreadable: "지금 시도 횟수를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  daily_done_today: "오늘은 이미 체크인했어요. 한국 시간 0시에 다시 열려요.",
  daily_full: "오늘 자리가 다 찼어요. 한국 시간 0시에 다시 열려요.",
  daily_cap_unreadable: "지금 오늘 자리를 세지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  ip_wallet_limit: "오늘 이 네트워크에서 받을 수 있는 지갑 수를 다 썼어요. 한국 시간 0시에 다시 열려요.",
  ip_wallet_unreadable: "지금 받기 자격을 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  quiz_bad_answers: "답을 모두 채워 주세요.",
  quiz_disabled: "퀴즈 확인이 아직 설정되지 않았어요.",
  submissions_disabled: "제출 받기가 아직 설정되지 않았어요.",
  submissions_unreadable: "지금 제출을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.",
  bad_url: "https 로 시작하는 링크를 넣어 주세요 (300자까지).",
  bad_note: "메모는 500자까지예요.",
  stale: "서명이 오래됐어요. 다시 해 주세요.",
  bad_signature: "서명을 확인하지 못했어요. 다시 해 주세요.",
  too_many: "이 미션에는 10건까지 낼 수 있어요.",
  fc_no_link: "이 지갑에 연결된 Farcaster 계정이 없어요. 먼저 Farcaster 계정을 연결해 주세요.",
  fc_not_done: "아직 Farcaster 에서 확인되지 않아요. 하고 나서 다시 눌러 주세요.",
  fc_unreadable: "지금 Farcaster 를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  fc_target_missing: "그 계정 · 캐스트를 Farcaster 에서 찾지 못했어요.",
  discord_disabled: "디스코드 확인이 아직 설정되지 않았어요.",
  discord_bad_request: "요청이 올바르지 않아요. 다시 해 주세요.",
  discord_expired: "디스코드 확인이 오래됐어요. 다시 해 주세요.",
  discord_wrong_wallet: "확인을 시작한 지갑과 지금 로그인한 지갑이 달라요.",
  discord_cancelled: "디스코드 로그인을 취소했어요.",
  discord_unreadable: "지금 디스코드를 확인하지 못했어요. 잠시 뒤 다시 해 주세요.",
  discord_not_member: "아직 서버에서 확인되지 않아요. 서버에 들어간 뒤 다시 해 주세요.",
  discord_taken: "이 디스코드 계정은 이미 다른 지갑에 연결돼 있어요.",
  discord_guild_missing: "봇이 그 서버에 없어요. 봇을 먼저 넣어 주세요.",
  grant_not_joined: "이 사람은 아직 캠페인에 참여하지 않았어요.",
  membership_unreadable: "참여 기록을 지금 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  cap_unreadable: "받은 건수를 지금 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  unit_cap_reached: "이 미션은 이미 받았어요.",
  campaign_closed: "마감된 캠페인이에요.",
  budget_exhausted: "이 미션의 예산이 다 떨어졌어요. 충전되면 다시 열려요.",
  not_open: "아직 열리지 않은 미션이에요.",
  mission_closed: "이 미션은 기간이 끝났어요.",
  post_before_window: "미션이 열리기 전에 쓴 글이에요. 미션 기간 안에 새로 올려 주세요.",
  post_after_window: "미션 기간이 끝난 뒤에 쓴 글이에요.",
  engage_unverifiable: "인용하거나 답글을 단 원래 글을 지금 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  post_time_unknown: "글을 쓴 시각을 확인하지 못했어요. 기간이 있는 미션은 시각이 확인돼야 받을 수 있어요.",
  tg_unreadable: "지금 텔레그램을 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  telegram_disabled: "텔레그램 확인이 아직 설정되지 않았어요.",
  post_edited: "고치기 전 글 주소예요. X 에서 글을 다시 열어 지금 주소를 넣어 주세요.",
  keep_edited: "고친 글이에요. 고치기 전 판으로는 유지 보너스를 받을 수 없어요.",
  ledger_unreadable: "지급 기록을 지금 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",
  awaiting_approval: "광고주 승인이 아직 체인에 기록되지 않았어요. 승인 후 다시 시도해 주세요.",

  /* ── 사전승인 (`/api/approve`) ── */
  preapproval_disabled: "사전승인 설정이 없습니다.",

  /* ── 계정 인증 (`/api/session/link`) ── */
  need_wallet_first: "대금 받을 지갑을 먼저 연결해 주세요. 그 주소로 계정 인증을 묶습니다.",
  handle_taken: "이 계정은 이미 다른 지갑에 묶여 있어요. 처음 인증할 때 쓴 지갑으로 들어와 주세요.",
  identity_unreadable: "지금은 기존 인증 기록을 읽지 못했어요. 잠시 뒤 다시 해주세요.",
  /* 매체별 소유 증명 가드 */
  not_a_channel:
    "채널이 아니에요. 그룹은 아무나 글을 쓸 수 있어서 본인 확인이 되지 않아요. 공개 채널의 글 주소를 넣어주세요.",
  forwarded_post: "전달된 글이에요. 직접 쓴 글의 주소를 넣어주세요.",
  no_wallet_verification:
    "이 계정에 지금 지갑이 연결돼 있지 않아요. Farcaster 앱에서 이 지갑을 연결한 뒤 다시 해주세요.",

  /* ── 체인이 되돌린 이유 (`lib/server/attestor.ts` REVERT_HELP) ── */
  revert: {
    UnitCapReached: "이미 이 조건으로 지급받았습니다 (1인 상한).",
    AttestationReused: "이미 사용된 어테스테이션입니다.",
    TermBudgetExhausted: "이 항목의 예산이 소진됐습니다.",
    ClaimWindowClosed: "정산 유예기간이 끝났습니다.",
    UntrustedAttester: "이 캠페인이 신뢰하는 오라클이 아닙니다.",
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
