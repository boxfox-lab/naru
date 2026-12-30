import type {GateField} from "@/lib/i18n/format";

/**
 * 서버 호출을 한 곳에 모은다.
 *
 * 화면에 `fetch("/api/…")` 가 흩어져 있으면 세 가지가 생긴다: 응답 모양이 화면마다
 * 다르게 해석되고, 라우트를 고칠 때 부르는 쪽을 다 찾아야 하고, 어떤 화면이 어떤
 * 라우트를 쓰는지 알 수 없다.
 *
 * 여기서 응답을 타입으로 좁혀 돌려준다. 화면은 상태만 보고 문장을 고른다 —
 * 어떤 문장을 쓸지는 화면이 정하고(맥락마다 달라서), 어떤 상태가 있는지는 여기가 정한다.
 *
 * ⚠️ **`reason` 을 화면에 그대로 쓰지 않는다.** 서버는 보는 사람의 언어를 모른다.
 * 옮길 수 있는 응답에는 `code` 가 같이 오고, 화면은 `apiErrorText` 로 옮긴다
 * (`lib/i18n/format.ts`). `reason` 은 코드가 없을 때의 원문이다 — 체인·지갑이
 * 준 문장이라 번역할 수 없는 것들이다.
 */

/**
 * 서버가 `{error}` 만 주는 경우(400·401 등)를 `{status: "error", reason}` 으로 맞춘다.
 * 화면이 `status` 하나만 보면 되게 하려는 것이다.
 *
 * ⚠️ **본문을 통째로 펼친다. `code` 를 흘리면 안 된다.** 전에는 `error` 만 옮겨
 * 담아서 `code` 가 사라졌다 — 서버가 `{error, code}` 로 400 을 내도 화면에는
 * 코드가 없는 상태로 도착해서, 옮길 수 있는 응답인데 영어 한 줄이 한국어 화면에
 * 그대로 실렸다 (주소 파싱 오류 `short_link`·`unsupported_host`·`bad_post_url` 이
 * 전부 그 경로였다).
 */
function normalize<T>(body: any): T {
  if (body && typeof body === "object" && !("status" in body) && "error" in body) {
    return {...body, status: "error", reason: body.reason ?? body.error} as T;
  }
  return body as T;
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify(body ?? {}),
    });
    return normalize<T>(await res.json());
  } catch (err) {
    /*
     * 서버에 닿지 못한 것도 상태의 하나다. 예외로 던지면 부르는 쪽마다 try 가 생긴다.
     *
     * ⚠️ **`unreachable` 로 표시한다.** 이걸 안 붙이면 "우리 서버가 죽었다" 와
     * "서버가 오류를 냈다" 가 같은 `{status: "error"}` 로 와서 구분되지 않는다.
     * 앞의 것은 사용자 잘못이 아니라 손으로 접수할 길을 열어 줘야 하는 상태다.
     */
    return {
      status: "error",
      code: "unreachable",
      reason: (err as Error)?.message ?? "could not reach the server",
    } as T;
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  return (await res.json()) as T;
}

/* ─────────────────────────── 관측 ─────────────────────────── */

export interface ObservedPost {
  /** 어느 매체에서 봤는가. 매체는 서버가 주소의 호스트에서 정한다 */
  platform?: string;
  postId: string;
  authorHandle: string;
  /** 플랫폼 내부의 불변 계정 식별자. 못 얻은 매체는 빈 문자열 */
  authorId?: string;
  text: string;
  restored: string;
  createdAt: number | null;
  metrics: {like?: number; reply?: number; share?: number; view?: number};
  snapshotHash: string;
  fetchedAt: number;
}

/**
 * ⚠️ 모든 분기에 `status` 가 있다.
 *
 * `{error}` 만 있는 분기를 따로 두면 화면에서 `body.status` 를 볼 때마다 타입이
 * 갈려서 좁히기가 번거롭다. 서버 오류도 상태의 하나로 본다.
 */
export type ObserveResponse =
  | {status: "ok"; observation: ObservedPost; error?: undefined}
  | {status: "deleted"; error?: undefined}
  | {status: "unavailable"; reason?: string; error?: undefined}
  | {status: "error"; error?: string; code?: string; reason?: string};

/** 게시물을 서버가 읽어 본다. 판정은 하지 않는다 (`/api/observe`) */
export function observePost(url: string) {
  return post<ObserveResponse>("/api/observe", {url});
}

