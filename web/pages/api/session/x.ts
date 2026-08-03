import type {NextApiRequest, NextApiResponse} from "next";
import {hasLinkCode} from "@/lib/core/xLink";
import {observeXPost, parseXPostId} from "@/lib/observe/x";
import {requireSession, writeSession} from "@/lib/server/session";

/**
 * X 계정 연결 — 서버가 확인한다.
 *
 * 전에는 브라우저가 `/api/observe`로 글을 읽고, 코드가 들어 있는지 **브라우저가**
 * 판정한 다음 저장소에 핸들을 적었다. 그러면 아무 핸들이나 적어 넣을 수 있고,
 * 그 핸들로 남의 게시물을 자기 성과라고 낼 수 있다.
 *
 * 여기서는 서버가 글을 읽고 코드를 확인한 다음, 그 결과를 서명된 세션에 넣는다.
 * 이후 지급 판정은 본문이 아니라 세션의 핸들을 쓴다 (`/api/payout`).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST만 허용됩니다"});
  }
  const session = requireSession(req, res);
  if (!session) return;

  const {url} = (req.body ?? {}) as {url?: unknown};
  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({error: "게시물 주소가 필요합니다"});
  }

  let postId: string;
  try {
    postId = parseXPostId(url);
  } catch (err) {
    return res.status(400).json({error: (err as Error).message});
  }

  const seen = await observeXPost(postId);
  if (seen.status === "deleted") return res.status(200).json({status: "deleted"});
  if (seen.status !== "ok") {
    return res.status(200).json({status: "unavailable", reason: seen.reason});
  }

  /* 코드는 이 크리에이터 id에서 나온 값이다 — 남의 연결용 글로는 통과하지 못한다 */
  if (!hasLinkCode(seen.observation.restored, session.id)) {
    return res.status(200).json({status: "no_code"});
  }

  const handle = seen.observation.authorHandle;
  writeSession(res, {...session, xHandle: handle});
  return res.status(200).json({status: "linked", handle});
}
