import type {NextApiRequest, NextApiResponse} from "next";
import {discordReady, installUrl, signState} from "@/lib/server/discord";
import {requireSession} from "@/lib/server/session";
import {redirectUri, STATE_COOKIE} from "./start";

/**
 * NARU 봇을 프로젝트 서버에 넣기 — `GET /api/discord/install`. 미션 편집 화면이 새 탭으로 연다.
 * 돌아오면 `/app/discord-installed` 가 서버 id 를 편집 화면 탭에 넘긴다 (`callback.ts` · `installed`).
 */
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = requireSession(req, res);
  if (!session) return;
  if (!discordReady() || !session.address) return res.redirect(302, "/app/discord-installed?error=discord_disabled");
  const {cookie, nonce} = signState({address: session.address, campaignId: 0, termId: 0, back: "/app/discord-installed", kind: "install"});
  res.setHeader("Set-Cookie", `${STATE_COOKIE}=${cookie}; Path=/api/discord; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  return res.redirect(302, installUrl(redirectUri(req), nonce));
}
