import type {NextApiRequest, NextApiResponse} from "next";
import {isAddress} from "@/lib/chain";
import {observeXPost, parseXPostId} from "@/lib/observe/x";
import {REVERT_HELP, attestorReady, payOnchain} from "@/lib/server/attestor";

/**
 * 게시물이 확인되면 온체인으로 지급한다.
 *
 * 흐름: 주소를 **여기서 다시 관측**한다 → 성과 어테스테이션 발급 → `pay()`.
 * 클라이언트가 보낸 관측 결과를 믿지 않는다. 돈이 나가는 판정이라 근거는
 * 서버가 직접 만든 것이어야 한다.
 *
 * ⚠️ 아직 세션 인증이 없다. 지금은 캠페인 예산과 컨트랙트의 1인 상한이 유일한
 * 방어선이다 (다른 캠페인 돈은 못 건드리고, 같은 사람에게 두 번 못 준다).
 * 로그인 세션이 생기면 그때 이 라우트도 세션으로 막아야 한다.
 */

interface Body {
  url?: unknown;
  campaignId?: unknown;
  termId?: unknown;
  recipient?: unknown;
  units?: unknown;
  credential?: {score?: number; followers?: number; category?: string; platform?: string};
  /** 연결된 X 계정. 있으면 작성자가 같은지 서버에서도 본다 */
  handle?: unknown;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST만 허용됩니다"});
  }
  if (!attestorReady()) {
    /* 설정이 없으면 조용히 거절한다. 화면은 데모 정산으로 계속 간다 */
    return res.status(200).json({status: "disabled", reason: "어테스터 설정이 없습니다"});
  }

  const {url, campaignId, termId, recipient, units, credential, handle} = (req.body ?? {}) as Body;

  if (typeof url !== "string" || typeof recipient !== "string" || !isAddress(recipient)) {
    return res.status(400).json({error: "url과 recipient(0x…)가 필요합니다"});
  }
  if (typeof campaignId !== "number" || typeof termId !== "number") {
    return res.status(400).json({error: "campaignId·termId가 필요합니다"});
  }

  let postId: string;
  try {
    postId = parseXPostId(url);
  } catch (err) {
    return res.status(400).json({error: (err as Error).message});
  }

  const seen = await observeXPost(postId);
  if (seen.status !== "ok") {
    /* 관측이 안 되면 지급하지 않는다. 미달성으로 기록하지도 않는다 (RULES.md §3.2) */
    return res.status(200).json({status: seen.status, reason: seen.status === "deleted" ? "게시물이 없습니다" : seen.reason});
  }
  if (typeof handle === "string" && handle && seen.observation.authorHandle.toLowerCase() !== handle.replace(/^@/, "").toLowerCase()) {
    return res.status(200).json({status: "author_mismatch", author: seen.observation.authorHandle});
  }

  try {
    const result = await payOnchain({
      campaignId,
      termId,
      recipient: recipient as `0x${string}`,
      units: typeof units === "number" && units > 0 ? units : 1,
      snapshotHash: seen.observation.snapshotHash as `0x${string}`,
      postId: seen.observation.postId,
      observedAt: seen.observation.fetchedAt,
      credential: {
        score: credential?.score ?? 36.5,
        followers: credential?.followers ?? 0,
        category: credential?.category ?? "",
        platform: credential?.platform ?? "X",
      },
    });
    return res.status(200).json({status: "paid", ...result});
  } catch (err) {
    const message = (err as Error).message ?? "지급에 실패했습니다";
    /* viem이 커스텀 에러 이름을 문장에 넣어 준다. 아는 이름이면 사람 말로 바꾼다 */
    const known = Object.keys(REVERT_HELP).find((name) => message.includes(name));
    return res.status(200).json({status: "failed", reason: known ? REVERT_HELP[known] : message.slice(0, 200)});
  }
}
