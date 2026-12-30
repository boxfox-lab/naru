/** 데이터 모델 — CampaignEscrow.sol의 구조를 그대로 따른다 */

/** 데이터 소스 신뢰도 (PLANNING.md §3.2) — 낮은 소스에 돈을 적게 건다 */
export type Trust = "top" | "high" | "low";

export type TermKind =
  | "post"
  | "install"
  | "conversion"
  | "retention"
  | "visitors"
  | "referral"
  | "tvl"
  | "volume"
  | "engagement"
  | "follower";

export interface TermPreset {
  kind: TermKind;
  label: string;
  desc: string;
  /** EAS 스키마 이름 — 컨트랙트 재배포 없이 이것만 등록하면 유형이 늘어난다 */
  schema: string;
  unitLabel: string;
  source: string;
  /**
   * 어테스터가 지금 실제로 판정할 수 있는가.
   *
   * MVP 관측 대상은 X 게시 여부 하나다 (attestor/src/observe/x).
   * false인 항목에 예산을 걸면 그 돈은 나가지 못하고 마감 후 반환된다.
   * 광고주가 그걸 모르고 잠그지 않게 화면에서 밝힌다.
   */
  live: boolean;
  trust: Trust;
  unitPrice: number;
  maxUnits: number;
  requirePreApproval: boolean;
  retentionDays: number;
}

export interface Term extends Omit<TermPreset, "desc"> {
  id: string;
  budget: number;
  spent: number;
  /**
   * 1인당 상한 건수.
   *
   * `maxUnits`는 캠페인 전체 상한(예산 ÷ 단가)이라 크리에이터 화면에 쓸 수 없다.
   * 게시·유지처럼 1인 1건인 항목은 여기가 1이고, 그 금액은 조건만 채우면 내 몫이다.
   * 구매·설치처럼 여럿이 나눠 갖는 항목은 상한이 커서 사실상 예산이 먼저 마른다.
   */
  perPerson: number;
  /** 미션 항목이면 템플릿·입력값·규칙. 없으면 옛 방식(캠페인 규칙)으로 판정한다 */
  mission?: Mission;
}

/** 캠페인 목표 — 생성 첫 화면. 고르면 Term·예산·브리프가 채워진다 */
/** 목표가 속한 시장. 초기 고객이 Web3라 두 갈래를 나눠 보여준다 */
export type GoalSegment = "web3" | "commerce";

/**
 * 캠페인 목표.
 *
 * 이름·설명은 여기 없다 — 화면 문구라 사전에 있다 (`t.app.newCampaign.goal`).
 * `id`가 사전의 키다.
 */
export interface Goal {
  id: string;
  segment: GoalSegment;
  /** 이 목표를 고르면 참여 조건의 기본 분야가 된다 */
  category: string;
  /** 가장 많이 고르는 목표. 처음 오는 사람이 헤매지 않게 표시한다 */
  popular?: boolean;
  termKinds: TermKind[];
}

/**
 * 누구를 부를지 정하는 방식.
 * - open: 아무나. 조건 없이 선착순
 * - reputation: 조건에 맞는 사람이면 누구나 (기본)
 * - allowlist: 지명한 사람만
 */
export type Access = "open" | "allowlist" | "reputation";

export interface Eligibility {
  minTemp: number;
  minFollowers: number;
  category: string;
  platform: string;
}

/**
 * 규칙을 기계가 어떻게 판정하는가.
 *
 * `id`로 분기하면 안 된다. 캠페인 종류마다 `r1`의 뜻이 다른데(뷰티는 "비건 표기",
 * Web3는 "레퍼럴 링크") 검사기는 id만 보고 있었다 — Web3 게시물이 "비건"이 없다는
 * 이유로 미달로 떨어졌다. 판정 기준을 규칙 자체에 적는다.
 *
 * `canonicalBrief`는 `kind`와 `text`만 쓰므로 이 필드를 붙여도 briefHash는 그대로다.
 */
