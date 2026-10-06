import type {NextApiRequest, NextApiResponse} from "next";
import {requireSession} from "@/lib/server/session";
import {consumeTelegramAuth, listAddedGroups, telegramReady, verifyTelegramAuth} from "@/lib/server/telegram";

/** 사람마다 마지막 조회 시각. 조회 한 번이 봇 API 를 여러 번 부른다 — 지급 확인과 같은 한도를 쓴다 */
const last = new Map<string, number>();

/**
 * 프로젝트 담당자가 NARU 봇을 넣은 그룹 — `POST /api/telegram/groups {auth}` (PROJECT-PAGES.md §6.4.1).
 * 텔레그램 미션을 만들 때 그룹을 고르는 데 쓴다. 위젯으로 확인한 그 사람이 관리자인 그룹만 돌려준다.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;
  const who = session.address ?? session.id;
  if (Date.now() - (last.get(who) ?? 0) < 10_000) return res.status(200).json({status: "unavailable", code: "tg_unreadable"});
  last.set(who, Date.now());
  if (!telegramReady()) return res.status(200).json({status: "disabled", code: "telegram_disabled"});
  const checked = verifyTelegramAuth((req.body ?? {}).auth);
  if (!checked.ok) return res.status(200).json({status: "invalid", code: checked.code});
  /* 주운 위젯 값으로 남의 관리 그룹 목록을 보지 못하게 한 번만 쓴다 */
  if (!consumeTelegramAuth(String((req.body ?? {}).auth?.hash))) return res.status(200).json({status: "invalid", code: "tg_auth_expired"});
  const groups = await listAddedGroups(checked.userId);
  if (!groups) return res.status(200).json({status: "unavailable", code: "tg_unreadable"});
  return res.status(200).json({status: "ok", groups});
}
