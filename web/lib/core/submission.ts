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
}