export type RuleCheckKind =
  | "vegan_mention"
  | "code_in_head"
  | "ad_disclosure"
  | "no_competitor_brand"
  | "no_medical_claim"
  | "no_return_promise"
  /** GIWA 생태계 프로젝트 계정을 하나 이상 태그했는가 */
  | "mentions_giwa_project"
  /**
   * `params.handles` 중 서로 다른 `params.min` 곳 이상을 태그했는가 (기본 1).
   * 명단이 코드가 아니라 규칙에 실린다 — 프로젝트가 자기 핸들을 넣는다 (PROJECT-PAGES.md §3.3).
   * 미션 항목에서만 쓴다. 입력값까지 `missionHash` 에 들어가므로 나중에 못 바꾼다.
   */
  | "mentions_any"
  /**
   * 본문에 `params.links` 중 하나로 시작하는 링크(뒤에 무언가 더 붙은 것)가 있거나, 글에 사진 · 영상이 붙어 있는가.
   * "태그만 단 글" 말고 실제로 한 것(토큰 페이지 링크 · 스크린샷)을 보여 달라는 미션용이다 (Vorda 12/1).
   * 사진 · 영상은 관측해야 안다 — 초안 화면에선 링크가 없으면 `later` 다
   */
  | "link_or_media"
  /**
   * 글에 **사진**이 한 장 이상 붙어 있는가. 링크 · 영상만으로는 안 된다 — 써 본 화면을 보여 달라는 미션용이다 (CashbackBake 2027-01).
   * 사진 수는 관측해야 안다 — 초안 화면에선 `later`, 관측했는데 못 세면 탈락이다. 사진에 무엇이 찍혔는지는 보지 못한다
   */
  | "has_photo"
  /**
   * `params.post`(X 글 id)에 단 답글인가. 판정 근거는 관측한 글의 답글 대상 id 다 (`PostContext`).
   * 리트윗은 참여자가 낼 자기 글 URL 이 없어 판정할 수 없다 — 퍼뜨리기 미션은 답글 · 인용으로 한다
   */
  | "replies_to"
  /** `params.post` 를 인용한 글인가 (인용, 또는 본문에 그 글 링크) */
  | "quotes"
  /**
   * `params.authorId` 계정의 글을 인용(`quote`)하거나 그 글에 답글(`reply`)을 달았는가 — `params.kinds` 중 하나.
   * 대상 글은 **미션 기간(opensAt~closesAt) 안에 쓴 것**이어야 한다. 고정 글 id 가 아니라 작성자로 보므로
   * 아직 안 올린(예약해 둔) 공지 글에도 미션을 미리 붙일 수 있다 (MISSIONS.md §개편 · 2026-10-29).
   * 기간이 없는 미션에는 못 쓴다 — 옛 글을 인용해 돌려쓴다
   */
  | "engages_author"
  /** 기계가 판정할 수 없다 — 광고주 검수나 시간이 필요하다 */
  | "manual"
  | "retention";

export interface BriefRule {
  id: string;
  kind: "must" | "forbid" | "tone" | "retain";
  text: string;
  /**
   * 없으면 판정하지 않는다 (`later`).
   *
   * 예전에 만들어진 캠페인에는 이 값이 없다. 그때 id로 추측해서 판정하면
   * 엉뚱한 기준으로 지급을 거부하게 되므로, 모르면 판정을 미룬다.
   */
  check?: RuleCheckKind;
  /** 판정에 쓰는 입력값. `mentions_any` · `replies_to` · `quotes` 가 쓴다 */
  params?: RuleParams;
}

export interface RuleParams {
  /** `@` 를 붙인 핸들. 비교는 대소문자를 가리지 않는 정확 일치다 */
  handles?: string[];
  /** `link_or_media` — 스킴 없이 소문자 `호스트/경로 앞부분`(`vorda.io/token/`). `www.` 는 떼고 비교한다 */
  links?: string[];
  min?: number;
  /** `replies_to` · `quotes` 의 대상 X 글 id (숫자 문자열) */
  post?: string;
  /** `engages_author` — 대상 계정의 X 숫자 id (핸들은 바뀌어도 이건 안 바뀐다) */
  authorId?: string;
  /** `engages_author` — 화면에 보일 핸들 (@ 포함). 판정에는 안 쓴다 */
  handle?: string;
  /** `engages_author` — 인정하는 방식 */
  kinds?: Array<"quote" | "reply">;
}

