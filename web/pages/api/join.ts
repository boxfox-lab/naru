import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {REVERT_HELP, attestorReady, joinOnchain} from "@/lib/server/attestor";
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

  try {
    const result = await joinOnchain({
      campaignId,
      influencer: session.address as Address,
      credential: {
        score: credential?.score ?? 36.5,
        followers: credential?.followers ?? 0,
        category: credential?.category ?? "",
        platform: credential?.platform ?? "X",
      },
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
