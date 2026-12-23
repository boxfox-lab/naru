import type {NextApiRequest, NextApiResponse} from "next";

/**
 * 프로젝트 확인 미션의 제출 — 색인 서버(`backend` `/v1/submissions`)로 그대로 넘긴다.
 *
 * - `POST`: 참여자 지갑이 서명한 제출. **서명은 색인 서버가 직접 확인한다** — web 과 색인 서버 사이에
 *   공유 비밀이 없어서, 우리가 "이 사람이 냈다" 고 말해 주는 길을 두지 않는다
 * - `POST ?decide=1`: 프로젝트가 넘긴다(사유 · 다시 낼 수 있나) — 프로젝트 지갑 서명 (MISSION-GAPS.md C2)
 * - `GET ?campaign=&term=`: 제출 목록. 공개다 — 제출물은 대개 이미 공개된 글 · 링크다. 최근 순 200건씩이라 `&offset=` 으로 이어 읽는다
 *
 * 서명 문장은 색인 서버와 **한 글자도 달라선 안 된다** (`submissionMessage` · `backend/src/module/submission/submission.message.ts`).
 */
const BASE = (process.env.INDEXER_URL ?? "").trim().replace(/\/+$/, "");

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!BASE) return res.status(200).json({ok: false, code: "submissions_disabled"});
  if (req.method === "GET") {
    const q = new URLSearchParams();
    for (const k of ["campaign", "term", "address", "offset"]) {
      const v = req.query[k];
      if (typeof v === "string" && v) q.set(k, v);
    }
    const r = await fetch(`${BASE}/v1/submissions?${q}`, {signal: AbortSignal.timeout(10_000)}).catch(() => null);
    if (!r) return res.status(200).json({ok: false, code: "submissions_unreadable"});
    return res.status(r.status).json(await r.json().catch(() => ({ok: false, code: "submissions_unreadable"})));
  }
  if (req.method === "POST") {
    /* `?decide=1` — 프로젝트의 넘김 · 되돌림. 서명(프로젝트 지갑)은 색인 서버가 확인한다 (C2) */
    const path = req.query.decide === "1" ? "/v1/submissions/decide" : "/v1/submissions";
    const r = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify(req.body ?? {}),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!r) return res.status(200).json({ok: false, code: "submissions_unreadable"});
    /* 색인 서버의 400 · 429 는 화면이 코드로 문장을 만든다 — 상태 코드 대신 본문을 본다 */
    return res.status(200).json(await r.json().catch(() => ({ok: false, code: "submissions_unreadable"})));
  }
  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({error: "GET or POST"});
}