/**
 * 미션 템플릿. 판정기가 배포된 것만 여기 있다 — 목록에 있으면 판정할 수 있다는 뜻이다.
 * `presets.ts` 의 `live` 처럼 따로 켜는 플래그를 두지 않는다. 플래그와 실제가 갈라져
 * 판정기 없는 항목에 예산이 묶였다 (USECASES.md R-A7).
 */
export type MissionTemplateId =
  /** 게시물 — 규칙을 기계가 판정한다 */
  | "tweet"
  /** 시즌 참여 — `joinCampaign` 이 되면 그 자리에서 준다 */
  | "join"
  /** 친구 초대 — 피초대자의 기준 트윗이 지급되면, 그 글에 태그된 첫 참여자에게 준다 */
  | "referral"
  /** 게시 유지 — 기준 트윗을 지급받고 N일 뒤에도 살아 있으면 참여자가 청구한다 */
  | "keep_post"
  /** 텔레그램 그룹 가입 — 봇이 그 그룹에서 이 사람을 확인한다 (판정 근거가 우리 말이다 · USECASES.md) */
  | "telegram_join"
  /**
   * 온체인 tx — 참여자가 낸 GIWA tx 해시로 판정한다 (USECASES.md R-C7). 보낸 주소 = 참여자 지갑,
   * 대상 컨트랙트를 불렀거나 그 컨트랙트가 로그를 남겼고, 시즌 안에 성공한 tx 여야 한다
   */
  | "onchain_tx"
  /** 프로젝트가 직접 승인 — 소유 지갑이 주소 · 근거를 넣으면 준다 (USECASES.md R-C6). 판정 근거가 프로젝트 말이다 */
  | "manual"
  /** 토큰 · NFT 보유 — 청구하는 순간 참여자 지갑의 `balanceOf` 가 기준 이상이면 준다 */
  | "hold"
  /** 위임 계정 — 청구하는 순간 참여자 지갑의 계정 코드가 `0xef0100` + 허용한 위임 컨트랙트(EIP-7702)면 준다. 예: Leviosa 지갑을 만들었다 */
  | "delegated_account"
  /**
   * 파트너 서비스 연결 — 청구하는 순간 NARU 서버가 파트너 서버에 이 지갑이 연결한 적이 있는지 묻는다 (`lib/server/partnerConnect.ts`).
   * 판정 근거가 파트너 말이라 공개 기록이 아니다. X 계정 하나에 한 번만 준다. 예: CashbackBake 를 AI 에 연결했다
   */
  | "partner_connect"
  /** 퀴즈 — 답을 서버 비밀로 해시해 미션에 고정한다. 답이 체인에 평문으로 실리지 않는다 */
  | "quiz"
  /** Farcaster 팔로우 · 리캐스트 · 답글 — 허브의 서명된 공개 메시지로 판정한다 */
  | "farcaster"
  /** 디스코드 서버 가입 — 디스코드 로그인 + 우리 봇이 서버 명단을 확인한다 (판정 근거가 우리 말이다) */
  | "discord_join"
  /**
   * 매일 체크인 — 하루(한국 시간) 한 번 누르면 준다 (MISSION-GAPS.md B1). 근거 열쇠 `daily:<지갑>:<YYYYMMDD>` 라 하루 한 번은
   * 체인이 막고, 1인 상한(= 캠페인 일수)도 체인이 막는다. `dailyCap`(하루 최대 인원)은 **서버가** 색인기 DB 로 센다 — 체인은 모른다
   */
  | "daily_checkin"
  /**
   * 연속 출석 보너스 — 기준 체크인(`source`)을 `days` 일 연속으로 하면 그날 한 번 준다. 근거 열쇠 `streak:<지갑>:<YYYYMMDD>`.
   * 체크인을 받는 자리(`/api/mission/daily`)가 같이 판정한다 — 따로 청구하는 버튼이 없다
   */
  | "daily_streak";

