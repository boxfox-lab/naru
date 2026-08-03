import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {b32ToString} from "@/lib/campaignMeta";
import {readChainCampaign} from "@/lib/onchain";
import {unverifiedGates} from "@/lib/qualification";
import {REVERT_HELP, attestorReady, joinOnchain} from "@/lib/server/attestor";
import {resolveQualification} from "@/lib/server/qualification";
import {requireSession} from "@/lib/server/session";

/**
 * 캠페인 참여를 온체인에 올린다.
 *
 * 전에는 `참여하기`를 눌러도 아무 일도 일어나지 않고, 지급할 때가 되어서야
 * `joinCampaign`이 나갔다. 그래서 광고주가 "지금 몇 명이 잡았나"를 체인에서 볼 수
 * 없었다 — 참여자 수가 크리에이터 브라우저에만 있었다.
 *
 * ⚠️ **요청 본문에 자격 값이 없다.** 받을 주소는 세션에서, 팔로워·플랫폼은 서버가
 * 직접 읽는다 (`lib/server/qualification.ts`). 전에는 본문의 `credential` 을 그대로
 * 어테스테이션에 서명해서, 팔로워를 999,999 로 적어 보내면 통과했다.
 *
 * 캠페인이 조건으로 거는 값을 서버가 확인하지 못하면 참여를 거절한다 — 확인하지
 * 않은 것을 확인했다고 선언하지 않는다.
 */

interface Body {
  campaignId?: unknown;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST만 허용됩니다"});
  }
  const session = requireSession(req, res);
  if (!session) return;

  if (!attestorReady()) {
    /* 설정이 없으면 화면 참여만 한다. 거짓 트랜잭션을 만들지 않는다 */
    return res.status(200).json({status: "disabled", reason: "어테스터 설정이 없습니다"});
  }
  if (!session.address) {
    return res.status(400).json({error: "받을 주소가 세션에 없습니다"});
  }

  const {campaignId} = (req.body ?? {}) as Body;
  if (typeof campaignId !== "number") {
    return res.status(400).json({error: "campaignId가 필요합니다"});
  }

  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "체인에 없는 캠페인입니다"});

  const q = await resolveQualification(session);

  const missing = unverifiedGates(
    {
      minTemp: chain.eligibility.minScore / 10,
      minFollowers: chain.eligibility.minFollowers,
      category: b32ToString(chain.eligibility.category),
      platform: b32ToString(chain.eligibility.platform),
    },
    q.set,
  );
  if (missing.length > 0) {
    return res.status(200).json({
      status: "unverifiable",
      fields: missing.map((g) => g.label),
      /* 무엇을 해야 하는지 적는다. "확인할 수 없다"만 쓰면 크리에이터가 할 게 없다 */
      reason: missing.some((g) => g.field === "platform" || g.field === "followers")
        ? "내 기록에서 지갑을 연결하고 X 계정을 인증해 주세요. 인증되면 팔로워도 같이 확인됩니다."
        : `${missing.map((g) => g.label).join("·")}는 지금 확인할 방법이 없어서, 이 광고에는 참여를 기록할 수 없습니다.`,
    });
  }

  try {
    const result = await joinOnchain({
      campaignId,
      influencer: session.address as Address,
      credential: {
        score: q.set.score.value,
        followers: q.set.followers.value,
        category: q.set.category.value,
        platform: q.set.platform.value,
      },
      sourceHash: q.sourceHash,
    });
    if (result.skipped === "not_reputation") {
      return res.status(200).json({status: "skipped", reason: "이 캠페인은 참여 기록을 체인에 두지 않습니다"});
    }
    if (result.already) return res.status(200).json({status: "already"});
    return res.status(200).json({
      status: "joined",
      joinTx: result.joinTx,
      /* 화면이 "팔로워 N명으로 확인됐어요" 를 쓸 수 있게 돌려준다 */
      followers: q.set.followers.source === "platform_api" ? q.set.followers.value : null,
    });
  } catch (err) {
    const message = (err as Error).message ?? "참여에 실패했습니다";
    const known = Object.keys(REVERT_HELP).find((name) => message.includes(name));
    return res.status(200).json({status: "failed", reason: known ? REVERT_HELP[known] : message.slice(0, 200)});
  }
}
