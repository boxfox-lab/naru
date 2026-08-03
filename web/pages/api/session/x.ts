import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {observeXPost, parseXPostId} from "@/lib/observe/x";
import {observeXProfile} from "@/lib/observe/xProfile";
import {identityReady, issueIdentity} from "@/lib/server/identity";
import {requireSession, writeSession} from "@/lib/server/session";
import {hasLinkCode} from "@/lib/xLink";

/**
 * X 계정 인증 — 서버가 확인하고 **체인에 남긴다.**
 *
 * 흐름:
 *   1. 우리가 준 코드가 그 계정에 올라와 있는지 서버가 읽어 확인한다
 *      (그 계정에 글을 쓸 수 있는 사람만 올릴 수 있다 = 소유 증명)
 *   2. 같은 자리에서 그 계정의 팔로워 수를 읽는다
 *   3. 둘을 묶어 EAS 어테스테이션으로 발급한다 (수신자 = 크리에이터 주소)
 *
 * ⚠️ 3번이 이번에 추가됐다. 전에는 확인 결과를 서명된 쿠키에만 넣어서, 세션이
 * 만료되면 연결이 사라졌다 — 그런데 화면은 로컬 저장소를 보고 "연결됨" 을 계속
 * 띄웠고, 정산에서 원인 모르게 막혔다. 체인에 있으면 주소만으로 되찾는다.
 *
 * 코드는 **주소**에서 나온다. 지갑이 신원이므로 크리에이터 id 가 아니라 주소로
 * 묶어야 세션이 바뀌어도 같은 코드가 된다.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST만 허용됩니다"});
  }
  const session = requireSession(req, res);
  if (!session) return;

  /* 지갑을 먼저 묶어야 한다. 신원 기록의 수신자가 그 주소다 */
  if (!session.address) {
    return res.status(200).json({
      status: "no_wallet",
      reason: "대금 받을 지갑을 먼저 연결해 주세요. 그 주소로 계정 인증을 묶습니다.",
    });
  }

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

  /*
   * 코드는 이 주소에서 나온 값이다 — 남의 연결용 글로는 통과하지 못한다.
   *
   * ⚠️ **게시된 원문(`text`)에서 찾는다. `restored`가 아니다.** `restored`는 t.co를
   * 원본 링크로 펼친 본문이라, 남의 글에 걸린 링크가 펼쳐지면서 코드 문자열이
   * 들어올 수 있다 — 그러면 그 글을 낸 사람이 그 계정의 주인이 아닌데도 통과한다.
   * 코드는 사람이 본문에 적는 값이므로 원문에 있어야 맞다.
   */
  if (!hasLinkCode(seen.observation.text, session.address)) {
    return res.status(200).json({status: "no_code"});
  }

  const handle = seen.observation.authorHandle;

  /* 같은 자리에서 팔로워를 읽는다. 크리에이터가 입력하는 값이 아니다 */
  const profile = await observeXProfile(handle);
  const followers = profile.status === "ok" ? profile.profile.followers : null;

  /* 쿠키에도 넣어 둔다 — 매 요청마다 체인을 읽지 않게 하는 캐시일 뿐이다 */
  writeSession(res, {...session, xHandle: handle});

  if (!identityReady()) {
    /* 어테스터 설정이 없으면 체인에 못 남긴다. 있는 척하지 않는다 */
    return res.status(200).json({status: "linked", handle, followers, onchain: false});
  }

  try {
    const uid = await issueIdentity({
      address: session.address as Address,
      platform: "X",
      handle,
      followers: followers ?? 0,
      /* 근거는 프로필 관측 원문. 못 읽었으면 코드 게시물 관측 원문 */
      sourceHash: (profile.status === "ok"
        ? profile.profile.snapshotHash
        : seen.observation.snapshotHash) as `0x${string}`,
    });
    return res.status(200).json({status: "linked", handle, followers, onchain: true, uid});
  } catch (err) {
    /* 확인은 끝났다. 체인 기록만 실패한 것이라 연결 자체를 되돌리지 않는다 */
    return res.status(200).json({
      status: "linked",
      handle,
      followers,
      onchain: false,
      reason: (err as Error)?.message?.slice(0, 160),
    });
  }
}