/**
 * 항목 하나가 미션이면 붙는다. 이게 있는 항목은 **규칙이 캠페인이 아니라 항목에** 있고,
 * 체인의 `Term.briefHash` 가 이 값의 `missionHash` 다 (`lib/core/mission.ts`).
 */
export interface Mission {
  template: MissionTemplateId;
  /**
   * 템플릿이 정한 입력 칸.
   * - `tweet`: `code`(본문 앞 세 줄에 들어갈 코드)
   * - `referral` · `keep_post`: `source`(기준 트윗 미션의 항목 번호). `keep_post` 는 `days` 도
   * - `telegram_join`: `chat`(봇이 물을 그룹 — `@공개그룹` 또는 `-100…` 숫자 id), `url`(참여자에게 보여 줄 초대 링크)
   * - `onchain_tx`: `to`(대상 컨트랙트, 소문자 주소), `since`(이 시각 이후 tx 만 · 초), `chain`(체인 번호 · 없으면 GIWA),
   *   `event`(선택 · 대상이 남겨야 할 이벤트 서명 `Swap(address,uint256)`), `spendToken` · `spendRaw`(선택 · 참여자가 이 토큰을
   *   이만큼 이상 보냈어야 한다 — ERC-20 `Transfer` 로그, 최소 단위 정수 문자열),
   *   `actorTopic`(선택 · 1~3 — 참여자를 보낸 주소 대신 그 이벤트의 indexed 인자로 찾는다),
   *   `topicIs`(선택 · `["3:<소문자 주소>"]` — 그 이벤트의 indexed 인자가 이 주소여야 한다. `|` 로 이으면 그중 하나),
   *   `actorNotCall`(선택 · `"getBounty(uint256):1:0"` — 그 view 함수를 topic 1 값으로 불러 0번째 칸 주소가 참여자면 탈락. 자기가 건 것을 자기가 받는 지급을 뺀다)
   *   `actorCall`(선택 · `"curve(address):1:0"` — 그 view 함수를 topic 1 값으로 불러 0번째 칸 주소가 참여자여야 한다. 이벤트에 사람이 없는 일 · 보낸 주소는 안 본다)
   *   `distinctTopic`(선택 · 1~3 — 일의 단위를 tx 가 아니라 그 이벤트의 indexed 인자 하나로 센다. 같은 지갑이 같은 값을 다른 tx 로 다시 내도 한 번이다.
   *   근거 열쇠는 `ev:…` — `eventEvidence`. `event` 가 있어야 하고 `actorTopic` · `topicIs` 칸과 겹치면 안 되며 `actorCall` 과 같이 못 쓴다),
   *   `distinctActor`(`distinctTopic` 이 있고 `actorTopic` 이 없으면 필수 · 1~3 — 세는 로그에서 참여자가 들어 있는 indexed 칸. 그 칸이 청구자 지갑인 로그만 센다.
   *   `actorTopic` 이 있으면 그 칸이 같은 일을 하므로 쓰지 않는다)
   *   `actorEmitter`(선택 · `true` — 그 이벤트를 **남긴 컨트랙트 주소**가 참여자여야 한다. 보낸 주소 · `to` 는 안 본다. EIP-7702 계정은 이벤트가 사용자 주소에서 나오고
   *   tx 는 릴레이어가 보낸다. `event` · `delegates` 가 꼭 있어야 하고 `to` 는 없다. GIWA 에서만 쓰고 `distinctTopic` · `distinctActor` 와 같이 못 쓴다), `delegates`(`actorEmitter` 와 같이 · 소문자 주소 목록 — 참여자 계정 코드가
   *   정확히 `0xef0100` + 이 중 하나여야 한다. 없으면 아무 컨트랙트나 가짜 이벤트를 낼 수 있다)
   * - `hold`: `chain`, `token`(소문자 주소), `minRaw`(최소 단위 정수 문자열 · NFT 는 개수), `label`(화면용 "100 NPT" · 판정에 안 씀)
   *   tx 의 `spendLabel` 도 같은 뜻이다
   * - `delegated_account`: `chain`, `delegates`(소문자 주소 목록 — 참여자 계정 코드가 `0xef0100` + 이 중 하나여야 한다), `label`(화면용 · 판정에 안 씀)
   * - `tweet` 의 `xOnchain`(선택 · `true` — X 계정이 체인에 묶인 뒤에만 준다. 발급이 밀린 동안 쿠키로 통과시키지 않는다)
   * - `partner_connect`: `partner`(`CONNECT_PARTNERS` 의 이름표). 물어볼 주소 · 키는 여기 싣지 않는다 — 서버 환경변수다
   * - `quiz`: `questions`(문항 문장들), `answerHash`(서버 비밀로 만든 답 해시 — `lib/server/quiz.ts`)
   * - `farcaster`: `action`(follow · recast · reply), `fid`(팔로우할 계정 · 캐스트 작성자), `cast`(리캐스트 · 답글 대상 전체 해시),
   *   `label`(화면용 "@naru" · 캐스트 주소 — 판정에 안 씀)
   * - `discord_join`: `guild`(서버 id), `url`(참여자에게 보여 줄 초대 링크 · 선택)
   * - `manual`: `task`(참여자에게 보여 줄 할 일 — 만든 사람의 언어로 실리고 번역하지 않는다)
   */
  params: Record<string, string | number | boolean | string[]>;
  rules: BriefRule[];
}

