import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {b32ToString} from "@/lib/campaignMeta";
import {unverifiedGates} from "@/lib/credentials";
import {readChainCampaign} from "@/lib/onchain";
import {REVERT_HELP, attestorReady, joinOnchain} from "@/lib/server/attestor";
import {resolveCredential} from "@/lib/server/credentials";
import {requireSession} from "@/lib/server/session";

/**
 * 캠페인 참여를 온체인에 올린다.
 *
 * 전에는 `참여하기`를 눌러도 아무 일도 일어나지 않고, 지급할 때가 되어서야
 * `joinCampaign`이 나갔다 (TODO §2.3). 그래서 광고주가 "지금 몇 명이 잡았나"를
 * 체인에서 볼 수 없었다 — 참여자 수가 크리에이터 브라우저에만 있었다.
 *
 * 대가는 가스다. 참여만 하고 게시하지 않는 사람 몫도 우리가 낸다. 그 대신
 * 자리 수·마감이 컨트랙트에서 확인되는 값이 된다.
 *
 * 받는 주소는 본문에서 받지 않는다 — 세션에 서명으로 묶인 값을 쓴다
 * (`/api/session/address`). 남의 참여를 만들 수 없다.
 */

interface Body {
  campaignId?: unknown;
  credential?: {score?: number; followers?: number; category?: string; platform?: string};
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

  const {campaignId, credential} = (req.body ?? {}) as Body;
  if (typeof campaignId !== "number") {
    return res.status(400).json({error: "campaignId가 필요합니다"});
  }

  /*
   * 캠페인이 조건으로 거는 값은 **검증된 출처가 있어야만** 서명한다.
   *
   * 전에는 클라이언트가 보낸 팔로워 수를 그대로 어테스테이션에 넣었다. 컨트랙트
   * 검사는 통과하지만 그건 우리가 그 숫자를 서명해 줬기 때문이고, 아무도 확인한
   * 적이 없었다. 확인하지 않은 것을 확인했다고 선언하지 않는다 — 거절이 낫다.
   */
  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "체인에 없는 캠페인입니다"});

  const resolved = await resolveCredential(session, {
    score: credential?.score,
    followers: credential?.followers,
    category: credential?.category,
    platform: credential?.platform,
  });

  const missing = unverifiedGates(
    {
      minTemp: chain.eligibility.minScore / 10,
      minFollowers: chain.eligibility.minFollowers,
      category: b32ToString(chain.eligibility.category),
      platform: b32ToString(chain.eligibility.platform),
    },
    resolved.set,
  );
  if (missing.length > 0) {
    return res.status(200).json({
      status: "unverifiable",
      fields: missing.map((g) => g.label),
      reason: `${missing.map((g) => g.label).join("·")}를 확인할 수단이 없어 참여를 체인에 기록할 수 없습니다`,
    });
  }

  try {
    const result = await joinOnchain({
      campaignId,
      influencer: session.address as Address,
      credential: {
        score: resolved.set.score.value,
        followers: resolved.set.followers.value,
        category: resolved.set.category.value,
        platform: resolved.set.platform.value,
      },
      sourceHash: resolved.sourceHash,
    });
    if (result.skipped === "not_reputation") {
      return res.status(200).json({status: "skipped", reason: "이 캠페인은 참여 기록을 체인에 두지 않습니다"});
    }
    if (result.already) return res.status(200).json({status: "already"});
    return res.status(200).json({status: "joined", joinTx: result.joinTx});
  } catch (err) {
    const message = (err as Error).message ?? "참여에 실패했습니다";
    const known = Object.keys(REVERT_HELP).find((name) => message.includes(name));
    return res.status(200).json({status: "failed", reason: known ? REVERT_HELP[known] : message.slice(0, 200)});
  }
}
