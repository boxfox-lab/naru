import {sources} from "@/lib/server/campaignCache";
import type {NextApiRequest, NextApiResponse} from "next";
import {keccak256, toHex, type Address} from "viem";
import {readCampaignMetasFor, readMembership, readUnitsClaimed} from "@/lib/chain/onchain";
import {roomLeft} from "@/lib/core/mission";
import {attestorReady, revertCode} from "@/lib/server/attestor";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {checkGuildMember, DISCORD_USER_PLATFORM, discordIdentityHandle, exchangeCode, guildName, readState} from "@/lib/server/discord";
import {identityReady, issueIdentity} from "@/lib/server/identity";
import {dropIdentityIndex, handleOwner} from "@/lib/server/identityIndex";
import {withLock} from "@/lib/server/locks";
import {workUsed} from "@/lib/server/missionClaim";
import {paidInOtherSeason, payMission, termUnpayable, verifiedMission} from "@/lib/server/missions";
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
  const result = await withLock(`claim:discord:${state.address.toLowerCase()}:${state.campaignId}:${state.termId}`, () =>
    claim(state.address as Address, state.campaignId, state.termId, req.query.code as string, redirectUri(req)),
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
  const closed = termUnpayable(chain, termId);
  if (closed) return closed;
  if (chain.access === 2) {
    const m = await readMembership(campaignId, recipient);
    if (!m) return "membership_unreadable";
    if (!m.joined) return "join_first";
  }
  const claimed = await readUnitsClaimed(campaignId, termId, recipient);
  if (claimed === null) return "cap_unreadable";
  if (roomLeft(chain.terms[termId].maxUnits, claimed) === 0) return "unit_cap_reached";

  const userId = await exchangeCode(code, redirect);
  if (!userId) return "discord_unreadable";
  const member = await checkGuildMember(String(mission.params.guild), userId);
  if (member === "unreadable") return "discord_unreadable";
  if (member === "not_member") return "discord_not_member";

  const handle = discordIdentityHandle(userId);
  const evidence = `dc:${handle}`;
  if (await workUsed(campaignId, evidence)) return "work_used";
  /* 같은 서버를 건 지난 시즌에서 이미 받았으면 다시 주지 않는다 (`onceTarget`) */
  const elsewhere = await paidInOtherSeason(chain, mission, evidence);
  if (elsewhere === "unreadable") return "discord_unreadable";
  if (elsewhere) return "work_used_season";
  const bound = await withLock(`dc:${handle}`, async () => {
    /* 잠금 안에서 색인을 새로 읽는다 — 막 다른 지갑에 묶였을 수 있다 (텔레그램과 같은 이유) */
    dropIdentityIndex();
    const owned = await handleOwner(DISCORD_USER_PLATFORM, handle);
    if (owned.status !== "ok") return "unreadable" as const;
    if (owned.owner && owned.owner.toLowerCase() !== recipient.toLowerCase()) return "taken" as const;
    if (!owned.owner) {
      try {
        await issueIdentity({address: recipient, platform: DISCORD_USER_PLATFORM, handle, authorId: handle, followers: 0, sourceHash: keccak256(toHex(`discord:${handle}`))});
      } finally {
        dropIdentityIndex();
      }
    }
    return "ok" as const;
  }).catch(() => "unreadable" as const);
  if (bound === "unreadable") return "discord_unreadable";
  if (bound === "taken") return "discord_taken";

  try {
    await payMission({chain, termId, recipient, mission, evidence});
    return "paid";
  } catch (err) {
    console.error("[api/discord/callback] pay failed:", (err as Error).message);
    return revertCode((err as Error).message ?? "") ?? "failed";
  }
}
