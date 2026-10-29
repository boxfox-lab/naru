import {sources} from "@/lib/server/campaignCache";
import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {isAddress} from "@/lib/chain";
import {readCampaignMetasFor} from "@/lib/chain/onchain";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {attestorReady} from "@/lib/server/attestor";
import {identityReady} from "@/lib/server/identity";
import {bindJoinIdentity, creditJoin, rememberPending} from "@/lib/server/joinCredit";
import {withLock} from "@/lib/server/locks";
import {termUnpayable, verifiedMission} from "@/lib/server/missions";
import {readSession, requireSession} from "@/lib/server/session";
import {
  checkMembership,
  consumeTelegramAuth,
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

  /* 마감 · 소진은 신원 발급 전에 — 닫힌 항목에 발급 가스를 쓰지 않는다 (리뷰 M4). 참여 · 상한은 `creditJoin` 이 본다 */
  const closed = termUnpayable(chain, termId, mission);
  if (closed) return res.status(200).json({status: closed, code: closed});

  /* 그룹부터 본다. 안 들어간 사람에게 신원 발급 가스를 쓰지 않는다 */
  const member = await checkMembership(mission.params.chat as string, checked.userId);
  if (member.status === "unreadable") return res.status(200).json({status: "unavailable", code: "tg_unreadable"});
  if (member.status === "not_member") return res.status(200).json({status: "not_member", code: "tg_not_member"});

  const tgHandle = telegramIdentityHandle(checked.userId);
  const bound = await bindJoinIdentity("tg", tgHandle, recipient as Address, String((auth as {hash: string}).hash));
  if (bound === "unreadable") return res.status(200).json({status: "unavailable", code: "tg_unreadable"});
  if (bound === "taken") return res.status(200).json({status: "taken", code: "tg_taken"});

  /* 검사 · 적립은 연결 · 이벤트 경로와 같은 함수다 (`joinCredit.ts`) */
  const code = await creditJoin({platform: "tg", handle: tgHandle, recipient: recipient as Address, chain, termId});
  if (code === "join_first") await rememberPending("tg", tgHandle, chain.id, termId);
  return res.status(200).json(code === "paid" ? {status: "paid"} : {status: "failed", code});
}