export type CampaignStatus = "draft" | "funding" | "active" | "closed";

export interface Campaign {
  id: string;
  goalId: string;
  brand: string;
  title: string;
  product: string;
  /*
   * ── 광고주(브랜드) 설명 ──
   * 캠페인이 아니라 **회사**를 말하는 값들이다. 이번 광고와 상관없이 같은 값이라
   * 화면에서도 캠페인 설명과 따로 보여준다 (`/me/c/[id]`의 `BrandCard`).
   * 어테스테이션이 캠페인 단위라 저장은 캠페인마다 반복된다.
   */
  /**
   * 이 광고주가 뭐 하는 곳인지 한 줄.
   *
   * 크리에이터는 처음 보는 이름 앞에서 참여를 결정한다. 이름만 있으면 판단할 게 없다.
   * 온체인 메타에 같이 실린다 (`campaignMeta.ts`). 옛 캠페인에는 없다.
   */
  about?: string;
  /**
   * 광고주 홈페이지.
   *
   * ⚠️ 링크로 쓸 때는 `safeHttpUrl`을 통과시켜야 한다. 이 값은 광고주가 발급한
   * 온체인 메타에서 오는 문자열이라 우리가 검사한 적이 없다.
   */
  site?: string;
  /*
   * ── 캠페인 설명 ──
   * 이번 광고에만 해당하는 이야기다. 위의 회사 소개와 섞지 않는다 —
   * 섞으면 회사 성격을 이번 요구로, 이번 요구를 회사 성격으로 읽는다.
   */
  /**
   * 이 광고를 왜 하는지 · 무엇을 얻고 싶은지.
   *
   * 크리에이터가 규칙만 보고 글을 쓰면 규칙은 맞는데 광고주가 원한 게 아닌 글이
   * 나온다. 배경을 알면 그 사이를 스스로 메운다.
   *
   * ⚠️ **판정 기준이 아니다.** 대금은 `rules`로만 판정된다 (`briefHash`에 들어가는
   * 것도 그쪽이다). 이 글이 판정에 쓰이는 것처럼 읽히면 안 된다.
   */
  why?: string;
  /** 어떤 분이 어떻게 알려주면 좋은지. `why`와 같이 판정 기준이 아니다 */
  wanted?: string;
  /**
   * 정산 토큰 심볼. CampaignEscrow는 캠페인마다 `address token` 하나를 들고
   * IERC20으로만 주고받으므로 어떤 ERC-20이든 올 수 있다 (자체 토큰 포함).
   */
  token: string;
  /** 자체 토큰일 때 컨트랙트 주소 */
  tokenAddress?: string;
  /**
   * 체인 캠페인의 실제 예치 토큰 주소 (`campaigns(id).token`). `tokenAddress` · `token` 은
   * 광고주가 메타에 적은 값이라, 같은 심볼의 다른 토큰을 가를 때는 이걸 쓴다.
   */
  chainToken?: string;
  /**
   * 토큰의 소수 자리. 체인에서 읽은 캠페인에만 있다.
   * 온체인 수량을 정확히 되돌리는 데 필요하다 — 18이라고 단정하면 6자리 토큰에서
   * 백만 배가 어긋난다.
   */
  tokenDecimals?: number;
  /**
   * 1 토큰 = 몇 원. 예치 시점에 고정된다.
   * 컨트랙트가 잠그는 건 토큰 수량이라, 화면의 원화 금액은 이 값으로 환산한 표시다.
   */
  tokenRate: number;
  /** 모집 인원 */
  seats: number;
  deadlineDays: number;
  /**
   * 체인의 마감(ms). 체인에서 읽은 캠페인만 있다. 광고주가 마감을 늘리면(v2 `extendDeadline`)
   * `createdAt + deadlineDays` 와 달라진다 — 끝은 이 값으로 잰다 (`campaignEnd`).
   */
  deadlineAt?: number;
  claimGraceDays: number;
  disputeWindowDays: number;
  access: Access;
  eligibility: Eligibility;
  /** access === "allowlist"일 때 지명한 크리에이터 id */
  allowlist: string[];
  terms: Term[];
  rules: BriefRule[];
  briefHash: string;
  discountCode: string;
  status: CampaignStatus;
  funded: number;
  released: number;
  createdAt: number;
  /** 실제 온체인 예치 tx (없으면 프로토타입) */
  txHash?: string;
  /**
   * 체인이 부여한 campaignId. 예치 영수증에서 얻는다.
   * 앱의 문자열 id(`cmp_seed`)와 체인의 uint256를 잇는 유일한 다리다.
   * 없으면 이 캠페인은 온체인 정보를 보여주지 않는다.
   */
  onchainId?: number;
  /**
   * 이 캠페인에 돈을 넣은 지갑. 체인의 `campaigns(id).brand` 그대로다.
   *
   * 광고주 콘솔이 "내 캠페인"을 고르는 기준이다. 예전에는 `brand`(상호 문자열)로
   * 골랐는데, 그건 광고주가 적은 이름이라 지갑으로 다시 들어온 사람이 자기
   * 캠페인을 못 봤고 같은 이름을 적은 남의 캠페인은 보였다 (2026-08-07).
   */
  brandAddress?: string;
  /**
   * 체인에서 읽어 온 캠페인인가 (`id`가 `chain_`으로 시작한다).
   *
   * 이 캠페인의 금액·조건은 로컬 상태가 아니라 컨트랙트에서 나온 값이다.
   * 저장소에 넣지 않는다 — 켤 때마다 다시 읽는다.
   */
  fromChain?: boolean;
  /**
   * 지금까지 참여한 인원 — 체인의 `Joined` 로그를 센 값이다 (`readJoinedCounts`).
   *
   * 못 셌으면 `undefined` 다. 0 과 구분해야 한다 — 세지 못한 걸 0 으로 적으면
   * 자리가 전부 남아 있는 것처럼 보인다.
   */
  joined?: number;
  /**
   * 광고주가 제목·규칙을 아직 EAS에 올리지 않았다.
   * 금액과 조건만 체인에 있어서 사람이 읽을 이름이 없다 (`campaignMeta.ts`).
   */
  metaMissing?: boolean;
  /**
   * 이 캠페인의 어테스터가 우리가 아니다.
   *
   * `attestor` 는 캠페인이 만들어질 때 박히고 바꿀 수 없다. 우리가 아니면 우리가
   * `pay()` 를 부를 수 없어서, 성과를 채워도 돈이 안 나간다. 크리에이터에게
   * 권하지 않는다 — 헛일이 된다.
   */
  foreignAttestor?: boolean;
}

