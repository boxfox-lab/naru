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
 */
function normalize<T>(body: any): T {
  if (body && typeof body === "object" && !("status" in body) && "error" in body) {
    return {status: "error", reason: body.error, error: body.error} as T;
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
  postId: string;
  authorHandle: string;
  text: string;
  restored: string;
  createdAt: number | null;
  metrics: {like?: number; reply?: number};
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
  | {status: "unverifiable"; fields: GateField[]; code?: string}
  | {status: "disabled"; code?: string}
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
  | {status: "rules_failed"; checks: {text: string; note?: string}[]}
  | {status: "author_mismatch"; author: string}
  | {status: "awaiting_approval"; code?: string}
  | {status: "no_x_link"; code?: string}
  | {status: "no_brief"; code?: string}
  | {status: "brief_mismatch"; code?: string}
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

export interface SessionInfo {
  id: string;
  email: string;
  xHandle?: string;
  address?: string;
  /** 서버가 체인에서 읽은 팔로워 수. 참여 자격 판정에 쓴다 */
  followers?: number | null;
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

export type XLinkResponse =
  /** `onchain` 이 false면 확인은 됐지만 체인 기록이 안 됐다 (어테스터 설정 없음 등) */
  | {
      status: "linked";
      handle: string;
      followers: number | null;
      onchain: boolean;
      uid?: string;
      reason?: string;
    }
  | {status: "deleted" | "no_code"}
  /** 지갑을 먼저 묶어야 한다 — 신원 기록의 수신자가 그 주소다 */
  | {status: "no_wallet"; code?: string}
  | {status: "unavailable"; reason?: string}
  | {status: "error"; code?: string; reason?: string};

/** X 계정 연결 — 코드 확인을 서버가 한다 */
export function linkXAccount(url: string) {
  return post<XLinkResponse>("/api/session/x", {url});
}
