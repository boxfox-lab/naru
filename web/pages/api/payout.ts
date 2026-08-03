import type {NextApiRequest, NextApiResponse} from "next";
import {campaignFromChain} from "@/lib/campaignMeta";
import {isAddress} from "@/lib/chain";
import {checkBrief} from "@/lib/demo/brief";
import {observeXPost, parseXPostId} from "@/lib/observe/x";
import {readCampaignMetaFor, readChainCampaign} from "@/lib/onchain";
import {REVERT_HELP, attestorReady, payOnchain} from "@/lib/server/attestor";
import {resolveQualification} from "@/lib/server/qualification";
import {requireSession} from "@/lib/server/session";

/**
 * 게시물이 확인되면 온체인으로 지급한다.
 *
 * 흐름: 주소를 **여기서 다시 관측**한다 → 성과 어테스테이션 발급 → `pay()`.
 * 클라이언트가 보낸 관측 결과를 믿지 않는다. 돈이 나가는 판정이라 근거는
 * 서버가 직접 만든 것이어야 한다.
 *
 * 같은 이유로 **받는 주소와 X 계정도 본문에서 받지 않는다.** 둘 다 세션에서
 * 꺼낸다 — 서버가 서명으로 확인한 주소(`/api/session/address`)와 서버가 코드
 * 게시를 확인한 핸들(`/api/session/x`)이다. 전에는 본문에서 받아서, 주소와
 * 캠페인 번호만 알면 남의 게시물로 자기 지갑에 지급을 유발할 수 있었다.
 *
 * ⚠️ 로그인 자체는 아직 이메일 한 줄이다. 그래서 이 라우트가 막는 것은 지급을
 * 가로채는 것이고, 남으로 로그인하는 것은 못 막는다 (`lib/server/session.ts`).
 */

interface Body {
  url?: unknown;
  campaignId?: unknown;
  termId?: unknown;
  units?: unknown;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST만 허용됩니다"});
  }
  const session = requireSession(req, res);
  if (!session) return;

  if (!attestorReady()) {
    /* 설정이 없으면 조용히 거절한다. 화면은 데모 정산으로 계속 간다 */
    return res.status(200).json({status: "disabled", reason: "어테스터 설정이 없습니다"});
  }

  /* 돈이 갈 곳은 세션에 서명으로 묶인 주소뿐이다 */
  const recipient = session.address;
  if (!recipient || !isAddress(recipient)) {
    return res.status(400).json({error: "받을 주소가 세션에 없습니다"});
  }
  /* 서버가 확인한 X 계정. 없으면 "이 사람이 올렸다"를 말할 수 없어 지급하지 않는다 */
  const handle = session.xHandle;
  if (!handle) {
    return res.status(200).json({status: "no_x_link", reason: "X 계정 연결이 확인되지 않았습니다"});
  }

  const {url, campaignId, termId, units} = (req.body ?? {}) as Body;

  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({error: "게시물 주소가 필요합니다"});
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
  /* 세션에 묶인 계정이 올린 글이어야 한다. 남의 글로는 통과하지 못한다 */
  if (seen.observation.authorHandle.toLowerCase() !== handle.replace(/^@/, "").toLowerCase()) {
    return res.status(200).json({status: "author_mismatch", author: seen.observation.authorHandle});
  }

  /*
   * 브리프 규칙을 서버가 직접 판정한다.
   *
   * 전에는 브라우저가 `checkBrief`를 돌려 통과했을 때만 이 라우트를 불렀다.
   * 라우트를 직접 부르면 그 판정을 건너뛸 수 있었다 — 규칙을 어긴 글로도 돈이 나갔다.
   *
   * 규칙은 체인에서 가져온다(광고주가 낸 메타 어테스테이션). 그리고 그 규칙의 해시가
   * 예치할 때 컨트랙트에 고정된 `rulesHash`와 같은지 본다. 다르면 판정하지 않는다 —
   * "나중에 규칙을 바꿔 지급을 거부할 수 없다"가 이 대조로 성립한다.
   */
  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "체인에 없는 캠페인입니다"});

  const found = await readCampaignMetaFor(chain);
  if (!found) {
    return res.status(200).json({
      status: "no_brief",
      reason: "이 캠페인의 요청사항이 체인에 없어 규칙을 확인할 수 없습니다",
    });
  }
  if (!found.verified) {
    return res.status(200).json({
      status: "brief_mismatch",
      reason: "체인에 공개된 요청사항이 예치할 때 고정된 해시와 다릅니다",
    });
  }

  const checks = checkBrief(seen.observation.restored, campaignFromChain(chain, found.meta));
  const failed = checks.filter((c) => c.state === "fail");
  if (failed.length > 0) {
    return res.status(200).json({
      status: "rules_failed",
      checks: failed.map((c) => ({text: c.text, note: c.note})),
    });
  }

  /*
   * 자격도 서버가 만든다. 여기서 필요한 이유는 `payOnchain` 이 참여가 없으면 그 자리에서
   * 올리기 때문이다 (참여 때 실패했거나 예전 방식으로 참여한 사람을 막지 않으려고).
   * 본문에서 받지 않는다 — 받으면 팔로워를 적어 보내 조건을 우회할 수 있다.
   */
  const q = await resolveQualification(session);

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
        score: q.set.score.value,
        followers: q.set.followers.value,
        category: q.set.category.value,
        platform: q.set.platform.value,
      },
      sourceHash: q.sourceHash,
    });
    return res.status(200).json({status: "paid", ...result});
  } catch (err) {
    const message = (err as Error).message ?? "지급에 실패했습니다";
    /* 승인이 아직 체인에 없으면 오류가 아니라 "기다려야 하는 상태"다 */
    if (message.includes("PreApprovalMissing")) {
      return res.status(200).json({
        status: "awaiting_approval",
        reason: "광고주 승인이 아직 체인에 기록되지 않았습니다. 승인 후 다시 시도해 주세요.",
      });
    }
    /* viem이 커스텀 에러 이름을 문장에 넣어 준다. 아는 이름이면 사람 말로 바꾼다 */
    const known = Object.keys(REVERT_HELP).find((name) => message.includes(name));
    return res.status(200).json({status: "failed", reason: known ? REVERT_HELP[known] : message.slice(0, 200)});
  }
}