/* ─────────────────────────── 참여 ─────────────────────────── */

export type JoinResponse =
  | {status: "joined"; joinTx?: string; followers?: number | null}
  | {status: "already"}
  | {status: "skipped"; code?: string}
  /** 캠페인이 조건으로 건 값을 서버가 확인하지 못했다. `fields` 는 항목 코드다 */
  | {status: "unverifiable"; fields: GateField[]; code?: string; platform?: string}
  /** 확인은 됐는데 조건과 다르다. `platform` 은 이 광고가 요구하는 매체 코드다 */
  | {status: "mismatch"; fields: GateField[]; code?: string; platform?: string}
  | {status: "disabled"; code?: string}
  /** 지금은 판정할 수 없다 (인증 기록을 못 읽었다). 조건 미달이 **아니다** */
  | {status: "unavailable"; code?: string; reason?: string}
  | {status: "failed"; code?: string; reason?: string}
  | {status: "error"; code?: string; reason?: string};

/**
 * 참여를 체인에 올린다.
 *
 * ⚠️ 자격 값을 보내지 않는다 — 서버가 세션에서 읽는다
 * (`lib/server/qualification.ts`). 보내는 인자를 만들면 언젠가 그걸 믿게 된다.
 */
export function joinCampaign(campaignId: number) {
  return post<JoinResponse>("/api/join", {campaignId});
}

/* ─────────────────────────── 지급 ─────────────────────────── */

export type PayoutResponse =
  | {status: "paid"; payTx?: string; attestationUid?: string; preApprovalUid?: string}
  | {status: "rules_failed"; code?: string; checks: {text: string; note?: string}[]}
  | {status: "author_mismatch"; author: string}
  /** 작성자는 맞는데 직접 쓴 글이 아니다 (텔레그램 전달) */
  | {status: "not_authored"; code?: string}
  /** 인증 기록을 못 읽었다. "인증이 없다" 가 아니다 */
  | {status: "identity_unreadable"; code?: string}
  | {status: "awaiting_approval"; code?: string}
  /** 이 광고가 요구하는 매체의 계정이 이 지갑에 안 묶여 있다 */
  | {status: "no_account_link"; code?: string}
  /** 낸 주소의 매체가 이 광고가 요구하는 매체와 다르다 */
  | {status: "platform_mismatch"; code?: string}
  /** 조건으로 걸린 값을 확인하지 못했다 (참여와 같은 잣대) */
  | {status: "unverifiable"; fields: GateField[]; code?: string}
  | {status: "no_brief"; code?: string}
  | {status: "brief_mismatch"; code?: string}
  /** 게시물로 판정하지 않는 미션 템플릿 항목을 이 입구로 청구했다 */
  | {status: "wrong_template"; code?: string}
  /** 게시 유지 보너스: 이 글로 기준 미션을 받은 적이 없다 */
  | {status: "keep_not_paid"; code?: string}
  /** 게시 유지 보너스: 기간이 아직 안 지났다. `availableAt` 은 초 */
  | {status: "keep_too_early"; code?: string; availableAt?: number}
  /** 게시 유지 보너스: 고쳐진 옛 판이다 */
  | {status: "keep_edited"; code?: string}
  /** 지갑 수 제한, 또는 고치기 전 글 주소 (`xOnchain` 미션) */
  | {status: "rejected"; code?: string}
  /** 마감 · 취소, 또는 남은 예산이 한 건 값보다 적다 — 관측 전에 끝낸다 */
  | {status: "campaign_closed" | "budget_exhausted"; code?: string}
  /** 이 광고에서 받을 수 있는 건수를 이미 다 받았다 (1인당 상한) */
  | {status: "cap_reached"; code?: string}
  | {status: "deleted" | "unavailable"; code?: string; reason?: string}
  | {status: "disabled"; code?: string}
  | {status: "failed"; code?: string; reason?: string}
  | {status: "error"; code?: string; reason?: string};

/** 게시물을 근거로 지급을 요청한다. 서버가 다시 관측하고 규칙까지 판정한다 */
export function requestPayout(args: {url: string; campaignId: number; termId: number; units?: number}) {
  return post<PayoutResponse>("/api/payout", args);
}

/* ─────────────────────── 광고주 승인 ─────────────────────── */

