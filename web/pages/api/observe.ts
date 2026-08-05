import type {NextApiRequest, NextApiResponse} from "next";
import {observeXPost, parseXPostId} from "@/lib/observe/x";

/**
 * 게시물 관측 — "정말 올라갔는가"를 우리가 직접 확인한다.
 *
 * 여기까지가 서버가 하는 일이다. **규칙 판정은 하지 않는다.**
 * 브리프 규칙은 캠페인마다 다르고, 지금 캠페인은 브라우저 저장소에 있다.
 * 관측한 본문을 그대로 돌려주면 화면이 초안 검수에 쓰던 `checkBrief`를 그대로
 * 다시 돌린다 — 사전 검수와 사후 검수가 같은 함수를 써야 "사전엔 통과였는데
 * 사후엔 실패"가 안 생긴다 (attestor/README.md).
 *
 * ⚠️ 이 판정은 화면용이다. 돈을 움직이는 판정은 어테스터가 서명한 어테스테이션이고,
 * 그건 `attestor/`가 한다. 여기서 내는 결과로 온체인 지급이 일어나지는 않는다.
 */

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }

  const {url} = (req.body ?? {}) as {url?: unknown};
  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({error: "post url is required"});
  }

  let postId: string;
  try {
    postId = parseXPostId(url);
  } catch (err) {
    /* 주소 자체가 틀린 건 관측 실패가 아니다. 고쳐서 다시 넣으면 된다 */
    return res.status(400).json({error: (err as Error).message});
  }

  const result = await observeXPost(postId);

  if (result.status === "deleted") {
    return res.status(200).json({status: "deleted", postId: result.postId});
  }
  if (result.status === "unavailable") {
    /*
     * 200으로 돌려준다. 관측 실패는 오류가 아니라 "지금은 모른다"이고,
     * 화면은 이걸 미달성이 아니라 보류로 다뤄야 한다 (RULES.md §3.2).
     */
    return res.status(200).json({status: "unavailable", reason: result.reason});
  }

  return res.status(200).json({status: "ok", observation: result.observation});
}
