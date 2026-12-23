/**
 * 제출 서명 문안 · 입력 검사. Nest 도 DB 도 안 딸려 오게 따로 둔다 — web 이 같은 문안을 만들어
 * 서명하므로, 한 글자라도 다르면 모든 제출이 `bad_signature` 가 된다. 바꿀 때는 web 과 같이 바꾼다.
 */

export const URL_MAX = 300;
export const NOTE_MAX = 500;
/** 서명 시각과 서버 시각의 허용 차이(초). 훔친 서명을 나중에 다시 내는 창을 좁힌다 */
export const ISSUED_SKEW_SEC = 600;

export type SubmissionErrorCode =
  | "bad_input"
  | "bad_url"
  | "bad_note"
  | "stale"
  | "bad_signature"
  | "no_campaign"
  | "no_term"
  | "too_many"
  | "rate_limited"
  | "no_submission"
  | "bad_reason";

export interface SubmissionInput {
  campaignId: number;
  termId: number;
  url: string;
  note: string;
  /** 소문자 */
  address: `0x${string}`;
  issuedAt: number;
  signature: `0x${string}`;
}

export type Parsed<T> = {ok: true; value: T} | {ok: false; code: SubmissionErrorCode};

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const HEX_RE = /^0x[0-9a-fA-F]+$/;
/*
 * 공백 · 제어 문자를 막는다. `new URL` 은 줄바꿈을 조용히 지우고 통과시키는데, 줄바꿈이 든 url 은
 * 서명 문안의 줄을 위조할 수 있다 (`url: …\nnote: …`).
 */
const UNSAFE_URL_CHAR_RE = /[\s\u0000-\u001f\u007f]/;

export function submissionMessage(i: Pick<SubmissionInput, "campaignId" | "termId" | "url" | "note" | "issuedAt">): string {
  return [
    "NARU mission submission",
    `campaign: ${i.campaignId}`,
    `term: ${i.termId}`,
    `url: ${i.url}`,
    `note: ${i.note}`,
    `issued: ${i.issuedAt}`,
  ].join("\n");
}

