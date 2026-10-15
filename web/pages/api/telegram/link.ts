import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {isAddress} from "@/lib/chain";
import {attestorReady} from "@/lib/server/attestor";
import {identityReady} from "@/lib/server/identity";
import {bindJoinIdentity, creditOpenJoins, openJoinTargets} from "@/lib/server/joinCredit";
import {withLock} from "@/lib/server/locks";
import {requireSession} from "@/lib/server/session";
import {checkMembership, consumeTelegramAuth, telegramIdentityHandle, telegramReady, verifyTelegramAuth} from "@/lib/server/telegram";

/**
 * 텔레그램 연결 — `POST /api/telegram/link` (TODO.md §3.8 의 2 · SCREENS-MISSION.md §4.5).
 *
 * 미션과 떼어 계정만 이 지갑에 묶는다. 묶는 순간 지금 열린 텔레그램 미션을 전부 한 번 확인한다 —
 * 연결 전에 이미 들어가 있던 사람은 가입 이벤트가 다시 오지 않는다. 원래 user id 가 손에 있는 건 지금뿐이다.
 * 이후 가입은 봇이 받은 이벤트로 적립한다 (`lib/server/botEvents.ts`).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (!telegramReady() || !attestorReady() || !identityReady()) return res.status(200).json({status: "disabled", code: "telegram_disabled"});
  const recipient = session.address;
  if (!recipient || !isAddress(recipient)) return res.status(400).json({error: "no wallet in session", code: "no_session_address"});

  const auth = (req.body ?? {}).auth;
  const checked = verifyTelegramAuth(auth);
  if (!checked.ok) return res.status(200).json({status: "invalid", code: checked.code});
  if (!consumeTelegramAuth((auth as {hash: string}).hash)) return res.status(200).json({status: "invalid", code: "tg_auth_expired"});

  const handle = telegramIdentityHandle(checked.userId);
  return withLock(`link:tg:${recipient.toLowerCase()}`, async () => {
    const bound = await bindJoinIdentity("tg", handle, recipient as Address, String((auth as {hash: string}).hash));
    if (bound === "unreadable") return res.status(200).json({status: "unavailable", code: "tg_unreadable"});
    if (bound === "taken") return res.status(200).json({status: "taken", code: "tg_taken"});
    const targets = await openJoinTargets("tg").catch(() => []);
    const r = await creditOpenJoins({
      platform: "tg",
      handle,
      recipient: recipient as Address,
      targets,
      isMember: async (chat) => {
        const m = await checkMembership(chat, checked.userId);
        return m.status === "unreadable" ? "unreadable" : m.status === "member";
      },
    });
    return res.status(200).json({status: "linked", paid: r.paid, pending: r.pending});
  });
}