export type ApproveResponse =
  | {status: "approved"; uid: string}
  | {status: "already"; uid: string}
  | {status: "disabled"; code?: string}
  | {status: "failed"; code?: string; reason?: string}
  | {status: "error"; code?: string; reason?: string};

/**
 * 초안 승인을 체인에 적는다.
 *
 * 광고주 지갑 서명이 필요하다 — 발급자는 우리 서버여야 해서(컨트랙트가 캠페인의
 * 어테스터를 요구한다), 광고주 본인임을 서명으로 증명한다.
 */
export function approveDraft(args: {
  campaignId: number;
  recipient: string;
  draft: string;
  signature: string;
}) {
  return post<ApproveResponse>("/api/approve", args);
}

/* ─────────────────────── 캠페인 목록 ─────────────────────── */

export interface CampaignListResponse {
  chain: boolean;
  campaigns: unknown[];
  error?: string;
}

/** 체인에 있는 캠페인 전부. `fresh` 는 서버 캐시를 건너뛴다 */
export function fetchChainCampaigns(fresh = false) {
  return get<CampaignListResponse>(`/api/campaigns${fresh ? "?fresh=1" : ""}`);
}

/* ─────────────────────────── 문의 ─────────────────────────── */

/** 문의 접수. 본문이 아니라 HTTP 상태로 성패가 오므로 따로 다룬다 */
export async function submitLead(body: unknown): Promise<{ok: boolean; message?: string}> {
  try {
    const res = await fetch("/api/lead", {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify(body),
    });
    if (!res.ok) return {ok: false, message: await res.text()};
    return {ok: true};
  } catch (err) {
    return {ok: false, message: (err as Error)?.message};
  }
}

/* ─────────────────────────── 세션 ─────────────────────────── */

/**
 * 인증된 계정 하나.
 *
 * `platform` 은 **매체 코드**(`"x"`·`"telegram"`·`"naver"`…)다. 온체인 표기가
 * 아니다 — 화면이 `platformName` 으로 옮기는 열쇠이고, 사전 키가 코드 쪽이다.
 * 두 API 가 서로 다른 판을 실어 보내면 한쪽이 사전을 못 타서 한국어 화면에
 * `NaverBlog` 가 그대로 뜬다.
 */
export interface AccountLink {
  platform: string;
  handle: string;
  followers: number;
}

export interface SessionInfo {
  id: string;
  email: string;
  /** X 계정. 매체가 여럿이 되면서 `links` 가 정본이고 이건 옛 화면용이다 */
  xHandle?: string;
  address?: string;
  /** 서버가 체인에서 읽은 **X** 팔로워 수. 참여 자격 판정에 쓴다 */
  followers?: number | null;
  /** 이 지갑에 묶인 계정 전부 — 매체별로 하나씩 */
  links?: AccountLink[];
  /**
   * `links` 를 **읽지 못했다.** 비어 있는 것과 다르다.
   *
   * ⚠️ 이게 참이면 화면은 "인증이 없다" 로 굳혀 말하면 안 된다 — 이미 인증한
   * 사람에게 다시 인증하라고 말하게 되고, 시키는 대로 해도 안 풀린다.
   */
  linksUnreadable?: boolean;
}

/** 지금 세션. 없으면 null */
export async function readSession(): Promise<SessionInfo | null> {
  try {
    const body = await get<{session?: SessionInfo | null}>("/api/session");
    return body.session ?? null;
  } catch {
    return null;
  }
}

/** 로그인 서명에 쓸 1회용 nonce */
export function requestLoginNonce() {
  return get<{nonce: string}>("/api/session/nonce");
}

/** 지갑 로그인. 주소가 세션에 처음부터 들어간다 */
export function loginWithWallet(args: {address: string; signature: string; nonce: string}) {
  return post<{session?: {id: string; address: string}; error?: string}>("/api/session", args);
}

export async function destroySession(): Promise<void> {
  try {
    await fetch("/api/session", {method: "DELETE"});
  } catch {
    /* 무시 — 화면 로그아웃은 그대로 간다 */
  }
}

export function bindSessionAddress(address: string, signature: string) {
  return post<{status?: string; address?: string; error?: string}>("/api/session/address", {
    address,
    signature,
  });
}