export const isId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function isSafeHttpsUrl(url: string): boolean {
  if (url.length > URL_MAX || !url.startsWith("https://") || UNSAFE_URL_CHAR_RE.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * 몸통을 검사한다. 서명 · DB 는 보지 않는다. 검사 순서가 곧 오류 코드의 우선순위다.
 * `nowSec` 를 받는 건 테스트가 시계를 고정하게 하려는 것이다.
 */
export function parseSubmission(body: unknown, nowSec: number): Parsed<SubmissionInput> {
  if (typeof body !== "object" || body === null) return {ok: false, code: "bad_input"};
  const b = body as Record<string, unknown>;
  if (!isId(b.campaignId) || !isId(b.termId)) return {ok: false, code: "bad_input"};
  if (typeof b.address !== "string" || !ADDRESS_RE.test(b.address)) return {ok: false, code: "bad_input"};
  if (typeof b.signature !== "string" || !HEX_RE.test(b.signature)) return {ok: false, code: "bad_input"};
  if (typeof b.issuedAt !== "number" || !Number.isSafeInteger(b.issuedAt)) return {ok: false, code: "bad_input"};
  if (typeof b.url !== "string" || !isSafeHttpsUrl(b.url)) return {ok: false, code: "bad_url"};
  /* note 는 빠져도 된다. 서명 문안에서는 빈 문자열이다 */
  if (b.note !== undefined && b.note !== null && typeof b.note !== "string") return {ok: false, code: "bad_note"};
  const note = typeof b.note === "string" ? b.note : "";
  if (note.length > NOTE_MAX) return {ok: false, code: "bad_note"};
  if (Math.abs(nowSec - b.issuedAt) > ISSUED_SKEW_SEC) return {ok: false, code: "stale"};
  return {
    ok: true,
    value: {
      campaignId: b.campaignId,
      termId: b.termId,
      url: b.url,
      note,
      address: b.address.toLowerCase() as `0x${string}`,
      issuedAt: b.issuedAt,
      signature: b.signature as `0x${string}`,
    },
  };
}

export interface SubmissionFilter {
  campaignId: number;
  termId?: number;
  address?: string;
  /** 건너뛸 건수 — 목록은 최근 순으로 한 번에 LIST_LIMIT 건이라, 더 오래된 제출은 이 값으로 이어 읽는다. 없으면 0 */
  offset?: number;
}

/** `offset` 상한 — 터무니없는 값으로 DB 를 오래 붙잡지 못하게 */
export const OFFSET_MAX = 100_000;

/** GET 질의. 질의 문자열은 전부 문자열로 온다 */
export function parseFilter(q: Record<string, unknown>): Parsed<SubmissionFilter> {
  const toId = (v: unknown): number | null => {
    if (typeof v !== "string" || !/^\d+$/.test(v)) return null;
    const n = Number(v);
    return isId(n) ? n : null;
  };
  const campaignId = toId(q.campaign);
  if (campaignId === null) return {ok: false, code: "bad_input"};
  const filter: SubmissionFilter = {campaignId};
  if (q.term !== undefined) {
    const termId = toId(q.term);
    if (termId === null) return {ok: false, code: "bad_input"};
    filter.termId = termId;
  }
  if (q.address !== undefined) {
    if (typeof q.address !== "string" || !ADDRESS_RE.test(q.address)) return {ok: false, code: "bad_input"};
    filter.address = q.address.toLowerCase();
  }
  if (q.offset !== undefined) {
    if (typeof q.offset !== "string" || !/^\d{1,6}$/.test(q.offset)) return {ok: false, code: "bad_input"};
    const offset = Number(q.offset);
    if (offset > OFFSET_MAX) return {ok: false, code: "bad_input"};
    filter.offset = offset;
  }
  return {ok: true, value: filter};
}

/* ───────────── 프로젝트의 판정 (MISSION-GAPS.md C2) ───────────── */

export const REASON_MAX = 300;
export type DecisionStatus = "rejected" | "pending";

export interface DecisionInput {
  id: string;
  status: DecisionStatus;
  reason: string;
  resubmit: boolean;
  issuedAt: number;
  signature: `0x${string}`;
}

/**
 * 넘김 서명 문안. **프로젝트 지갑**(캠페인을 예치한 지갑)이 서명한다 — web 과 나눠 가진 비밀이 없으니
 * 누가 넘겼는지는 서명으로만 믿는다 (제출과 같은 이유). web 의 `lib/core/submission.ts` 와 한 글자도 달라선 안 된다.
 */
export function decisionMessage(i: Pick<DecisionInput, "id" | "status" | "reason" | "resubmit" | "issuedAt">): string {
  return [
    "NARU submission decision",
    `submission: ${i.id}`,
    `status: ${i.status}`,
    `reason: ${i.reason}`,
    `resubmit: ${i.resubmit ? "yes" : "no"}`,
    `issued: ${i.issuedAt}`,
  ].join("\n");
}

export function parseDecision(body: unknown, nowSec: number): Parsed<DecisionInput> {
  if (typeof body !== "object" || body === null) return {ok: false, code: "bad_input"};
  const b = body as Record<string, unknown>;
  if (typeof b.id !== "string" || !/^\d{1,18}$/.test(b.id)) return {ok: false, code: "bad_input"};
  if (b.status !== "rejected" && b.status !== "pending") return {ok: false, code: "bad_input"};
  if (typeof b.resubmit !== "boolean") return {ok: false, code: "bad_input"};
  if (typeof b.signature !== "string" || !HEX_RE.test(b.signature)) return {ok: false, code: "bad_input"};
  if (typeof b.issuedAt !== "number" || !Number.isSafeInteger(b.issuedAt)) return {ok: false, code: "bad_input"};
  const reason = typeof b.reason === "string" ? b.reason : "";
  /* 줄바꿈은 서명 문안의 줄을 위조한다 — 한 줄만 받는다 */
  if (reason.length > REASON_MAX || /[\u0000-\u001f\u007f]/.test(reason)) return {ok: false, code: "bad_reason"};
  if (b.status === "rejected" && !reason.trim()) return {ok: false, code: "bad_reason"};
  if (Math.abs(nowSec - b.issuedAt) > ISSUED_SKEW_SEC) return {ok: false, code: "stale"};
  return {ok: true, value: {id: b.id, status: b.status, reason, resubmit: b.resubmit, issuedAt: b.issuedAt, signature: b.signature as `0x${string}`}};
}