export interface Influencer {
  id: string;
  handle: string;
  name: string;
  country: string;
  countryFlag: string;
  city: string;
  followers: number;
  /** 평판 온도 — 36.5 기준 (당근 온도 모티프) */
  temp: number;
  categories: string[];
  completed: number;
  retentionRate: number;
  hue: number;
  /** 로그인에 쓰는 이메일 */
  email: string;
  /**
   * 연결된 X 계정 (@ 없이).
   *
   * 우리가 준 코드를 그 계정으로 올린 걸 읽어서 확인한 값이다. 이게 있어야
   * "이 사람이 올렸다"를 말할 수 있다 — 없으면 글의 존재와 내용까지만 확인된다.
   */
  xHandle?: string;
  xVerifiedAt?: number;
  /** 대금을 받을 온체인 주소. 임베디드 지갑이 붙으면 여기 들어온다 */
  address?: string;
}

export type SubmissionStatus = "draft_pending" | "draft_approved" | "draft_rejected" | "posted";

/**
 * 규칙 판정 3상태.
 * `later`가 필요한 이유: 톤·유지의무는 초안 단계에서 판정할 수 없다.
 * 이걸 억지로 통과시키면 사전승인이 거짓 보증이 된다.
 */
export type CheckState = "pass" | "fail" | "later";