export type LinkResponse =
  /** `onchain` 이 false면 확인은 됐지만 체인 기록이 안 됐다 (어테스터 설정 없음 등) */
  | {
      status: "linked";
      platform: string;
      handle: string;
      followers: number | null;
      onchain: boolean;
      uid?: string;
      reason?: string;
    }
  /**
   * 거절. `platform` 은 **서버가 주소의 호스트로 정한 매체**다 — 화면에서 고른
   * 것과 다를 수 있고, 안내 문구는 이쪽을 따라야 한다.
   */
  | {status: "deleted" | "no_code"; code?: string; platform?: string}
  /** 지갑을 먼저 묶어야 한다 — 신원 기록의 수신자가 그 주소다 */
  | {status: "no_wallet"; code?: string}
  /** 이 계정이 이미 다른 지갑에 묶여 있다 */
  | {status: "handle_taken"; code?: string; platform?: string}
  /** 매체별 소유 증명 가드에 걸렸다 (텔레그램 그룹·전달된 글·지갑 미연결) */
  | {status: "not_a_channel" | "forwarded_post" | "no_wallet_verification"; code?: string; platform?: string}
  | {status: "unavailable"; reason?: string; code?: string; platform?: string}
  | {status: "error"; code?: string; reason?: string; platform?: string};

/**
 * 계정 연결 — 코드(또는 지갑) 확인을 서버가 한다.
 *
 * **매체를 보내지 않는다.** 서버가 주소의 호스트에서 고른다 — 여기서 보내면
 * 주소와 다른 매체를 주장할 수 있다.
 */
export function linkAccount(url: string) {
  return post<LinkResponse>("/api/session/link", {url});
}

/** 옛 이름. 부르는 곳이 남아 있어 alias 로 둔다 */
export const linkXAccount = linkAccount;
export type XLinkResponse = LinkResponse;

/* ─────────────────────────── 미션 진행 ─────────────────────────── */

export interface MissionStatusResponse {
  /** 로그인 안 했으면 null — 오류가 아니다 */
  session: {address: string; xHandle: string | null} | null;
  campaigns?: Record<
    number,
    {
      joined: boolean | null;
      claimed: Record<number, number | null>;
      keepAvailableAt: Record<number, number | null>;
      /** 내가 받은 초대 — 피초대자 핸들. 못 읽었으면 null */
      invites?: {handle: string | null; termId: number; at: number}[] | null;
      /** 매일 체크인 항목 → 받은 날(`YYYYMMDD`, 한국 시간) */
      daily?: Record<number, string[]>;
      /** 연속 보너스 항목 → 지금 연속 진척. 못 읽었으면 그 항목이 없다 */
      streak?: Record<number, {run: number; count: number; left: number; checkedToday: boolean}>;
    }
  >;
  /** v2: 토큰별 받을 수 있는 잔고 (최소 단위 문자열). 못 읽었으면 raw 가 null */
  claimable?: {token: string; raw: string | null}[];
  /** 이 프로젝트에서 내 순위 (토큰별). `slug` 를 줬을 때만 */
  ranks?:
    | {
        tokenAddress: string;
        token: string;
        rank: number | null;
        amount: number;
        gap: number | null;
        /** 이번 주 표에서의 자리. 옛 서버 응답엔 없다 */
        week?: {rank: number | null; amount: number; gap: number | null} | null;
        /** 참여 번호 — 첫 적립 순서. 적립 전이면 null */
        member?: number | null;
      }[]
    | null;
  /** 텔레그램 · 디스코드 계정을 이 지갑에 묶었나. 못 읽었으면 null */
  linked?: {telegram: boolean; discord: boolean} | null;
}

/** 텔레그램 연결 — 위젯 값만 넘긴다. 연결하는 순간 이미 들어가 있던 그룹의 미션이 적립된다 */
export function linkTelegram(auth: unknown) {
  return post<{status: string; code?: string; paid?: {campaignId: number; termId: number}[]; pending?: number}>("/api/telegram/link", {auth});
}

/** 프로젝트 페이지의 내 진행 — 참여 · 항목별 받은 건수 · 유지 보너스 시각 (`/api/mission/status`) */
export async function readMissionStatus(
  campaignIds: number[],
  fresh = false,
  slug?: string,
  focus?: {campaignId: number; termId?: number},
): Promise<MissionStatusResponse | null> {
  try {
    const qs =
      campaignIds.map((id) => `c=${id}`).join("&") +
      (slug ? `&p=${encodeURIComponent(slug)}` : "") +
      (fresh ? "&fresh=1" : "") +
      (fresh && focus ? `&fc=${focus.campaignId}${focus.termId !== undefined ? `&ft=${focus.termId}` : ""}` : "");
    return await get<MissionStatusResponse>(`/api/mission/status?${qs}`);
  } catch {
    return null;
  }
}

