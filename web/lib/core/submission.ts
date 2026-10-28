/**
 * 프로젝트 확인 미션 제출의 서명 문장.
 *
 * ⚠️ 색인 서버의 `submissionMessage`(`backend/src/module/submission/submission.message.ts`)와
 * **한 글자도 달라선 안 된다** — 다르면 모든 제출이 `bad_signature` 가 된다. 바꿀 때는 둘을 같이 바꾼다.
 */
export function submissionMessage(i: {campaignId: number; termId: number; url: string; note: string; issuedAt: number}): string {
  return ["NARU mission submission", `campaign: ${i.campaignId}`, `term: ${i.termId}`, `url: ${i.url}`, `note: ${i.note}`, `issued: ${i.issuedAt}`].join("\n");
}

export interface SubmissionRow {
  id: string;
  campaignId: number;
  termId: number;
  address: string;
  url: string;
  note: string;
  createdAt: number;
  /**
   * 대기 · 지급 · 넘김 (MISSION-GAPS.md C2). 지급은 색인 서버가 체인 적립 건수로 가른다 — 오래된 제출부터.
   * 옛 색인 서버는 이 칸을 안 준다 — 없으면 대기로 본다
   */
  status?: "pending" | "paid" | "rejected";
  /** 넘긴 이유 — 프로젝트가 적은 문장이라 번역하지 않는다 */
  reason?: string;
  /** 다시 낼 수 있나 */
  resubmit?: boolean;
}

/**
 * 넘김 서명 문장 — **프로젝트 지갑**이 서명한다. 색인 서버의 `decisionMessage`
 * (`backend/src/module/submission/submission.message.ts`)와 한 글자도 달라선 안 된다.
 */
export function decisionMessage(i: {id: string; status: "rejected" | "pending"; reason: string; resubmit: boolean; issuedAt: number}): string {
  return [
    "NARU submission decision",
    `submission: ${i.id}`,
    `status: ${i.status}`,
    `reason: ${i.reason}`,
    `resubmit: ${i.resubmit ? "yes" : "no"}`,
    `issued: ${i.issuedAt}`,
  ].join("\n");
}