/**
 * 왜 그렇게 판정했는지.
 *
 * 완성된 문장이 아니라 **코드**다. 이 값을 만드는 `checkBrief`는 서버(`/api/payout`)와
 * 브라우저에서 같이 돌고, 서버는 보는 사람이 어느 언어로 읽는지 모른다.
 * 문장으로 만들면 한국어가 그대로 영어 화면에 실린다.
 * 화면에서 `ruleNoteText`로 옮긴다 (`lib/i18n/format.ts`).
 */
export type RuleNote =
  | {code: "found"; word: string}
  | {code: "noCode"}
  | {code: "outsideHead"}
  | {code: "manual"}
  | {code: "retention"}
  /** 답글 · 인용은 올린 글을 관측해야 안다 */
  | {code: "afterPost"}
  | {code: "unspecified"};

export interface RuleCheck {
  ruleId: string;
  text: string;
  state: CheckState;
  note?: RuleNote;
}

/**
 * 게시물을 우리가 직접 보고 남긴 것.
 *
 * 광고주가 "올라온 것 같다"고 눌러 주는 게 아니라, 서버가 X에서 게시물을 읽어
 * 규칙을 다시 돌린 결과다. `verified`면 그 자리에서 게시 항목이 정산된다.
 * 관측이 안 될 때는 이 값이 없다 — 그때만 광고주가 손으로 확인한다.
 */
export interface PostObservation {
  /** 어느 매체에서 봤는가. 없으면 X (매체가 하나였던 시절의 기록) */
  platform?: string;
  postId: string;
  /**
   * 게시물 작성자의 핸들. **대조는 불변 식별자로 한다** (`authorId`) —
   * 핸들은 바뀌고, 놓아준 핸들은 남이 가져간다.
   */
  authorHandle: string;
  /** 플랫폼 내부의 불변 계정 식별자. 못 얻은 매체는 빈 문자열 */
  authorId?: string;
  /** 매체가 손댄 것을 되돌린 본문 (X 는 t.co 복원) */
  text: string;
  createdAt: number | null;
  metrics: {like?: number; reply?: number};
  /** 관측 원문의 해시. 같은 주소를 다시 쳐서 대조할 수 있다 */
  snapshotHash: string;
  fetchedAt: number;
  /** 게시본에 다시 돌린 브리프 판정 */
  checks: RuleCheck[];
  /** 결정적 규칙을 전부 통과했는가 — 이 값이 정산을 결정한다 */
  verified: boolean;
}

