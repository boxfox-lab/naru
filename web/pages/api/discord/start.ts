import type {NextApiRequest, NextApiResponse} from "next";
import {authorizeUrl, discordReady, signState} from "@/lib/server/discord";
import {requireSession} from "@/lib/server/session";
import {safeNext} from "@/lib/utils/url";

/**
 * 디스코드 가입 확인 시작 — `GET /api/discord/start?c=&t=&back=/slug`. 디스코드 로그인으로 보낸다.
 * 지갑 · 캠페인 · 항목은 서명한 쿠키에 싣는다 — 돌아왔을 때 다른 지갑 세션이면 거절한다 (`callback.ts`).
 */
export const STATE_COOKIE = "naru_dc_state";

export const redirectUri = (req: NextApiRequest) => {
  const proto = (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0] ?? "https";
  return `${proto}://${req.headers.host}/api/discord/callback`;
};

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = requireSession(req, res);
  if (!session) return;
  const back = safeNext(req.query.back) ?? "/";
  const fail = (code: string) => res.redirect(302, `${back}${back.includes("?") ? "&" : "?"}dc=${code}`);
  if (!discordReady()) return fail("discord_disabled");
  /* `?link=1` — 미션 없이 계정만 연결 (§3.8 의 2). 연결하는 순간 열린 서버 미션을 확인한다 */
  const linkOnly = req.query.link === "1";
  const campaignId = linkOnly ? -1 : Number(req.query.c);
  const termId = linkOnly ? -1 : Number(req.query.t);
  if (!session.address || !Number.isSafeInteger(campaignId) || !Number.isSafeInteger(termId)) return fail("discord_bad_request");
  const {cookie, nonce} = signState({address: session.address, campaignId, termId, back, kind: linkOnly ? "link" : "claim"});
  res.setHeader("Set-Cookie", `${STATE_COOKIE}=${cookie}; Path=/api/discord; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  return res.redirect(302, authorizeUrl(redirectUri(req), nonce));
}
