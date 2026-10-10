import type {NextApiRequest, NextApiResponse} from "next";
import {discordBotInviteUrl, discordReady, guildName} from "@/lib/server/discord";
import {requireSession} from "@/lib/server/session";

/**
 * 미션을 만들 때 — 봇 초대 링크와, 서버 id 를 넣으면 그 서버 이름 (`GET /api/discord/guild?id=`).
 * 이름이 나오면 봇이 그 서버에 들어가 있다는 뜻이다 — 가입 확인이 될 서버다.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requireSession(req, res)) return;
  if (!discordReady()) return res.status(200).json({status: "disabled", code: "discord_disabled"});
  const id = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!id) return res.status(200).json({status: "ok", invite: discordBotInviteUrl()});
  if (!/^\d{15,25}$/.test(id)) return res.status(200).json({status: "invalid", code: "discord_guild_missing"});
  const name = await guildName(id);
  return res.status(200).json(name ? {status: "ok", name, invite: discordBotInviteUrl()} : {status: "missing", code: "discord_guild_missing", invite: discordBotInviteUrl()});
}