export interface Submission {
  id: string;
  campaignId: string;
  influencerId: string;
  body: string;
  status: SubmissionStatus;
  checks: RuleCheck[];
  postUrl?: string;
  /** 게시물을 올린 시각. 유지 기간은 여기서부터 센다 */
  postedAt?: number;
  /** 게시물을 실제로 읽어 본 결과. 관측이 안 됐으면 없다 */
  observation?: PostObservation;
  /** 온체인 지급 트랜잭션. 실제로 돈이 나간 캠페인에만 있다 */
  payTx?: string;
  rejectReason?: string;
}

export interface Payout {
  id: string;
  campaignId: string;
  influencerId: string;
  termId: string;
  termLabel: string;
  units: number;
  amount: number;
  at: number;
}

export interface Participation {
  campaignId: string;
  influencerId: string;
  joinedAt: number;
}

/**
 * 출금 — 정산받은 대금을 내 계좌로 빼는 것.
 *
 * `sent`가 되기까지 얼마나 걸리는지는 아직 정해지지 않았다.
 * 화면에 소요 시간을 쓰지 않는다 (지키지 못할 약속이 된다).
 */
/** 광고주 계정 */
export interface BrandAccount {
  email: string;
  brandName: string;
  /** 어떤 방식으로 들어왔나 (lib/identity/auth.ts) */
  authMethod: "wallet" | "email" | "sso";
  /**
   * 예치 트랜잭션에 서명할 주소.
   * 이메일로 가입하면 아직 없다 — 예치 화면에서 연결한다.
   */
  address?: string;
  category: string;
  country: string;
  website: string;
  /** 온보딩 단계별 완료 여부 */
  storeConnected: boolean;
  storeDomain: string;
  payoutReady: boolean;
  onboarded: boolean;
}

export interface AppState {
  brand: BrandAccount | null;
  campaigns: Campaign[];
  influencers: Influencer[];
  /** 크리에이터 세션 (폰 화면) */
  session: string | null;
  sessionEmail: string | null;
  participations: Participation[];
  submissions: Submission[];
  payouts: Payout[];
  /**
   * 할인코드로 발생한 주문 수. 코드는 크리에이터별로 다르게 발급되므로
   * 키도 `캠페인:크리에이터`다 (convKey). 캠페인 단위로 세면 누구에게
   * 지급할지 알 수 없다.
   *
   * ⚠️ **아직 아무도 여기 쓰지 않는다** (2026-08-05). 상점 연동(웹훅)이 들어올
   * 자리다. 광고주가 버튼으로 숫자를 올리던 장치가 있었는데, 안 일어난 성과로
   * 돈이 나가는 길이라 지웠다. 연동 전까지 이 값은 계속 비어 있다.
   */
  conversions: Record<string, number>;
  balances: Record<string, number>;
  /**
   * 작성 중인 캠페인.
   *
   * 컴포넌트가 아니라 여기 두는 이유는 뒤로가기 때문이다. 단계를 주소로 올려도
   * 초안이 `useState`에 있으면 `/app/new`를 벗어나는 순간 사라진다 — 예치 화면까지
   * 갔다가 돌아오는 것조차 못 한다. 저장소에 있으면 새로고침도 견딘다.
   */
  draft: Campaign | null;
  /**
   * 방금 만든 캠페인.
   *
   * 초안은 캠페인이 되는 순간 지워진다. 그 뒤에 예치 화면에서 뒤로 오면 위저드에는
   * 아무것도 없어서 "쓰던 게 날아갔다"로 보인다 — 실제로는 목록에 예치 대기로 남아 있다.
   * 이 값이 있으면 목록으로 보낸다.
   */
  lastCreatedId: string | null;
}