/** 텔레그램 그룹 가입 미션 청구 — 위젯 값을 그대로 넘긴다. 서버가 봇 토큰으로 확인한다 */
export function claimTelegram(args: {campaignId: number; termId: number; auth: unknown}) {
  return post<{status: string; code?: string; payTx?: string}>("/api/telegram/claim", args);
}

/** 온체인 tx 미션 청구 — 서버가 GIWA 영수증으로 본다 */
export function claimTxMission(args: {campaignId: number; termId: number; hash: string}) {
  return post<{status: string; code?: string; payTx?: string; sender?: string}>("/api/mission/tx", args);
}

/** 보유 미션 청구 — 세션 지갑의 잔고를 서버가 그 자리에서 읽는다 */
export function claimHoldMission(args: {campaignId: number; termId: number}) {
  return post<{status: string; code?: string; balance?: string}>("/api/mission/hold", args);
}

/** 위임 계정 미션 청구 — 세션 지갑의 계정 코드(EIP-7702 위임)를 서버가 그 자리에서 읽는다 */
export function claimDelegatedMission(args: {campaignId: number; termId: number}) {
  return post<{status: string; code?: string}>("/api/mission/delegated", args);
}

/** 파트너 연결 미션 청구 — 세션 지갑의 연결 여부를 서버가 파트너 서버에 묻는다 */
export function claimConnectMission(args: {campaignId: number; termId: number}) {
  return post<{status: string; code?: string}>("/api/mission/connect", args);
}

/** 매일 체크인 (MISSION-GAPS.md B1). `day` 는 한국 시간 날짜 `YYYYMMDD` */
export function claimDailyMission(args: {campaignId: number; termId: number}) {
  return post<{status: string; code?: string; day?: string; streak?: {status: string; termId: number; days?: number}[]}>("/api/mission/daily", args);
}

/** 퀴즈 청구. 틀리면 `left` 에 남은 시도 횟수 */
export function claimQuizMission(args: {campaignId: number; termId: number; answers: string[]}) {
  return post<{status: string; code?: string; left?: number}>("/api/mission/quiz", args);
}

/** 퀴즈 답 잠그기 — 미션을 만들 때. 답은 서버에 남지 않는다 */
export function lockQuizAnswers(answers: string[]) {
  return post<{status: string; code?: string; answerHash?: string}>("/api/mission/quiz-lock", {answers});
}

/** 프로젝트 확인 미션 제출 — 지갑 서명째로 색인 서버에 넘긴다 */
export function submitMissionWork(args: {campaignId: number; termId: number; url: string; note: string; address: string; issuedAt: number; signature: string}) {
  return post<{ok: boolean; code?: string; id?: string; duplicate?: boolean}>("/api/mission/submissions", args);
}

export async function readMissionSubmissions(campaignId: number, termId?: number, address?: string) {
  const q = new URLSearchParams({campaign: String(campaignId)});
  if (termId !== undefined) q.set("term", String(termId));
  if (address) q.set("address", address);
  const r = await fetch(`/api/mission/submissions?${q}`).catch(() => null);
  return ((await r?.json().catch(() => null)) ?? {ok: false}) as {items?: import("@/lib/core/submission").SubmissionRow[]; ok?: boolean; code?: string};
}

/** 넘김 · 되돌림 (MISSION-GAPS.md C2) — 프로젝트 지갑 서명을 그대로 넘긴다 */
export function decideSubmission(args: {id: string; status: "rejected" | "pending"; reason: string; resubmit: boolean; issuedAt: number; signature: string}) {
  return post<{ok: boolean; code?: string; item?: import("@/lib/core/submission").SubmissionRow}>("/api/mission/submissions?decide=1", args);
}

export function claimFarcasterMission(args: {campaignId: number; termId: number}) {
  return post<{status: string; code?: string}>("/api/mission/farcaster", args);
}

