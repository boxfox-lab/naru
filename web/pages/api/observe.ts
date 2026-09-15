import type {NextApiRequest, NextApiResponse} from "next";
import {routePostUrl} from "@/lib/observe";
import {requireSession} from "@/lib/server/session";
import {allow, clientKey} from "@/lib/server/rateLimit";

/**
 * 게시물 관측 — "정말 올라갔는가"를 우리가 직접 확인한다.
 *
 * 매체는 주소의 호스트에서 고른다 (`routePostUrl`). 본문 필드로 받지 않는다.
 *
 * 여기까지가 서버가 하는 일이다. **규칙 판정은 하지 않는다.**
 * 브리프 규칙은 캠페인마다 다르고, 지금 캠페인은 브라우저 저장소에 있다.
 * 관측한 본문을 그대로 돌려주면 화면이 초안 검수에 쓰던 `checkBrief`를 그대로
 * 다시 돌린다 — 사전 검수와 사후 검수가 같은 함수를 써야 "사전엔 통과였는데
 * 사후엔 실패"가 안 생긴다 (attestor/README.md).
 *
 * ⚠️ 이 판정은 화면용이다. 돈을 움직이는 판정은 어테스터가 서명한 어테스테이션이고,
 * 그건 `attestor/`가 한다. 여기서 내는 결과로 온체인 지급이 일어나지는 않는다.
 *
 * ⚠️ **세션과 호출 상한이 있다.** 요청 하나가 우리 배포 호스트의 IP 로 매체에 나가는
 * 요청이 되고(`retryObserve` 가 최대 3회), 그 IP 는 `/api/payout` 이 지급 전에 다시
 * 관측할 때 쓰는 IP 와 같다. 열어 두면 아무나 임의의 글번호로 이 라우트를 두드려
 * 그 IP 를 매체에서 막히게 만들 수 있고, 그러면 정상 게시물의 지급이 통째로
 * `unavailable` 로 멎는다 — 글은 올라가 있는데 대금이 안 나가는 상태다. TikTok 이
 * 특히 그렇다 (`lib/observe/tiktok.ts` 머리말).
 */

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }

  /* 게시물 제출은 로그인한 크리에이터만 한다. 여는 순간 아웃바운드 요청기가 된다 */
  const session = requireSession(req, res);
  if (!session) return;

  /*
   * 세션 하나가 무한정 두드리는 것도 막는다. 사람이 글 주소를 넣는 속도로는 닿지
   * 않는 상한이다 — 관측이 실패해 다시 넣는 경우까지 감안한 값이다.
   *
   * ⚠️ **세션과 IP 를 같이 센다.** 세션만 세면 로그인을 다시 해서 통을 비울 수 있다
   * (지갑 서명 한 번이면 새 세션이다). 우리가 지키려는 건 세션이 아니라 매체에서
   * 막히면 안 되는 **우리 IP** 라서, 그쪽에도 상한이 있어야 한다.
   */
  for (const [name, key, limit] of [
    ["session", `observe:s:${session.id}`, 20],
    ["ip", `observe:i:${clientKey(req)}`, 60],
  ] as const) {
    const gate = allow(key, limit, 60_000);
    if (!gate.ok) {
      res.setHeader("Retry-After", String(gate.retryAfter));
      return res.status(429).json({error: `too many observations (${name})`, code: "rate_limited"});
    }
  }

  const {url} = (req.body ?? {}) as {url?: unknown};
  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({error: "post url is required"});
  }

  const routed = routePostUrl(url);
  if (!routed.ok) {
    /*
     * 주소 자체가 틀린 건 관측 실패가 아니다. 고쳐서 다시 넣으면 된다.
     * 문장이 아니라 **코드**를 돌려준다 — 서버는 보는 사람의 언어를 모른다.
     */
    return res.status(400).json({error: "could not read that link", code: routed.code});
  }

  const result = await routed.adapter.observePost(routed.ref);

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
