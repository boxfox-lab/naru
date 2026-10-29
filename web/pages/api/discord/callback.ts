import {sources} from "@/lib/server/campaignCache";
import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {readCampaignMetasFor} from "@/lib/chain/onchain";
import {attestorReady} from "@/lib/server/attestor";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {checkGuildMember, discordIdentityHandle, exchangeCode, guildName, readState} from "@/lib/server/discord";
import {identityReady} from "@/lib/server/identity";
import {bindJoinIdentity, creditJoin, creditOpenJoins, openJoinTargets, rememberPending} from "@/lib/server/joinCredit";
import {withLock} from "@/lib/server/locks";
import {termUnpayable, verifiedMission} from "@/lib/server/missions";
import {readSession} from "@/lib/server/session";
import {redirectUri, STATE_COOKIE} from "./start";

/**
 * 디스코드 로그인에서 돌아온 자리 — 가입을 확인하고 적립한 뒤 미션 페이지로 돌려보낸다 (`?dc=<결과>`).
 *
 * 텔레그램 청구(`/api/telegram/claim`)와 같은 순서다: 템플릿 · 마감 · 참여 · 상한 → 서버 명단 → 계정을 지갑에 묶기 → 적립.
 * 디스코드 계정이 다른 지갑에 묶여 있으면 거절한다 — 계정 하나로 지갑 여럿이 못 받는다.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const state = readState(req.cookies?.[STATE_COOKIE], req.query.state);
  res.setHeader("Set-Cookie", `${STATE_COOKIE}=; Path=/api/discord; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  if (!state) return res.redirect(302, "/?dc=discord_expired");
  const back = (code: string) => res.redirect(302, `${state.back}${state.back.includes("?") ? "&" : "?"}dc=${code}`);
  const session = readSession(req);
  if (!session?.address || session.address.toLowerCase() !== state.address.toLowerCase()) return back("discord_wrong_wallet");
  if (state.kind === "install") return installed(req, res);
  if (typeof req.query.code !== "string") return back("discord_cancelled");
  const result = await (state.kind === "link"
    ? withLock(`link:discord:${state.address.toLowerCase()}`, () => link(state.address as Address, req.query.code as string, redirectUri(req)))
    : claim(state.address as Address, state.campaignId, state.termId, req.query.code as string, redirectUri(req))
  ).catch(() => "discord_unreadable");
  return back(result);
}

/** 봇을 넣고 돌아왔다 — 디스코드가 실어 준 서버 id 를 봇이 실제로 보는지 확인하고 안내 페이지로 */
async function installed(req: NextApiRequest, res: NextApiResponse) {
  const guild = typeof req.query.guild_id === "string" ? req.query.guild_id : "";
  if (!/^\d{15,25}$/.test(guild)) return res.redirect(302, `/app/discord-installed?error=${req.query.error ? "discord_cancelled" : "discord_guild_missing"}`);
  const name = await guildName(guild);
  if (!name) return res.redirect(302, "/app/discord-installed?error=discord_guild_missing");
  return res.redirect(302, `/app/discord-installed?${new URLSearchParams({guild, name})}`);
}

async function claim(recipient: Address, campaignId: number, termId: number, code: string, redirect: string): Promise<string> {
  if (!attestorReady() || !identityReady()) return "discord_disabled";
  const chain = await readChainCampaign(campaignId);
  if (!chain) return "discord_bad_request";
  const metas = await readCampaignMetasFor(chain, sources());
  if (!metas) return "brief_missing";
  const mission = verifiedMission(chain, metas, termId);
  if (mission?.template !== "discord_join") return "wrong_template";
  const closed = termUnpayable(chain, termId, mission);
  if (closed) return closed;

  const userId = await exchangeCode(code, redirect);
  if (!userId) return "discord_unreadable";
  const member = await checkGuildMember(String(mission.params.guild), userId);
  if (member === "unreadable") return "discord_unreadable";
  if (member === "not_member") return "discord_not_member";

  const handle = discordIdentityHandle(userId);
  const bound = await bindJoinIdentity("dc", handle, recipient, `discord:${handle}`);
  if (bound === "unreadable") return "discord_unreadable";
  if (bound === "taken") return "discord_taken";
  /* 검사 · 적립은 연결 · 이벤트 경로와 같은 함수다 (`joinCredit.ts`) */
  const result = await creditJoin({platform: "dc", handle, recipient, chain, termId});
  if (result === "join_first") await rememberPending("dc", handle, chain.id, termId);
  return result;
}

/**
 * 연결만 — 미션 없이 디스코드 계정을 이 지갑에 묶고, 이미 들어가 있는 서버의 열린 미션을 전부 확인한다 (§3.8 의 2).
 * 이후 가입은 봇 이벤트가 적립한다 (`botEvents.ts`).
 */
async function link(recipient: Address, code: string, redirect: string): Promise<string> {
  if (!attestorReady() || !identityReady()) return "discord_disabled";
  const userId = await exchangeCode(code, redirect);
  if (!userId) return "discord_unreadable";
  const handle = discordIdentityHandle(userId);
  const bound = await bindJoinIdentity("dc", handle, recipient, `discord:${handle}`);
  if (bound === "unreadable") return "discord_unreadable";
  if (bound === "taken") return "discord_taken";
  const targets = await openJoinTargets("dc").catch(() => []);
  const r = await creditOpenJoins({
    platform: "dc",
    handle,
    recipient,
    targets,
    isMember: async (guild) => {
      const m = await checkGuildMember(guild, userId);
      return m === "unreadable" ? "unreadable" : m === "member";
    },
  });
  return r.paid.length > 0 ? "paid" : "linked";
}
