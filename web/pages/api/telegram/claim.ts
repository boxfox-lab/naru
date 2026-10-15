import {sources} from "@/lib/server/campaignCache";
import type {NextApiRequest, NextApiResponse} from "next";
import {keccak256, toHex, type Address} from "viem";
import {isAddress} from "@/lib/chain";
import {readCampaignMetasFor, readMembership, readUnitsClaimed} from "@/lib/chain/onchain";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {attestorReady, revertCode} from "@/lib/server/attestor";
import {identityReady, issueIdentity} from "@/lib/server/identity";
import {dropIdentityIndex, handleOwner} from "@/lib/server/identityIndex";
import {withLock} from "@/lib/server/locks";
import {paidInOtherSeason, payMission, termUnpayable, verifiedMission} from "@/lib/server/missions";
import {readSession, requireSession} from "@/lib/server/session";
import {
  checkMembership,
  consumeTelegramAuth,
  TELEGRAM_USER_PLATFORM,
  telegramIdentityHandle,
  telegramReady,
  verifyTelegramAuth,
} from "@/lib/server/telegram";

/**
 * 텔레그램 그룹 가입 미션 청구 — `POST /api/telegram/claim` (PROJECT-PAGES.md §5).
 *
 * 1. 로그인 위젯 값을 봇 토큰으로 확인한다 (user id 를 얻는다)
 * 2. 봇이 그 그룹에서 이 사람을 찾는다 (`getChatMember`)
 * 3. 그 텔레그램 계정이 이 지갑에 묶여 있는지 — 처음이면 묶는다 (체인 신원, HMAC 값). 다른 지갑에
 *    묶여 있으면 거절한다. 계정 하나로 지갑 여럿이 받지 못한다
 * 4. 1인 1회 — 서버가 먼저 재고, 체인 상한이 마지막에 막는다
 *
 * ⚠️ 판정 근거가 **우리 말**이다 — 그룹 명단은 공개가 아니라 남이 다시 확인할 수 없다
 * (USECASES.md · 화면은 "NARU 봇이 확인" 이라고 밝힌다).
 */

interface Body {
  campaignId?: unknown;
  termId?: unknown;
  auth?: unknown;
}

const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const who = readSession(req)?.address?.toLowerCase() ?? "anon";
  const body = (req.body ?? {}) as Body;
  return withLock(`claim:${who}:${String(body.campaignId)}:${String(body.termId)}`, () => handle(req, res));
}

async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (!telegramReady() || !attestorReady() || !identityReady()) {
    return res.status(200).json({status: "disabled", code: "telegram_disabled"});
  }
  const recipient = session.address;
  if (!recipient || !isAddress(recipient)) {
    return res.status(400).json({error: "no wallet in session", code: "no_session_address"});
  }
  const {campaignId, termId, auth} = (req.body ?? {}) as Body;
  if (!isIndex(campaignId) || !isIndex(termId)) return res.status(400).json({error: "campaignId and termId are required"});

  const checked = verifyTelegramAuth(auth);
  if (!checked.ok) return res.status(200).json({status: "invalid", code: checked.code});
  /* 같은 위젯 값으로 두 번 청구하지 못한다 — 주운 값을 다른 지갑이 다시 쓰는 길을 줄인다 */
  if (!consumeTelegramAuth((auth as {hash: string}).hash)) return res.status(200).json({status: "invalid", code: "tg_auth_expired"});

  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "no such campaign on chain"});
  /* 확인된 사람(평판 모집)에게만 — 예치 검사가 막지만 다른 경로로 만든 캠페인도 막는다 */
  if (chain.access !== 2) return res.status(200).json({status: "wrong_template", code: "wrong_template"});
  const metas = await readCampaignMetasFor(chain, sources());
  if (!metas) return res.status(200).json({status: "no_brief", code: "brief_missing"});
  const mission = verifiedMission(chain, metas, termId);
  if (mission?.template !== "telegram_join") return res.status(200).json({status: "wrong_template", code: "wrong_template"});

  const closed = termUnpayable(chain, termId);
  if (closed) return res.status(200).json({status: closed, code: closed});

  const membership = await readMembership(campaignId, recipient as Address);
  if (!membership) return res.status(200).json({status: "unavailable", code: "membership_unreadable"});
  if (!membership.joined) return res.status(200).json({status: "not_joined", code: "join_first"});

  const claimed = await readUnitsClaimed(campaignId, termId, recipient as Address);
  if (claimed === null) return res.status(200).json({status: "unavailable", code: "cap_unreadable"});
  if (claimed >= 1) return res.status(200).json({status: "cap_reached", code: "unit_cap_reached"});

  /* 그룹부터 본다. 안 들어간 사람에게 신원 발급 가스를 쓰지 않는다 */
  const member = await checkMembership(mission.params.chat as string, checked.userId);
  if (member.status === "unreadable") return res.status(200).json({status: "unavailable", code: "tg_unreadable"});
  if (member.status === "not_member") return res.status(200).json({status: "not_member", code: "tg_not_member"});

  const tgHandle = telegramIdentityHandle(checked.userId);
  /* 같은 그룹을 건 지난 시즌에서 이미 받았으면 다시 주지 않는다 — 체인은 캠페인 안에서만 막는다 (`onceTarget`) */
  const elsewhere = await paidInOtherSeason(chain, mission, `tg:${tgHandle}`);
  if (elsewhere === "unreadable") return res.status(200).json({status: "unavailable", code: "tg_unreadable"});
  if (elsewhere) return res.status(200).json({status: "used", code: "work_used_season"});
  const bound = await withLock(`tg:${tgHandle}`, async () => {
    /*
     * 잠금 안에서 색인을 새로 읽는다. 다른 프로세스(재배포 중 겹침)가 막 묶었거나, 지난 발급이
     * 영수증을 못 받고 던졌어도 체인에는 들어갔을 수 있다 — 낡은 색인으로 보면 계정 하나가
     * 지갑 둘에 묶인다 (M4 리뷰 M1).
     */
    dropIdentityIndex();
    const owned = await handleOwner(TELEGRAM_USER_PLATFORM, tgHandle);
    if (owned.status !== "ok") return "unreadable" as const;
    if (owned.owner && owned.owner.toLowerCase() !== recipient.toLowerCase()) return "taken" as const;
    if (!owned.owner) {
      try {
        await issueIdentity({
          address: recipient as Address,
          platform: TELEGRAM_USER_PLATFORM,
          handle: tgHandle,
          authorId: tgHandle,
          followers: 0,
          /* 근거: 그때 받은 위젯 서명. user id 는 싣지 않는다 */
          sourceHash: keccak256(toHex(String((auth as {hash: string}).hash))),
        });
      } finally {
        /* 던졌어도 체인에는 들어갔을 수 있다. 어느 쪽이든 색인은 낡았다 */
        dropIdentityIndex();
      }
    }
    return "ok" as const;
  }).catch(() => "unreadable" as const);
  if (bound === "unreadable") return res.status(200).json({status: "unavailable", code: "tg_unreadable"});
  if (bound === "taken") return res.status(200).json({status: "taken", code: "tg_taken"});

  try {
    const result = await payMission({chain, termId, recipient: recipient as Address, mission, evidence: `tg:${tgHandle}`});
    return res.status(200).json({status: "paid", ...result});
  } catch (err) {
    const message = (err as Error).message ?? "payout failed";
    console.error("[api/telegram/claim] pay failed:", message);
    return res.status(200).json({status: "failed", code: revertCode(message)});
  }
}
