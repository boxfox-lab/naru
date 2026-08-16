import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {campaignFromChain} from "@/lib/chain/campaignMeta";
import {isAddress} from "@/lib/chain";
import {checkBrief} from "@/lib/core/brief";
import {observeXPost, parseXPostId} from "@/lib/observe/x";
import {readCampaignMetaFor, readChainCampaign, readUnitsClaimed} from "@/lib/chain/onchain";
import {attestorReady, payOnchain, revertCode} from "@/lib/server/attestor";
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
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;

  if (!attestorReady()) {
    /* 설정이 없으면 조용히 거절한다. 화면은 표본 정산으로 계속 간다 */
    return res.status(200).json({status: "disabled", code: "attestor_disabled"});
  }

  /* 돈이 갈 곳은 세션에 서명으로 묶인 주소뿐이다 */
  const recipient = session.address;
  if (!recipient || !isAddress(recipient)) {
    return res.status(400).json({error: "no payout address in session", code: "no_session_address"});
  }
  /* 서버가 확인한 X 계정. 없으면 "이 사람이 올렸다"를 말할 수 없어 지급하지 않는다 */
  const handle = session.xHandle;
  if (!handle) {
    return res.status(200).json({status: "no_x_link", code: "no_x_link"});
  }

  const {url, campaignId, termId, units} = (req.body ?? {}) as Body;

  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({error: "post url is required"});
  }
  /*
   * 숫자인지만 보면 부족하다. 이 둘은 그대로 `BigInt` 로 바뀌어 uint256 자리에
   * 들어간다 — 음수나 소수면 체인 호출이 터지고, 크리에이터에게는 번역할 수 없는
   * 원문 오류가 뜬다. 그건 서버가 걸렀어야 할 입력이다 (2026-08-07).
   */
  const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
  if (!isIndex(campaignId)) {
    return res.status(400).json({error: "campaignId must be a non-negative integer"});
  }
  if (!isIndex(termId)) {
    return res.status(400).json({error: "termId must be a non-negative integer"});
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
    return res.status(200).json({
      status: seen.status,
      code: seen.status === "deleted" ? "post_deleted" : undefined,
      reason: seen.status === "deleted" ? undefined : seen.reason,
    });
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
  if (!chain) return res.status(400).json({error: "no such campaign on chain"});

  const found = await readCampaignMetaFor(chain);
  if (!found) {
    return res.status(200).json({
      status: "no_brief",
      code: "brief_missing",
    });
  }
  if (!found.verified) {
    return res.status(200).json({
      status: "brief_mismatch",
      code: "brief_mismatch",
    });
  }

  const campaign = campaignFromChain(chain, found.meta);

  const checks = checkBrief(seen.observation.restored, campaign);
  const failed = checks.filter((c) => c.state === "fail");
  if (failed.length > 0) {
    return res.status(200).json({
      status: "rules_failed",
      checks: failed.map((c) => ({text: c.text, note: c.note})),
    });
  }

  /*
   * 1인당 상한을 **서버가 잰다.**
   *
   * 원래는 컨트랙트에 맡겼다. 그런데 `fund.ts` 가 그 자리(`maxUnitsPerInfluencer`)에
   * 캠페인 전체 상한을 써 넣고 있었다 — #3~#6 이 그렇게 예치됐고, 조건은 예치 뒤
   * 바꿀 수 없다. 그 캠페인들에서는 컨트랙트가 한 사람에게 예산 전액을 내준다
   * (#6 이면 게시물 하나로 600,000). 화면이 `1인 1건` 이라 말하는 그 약속을 지키는 게
   * 여기밖에 없다.
   *
   * 재사용 방지(`usedAttestation`)로는 못 막는다. 어테스테이션은 우리가 매번 새로
   * 발급하므로, 1건씩 나눠 부르면 컨트랙트 상한까지 계속 나간다. 그래서 **누적**으로 센다.
   */
  const term = campaign.terms[termId];
  if (!term) return res.status(400).json({error: "no such term in this campaign"});

  const claimed = await readUnitsClaimed(campaignId, termId, recipient as Address);
  if (claimed === null) {
    /*
     * 못 읽었다. 0으로 두면 이미 다 받은 사람에게 상한을 다시 열어 주는 것이라,
     * 지급하지 않고 멈춘다 — 관측 실패와 같은 취급이다(미달성으로 기록하지 않는다).
     */
    return res.status(200).json({status: "unavailable", code: "cap_unreadable"});
  }

  const room = Math.max(0, term.perPerson - claimed);
  if (room === 0) {
    return res.status(200).json({status: "cap_reached", code: "unit_cap_reached"});
  }

  /* 모양이 틀린 값은 1로 본다. 그 위에 남은 건수로 자른다 */
  const asked = Number.isSafeInteger(units) && (units as number) > 0 ? (units as number) : 1;
  const payUnits = Math.min(asked, room);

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
      /* 위에서 1인당 남은 건수로 잘랐다. 컨트랙트 상한은 그 뒤의 마지막 방어선이다 */
      units: payUnits,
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
    const message = (err as Error).message ?? "payout failed";
    /* 승인이 아직 체인에 없으면 오류가 아니라 "기다려야 하는 상태"다 */
    if (message.includes("PreApprovalMissing")) {
      return res.status(200).json({
        status: "awaiting_approval",
        code: "awaiting_approval",
      });
    }
    /* viem이 커스텀 에러 이름을 문장에 넣어 준다. 아는 이름이면 사람 말로 바꾼다 */
    /* 아는 이름이면 코드로 넘긴다. 모르면 원문 — 번역할 수 없는 문장이다 */
    return res.status(200).json({
      status: "failed",
      code: revertCode(message),
      reason: message.slice(0, 200),
    });
  }
}