/** Farcaster 미션 대상 풀기 — 이름 → fid, 캐스트 주소 → 작성자 fid + 전체 해시 */
export function resolveFarcasterTarget(args: {user?: string; cast?: string}) {
  return post<{status: string; code?: string; fid?: number; cast?: string}>("/api/mission/fc-target", args);
}

/** 디스코드 봇 초대 링크 · 서버 id 확인 */
export async function readDiscordGuild(id = "") {
  const r = await fetch(`/api/discord/guild?id=${encodeURIComponent(id)}`).catch(() => null);
  return ((await r?.json().catch(() => null)) ?? {status: "unavailable"}) as {status: string; code?: string; name?: string; invite?: string | null};
}

/** 프로젝트 확인 미션 지급 — 시즌을 예치한 지갑의 세션만 */
export function grantMission(args: {campaignId: number; termId: number; to: string; ref?: string}) {
  return post<{status: string; code?: string; recipient?: string; payTx?: string}>("/api/mission/grant", args);
}

/* ─────────────────────────── 프로젝트 (담당자) ─────────────────────────── */

export interface MyProjectResponse {
  project: import("@/lib/core/project").Project | null;
  /** 새로 만들 때 쓰일 공식 X 와 그 slug. 없으면 X 를 먼저 연결해야 한다 */
  x: {handle: string; slug: string | null} | null;
  status?: string;
  code?: string;
}

/** 로그인한 지갑의 프로젝트 (`GET /api/project`) */
export async function readMyProject(): Promise<MyProjectResponse | null> {
  try {
    return await get<MyProjectResponse>("/api/project");
  } catch {
    return null;
  }
}

/** 프로젝트 만들기 · 고치기. slug 와 공식 X 는 서버가 체인 신원에서 정한다 */
export function saveProject(body: {name: string; about: string; logo?: string; links: {site?: string; telegram?: string}}) {
  return post<{status: string; code?: string; slug?: string}>("/api/project", body);
}

/** 내가 관리하는, NARU 봇을 넣은 텔레그램 그룹 (위젯 값으로 확인) */
export function readTelegramGroups(auth: unknown) {
  return post<{status: string; code?: string; groups?: {chat: string; title: string; type: string; botAdmin?: boolean}[]}>("/api/telegram/groups", {auth});
}

/* ─────────────────────────── 받기 (v2) ─────────────────────────── */

export interface ClaimPrepare {
  status: "ready" | "nothing" | "unreadable" | "disabled";
  code?: string;
  amountRaw?: string;
  deadline?: number;
  typedData?: {domain: Record<string, unknown>; types: Record<string, unknown>; primaryType: string; message: Record<string, unknown>};
}

/** 받기 준비 — 서명할 내용 (`/api/claim`) */
export async function prepareClaim(token: string, to?: string): Promise<ClaimPrepare | null> {
  try {
    const qs = `token=${encodeURIComponent(token)}${to ? `&to=${encodeURIComponent(to)}` : ""}`;
    return await get<ClaimPrepare>(`/api/claim?${qs}`);
  } catch {
    return null;
  }
}

/** 서명을 넘기면 우리가 대납한다 */
export function submitClaim(body: {token: string; to?: string; deadline: number; signature: string}) {
  return post<{status: string; code?: string; txHash?: string; amountRaw?: string}>("/api/claim", body);
}

/** 적립 내역 한 줄 (`/api/me/earnings` · MISSION-GAPS.md A11). 금액은 최소 단위 문자열 */
export interface EarningRowDto {
  key: string;
  campaignId: number;
  termId: number;
  title: string;
  template: import("@/lib/core/types").MissionTemplateId | null;
  keepReferral: boolean;
  token: string;
  symbol: string;
  decimals: number;
  amountRaw: string;
  txHash: string;
  /** 초 */
  at: number;
  status: "received" | "waiting";
}

export interface EarningsResponse {
  status: "ok" | "unavailable" | "signed_out";
  code?: string;
  rows?: EarningRowDto[];
  tokens?: {token: string; symbol: string; decimals: number; earnedRaw: string; receivedRaw: string; waitingRaw: string}[];
}

/** 로그인한 지갑의 적립 내역 — 계정 전체 · 토큰별. 못 읽으면 null */
export async function readEarnings(): Promise<EarningsResponse | null> {
  try {
    return await get<EarningsResponse>("/api/me/earnings");
  } catch {
    return null;
  }
}
