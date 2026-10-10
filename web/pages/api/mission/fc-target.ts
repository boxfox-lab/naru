import type {NextApiRequest, NextApiResponse} from "next";
import {farcasterAdapter, resolveFid} from "@/lib/observe/farcaster";
import {requireSession} from "@/lib/server/session";

/**
 * Farcaster 미션의 대상 풀기 — 미션을 만들 때. `{user}` → fid, `{cast}`(캐스트 주소) → 작성자 fid + 전체 해시.
 * 사람은 이름 · 주소를 알고, 판정은 fid · 해시로 한다. 미션에는 푼 값만 실린다.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  if (!requireSession(req, res)) return;
  const {user, cast} = (req.body ?? {}) as {user?: unknown; cast?: unknown};
  if (typeof user === "string" && user.trim()) {
    const name = user.trim().replace(/^@/, "").toLowerCase();
    const r = await resolveFid(name);
    if (r.status === "ok") return res.status(200).json({status: "ok", fid: r.fid});
    return res.status(200).json({status: r.status, code: r.status === "missing" ? "fc_target_missing" : "fc_unreadable"});
  }
  if (typeof cast === "string" && cast.trim()) {
    const ref = farcasterAdapter.parseRef(cast.trim());
    if (!ref.ok) return res.status(200).json({status: "invalid", code: "fc_target_missing"});
    const seen = await farcasterAdapter.observePost(ref.ref);
    if (seen.status !== "ok") return res.status(200).json({status: seen.status, code: seen.status === "deleted" ? "fc_target_missing" : "fc_unreadable"});
    return res.status(200).json({status: "ok", fid: Number(seen.observation.authorId), cast: seen.observation.postId.toLowerCase()});
  }
  return res.status(400).json({error: "user or cast is required"});
}
