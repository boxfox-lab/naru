import {kvPut, kvTake} from "./store";
import {keccak256, toHex, type Address} from "viem";
import {RETIRED_CAMPAIGN_IDS} from "@/lib/chain";
import type {ChainCampaign} from "@/lib/chain/campaignMeta";
import {readCampaignMetasFor, readMembership, readUnitsClaimed} from "@/lib/chain/onchain";
import {roomLeft} from "@/lib/core/mission";
import {revertCode} from "./attestor";
import {loadChainCampaigns, sources} from "./campaignCache";
import {readChainCampaign} from "./chainCampaign";
import {DISCORD_USER_PLATFORM, discordIdentityHandle} from "./discord";
import {findIdentities, issueIdentity} from "./identity";
import {dropIdentityIndex, handleOwner} from "./identityIndex";
import {withLock} from "./locks";
import {workUsed} from "./missionClaim";
import {paidInOtherSeason, payMission, termUnpayable, verifiedMission} from "./missions";
import {TELEGRAM_USER_PLATFORM, migratedChatId, telegramIdentityHandle} from "./telegram";

/**
 * 그룹 · 서버 가입 미션의 적립 — 세 경로가 같이 쓴다 (TODO.md §3.8 · SCREENS-MISSION.md §4.5).
 *
 * 1. 버튼 — 위젯 · 디스코드 로그인으로 그 자리에서 확인 (`/api/telegram/claim` · `/api/discord/callback`). 대체 경로로 남는다
 * 2. 연결 — 계정을 NARU 에 한 번 묶는 순간, 이미 들어가 있던 그룹 · 서버를 전부 확인 (`/api/telegram/link` · 디스코드 `link`)
 * 3. 이벤트 — 봇이 받은 가입 이벤트(`chat_member` · `GUILD_MEMBER_ADD`)의 user id 로 핸들을 다시 만들어 지갑을 찾는다
 *
 * 판정이 갈리면 같은 사람이 경로에 따라 받기도 하고 못 받기도 한다 — 그래서 검사는 여기 하나다.
 * 가입 여부(그룹 명단)는 부르는 쪽이 확인한다: 버튼 · 연결은 봇에 묻고, 이벤트는 이벤트 자체가 근거다.
 *
 * user id 는 저장하지 않는다. 신원 기록의 핸들은 `HMAC(서버 비밀, user id)` 라 이벤트의 id 로 다시 계산하면 된다.
 */

export type JoinPlatform = "tg" | "dc";

const CFG = {
  tg: {template: "telegram_join", param: "chat", platform: TELEGRAM_USER_PLATFORM, unreadable: "tg_unreadable", taken: "tg_taken"},
  dc: {template: "discord_join", param: "guild", platform: DISCORD_USER_PLATFORM, unreadable: "discord_unreadable", taken: "discord_taken"},
} as const;

export const joinHandle = (platform: JoinPlatform, userId: string | number) =>
  platform === "tg" ? telegramIdentityHandle(Number(userId)) : discordIdentityHandle(String(userId));

/**
 * 이 지갑에 이 계정을 묶는다 (처음이면 신원 발급). 다른 지갑에 묶여 있으면 `taken` — 계정 하나로 지갑 여럿이 못 받는다.
 * 잠금 안에서 색인을 새로 읽는다. 다른 프로세스가 막 묶었거나, 지난 발급이 영수증을 못 받고 던졌어도 체인에는
 * 들어갔을 수 있다 — 낡은 색인으로 보면 계정 하나가 지갑 둘에 묶인다 (M4 리뷰 M1).
 */
export async function bindJoinIdentity(platform: JoinPlatform, handle: string, recipient: Address, source: string): Promise<"ok" | "taken" | "unreadable"> {
  const c = CFG[platform];
  return withLock(`${platform}:${handle}`, async () => {
    dropIdentityIndex();
    const owned = await handleOwner(c.platform, handle);
    if (owned.status !== "ok") return "unreadable" as const;
    if (owned.owner && owned.owner.toLowerCase() !== recipient.toLowerCase()) return "taken" as const;
    if (!owned.owner) {
      try {
        await issueIdentity({address: recipient, platform: c.platform, handle, authorId: handle, followers: 0, sourceHash: keccak256(toHex(source))});
      } finally {
        /* 던졌어도 체인에는 들어갔을 수 있다. 어느 쪽이든 색인은 낡았다 */
        dropIdentityIndex();
      }
    }
    return "ok" as const;
  }).catch(() => "unreadable" as const);
}

/** 이 계정이 묶인 지갑. 없으면 null — 연결하지 않은 사람의 가입 이벤트는 그냥 지나간다 */
export async function joinOwner(platform: JoinPlatform, handle: string): Promise<Address | null | "unreadable"> {
  const owned = await handleOwner(CFG[platform].platform, handle);
  if (owned.status !== "ok") return "unreadable";
  return (owned.owner as Address | null) ?? null;
}

/**
 * 한 항목을 적립한다. 돌려주는 건 `paid` 또는 거절 코드(사전 `errors` 의 키).
 * 가입 확인은 끝났다고 본다 — 위 설명.
 */
export async function creditJoin(input: {platform: JoinPlatform; handle: string; recipient: Address; chain: ChainCampaign; termId: number}): Promise<string> {
  const {platform, handle, recipient, chain, termId} = input;
  const c = CFG[platform];
  /*
   * 계정마다 하나씩 줄 세운다. 시즌이 둘인 같은 그룹을 두 경로(버튼 · 연결 · 이벤트)가 동시에 적립하면, 지난 시즌 확인
   * (`paidInOtherSeason`)이 아직 채굴 전인 다른 쪽을 못 봐서 둘 다 나간다 — 체인은 캠페인 안에서만 막는다 (리뷰 M3)
   */
  return withLock(`join:${platform}:${handle}`, async () => {
    const metas = await readCampaignMetasFor(chain, sources());
    if (!metas) return "brief_missing";
    const mission = verifiedMission(chain, metas, termId);
    if (mission?.template !== c.template) return "wrong_template";
    /* 텔레그램은 확인된 사람(평판 모집)에게만 — 예치 검사가 막지만 다른 경로로 만든 캠페인도 막는다 */
    if (platform === "tg" && chain.access !== 2) return "wrong_template";
    const closed = termUnpayable(chain, termId, mission);
    if (closed) return closed;
    if (platform === "tg" || chain.access === 2) {
      const m = await readMembership(chain.id, recipient);
      if (!m) return "membership_unreadable";
      if (!m.joined) return "join_first";
    }
    const claimed = await readUnitsClaimed(chain.id, termId, recipient);
    if (claimed === null) return "cap_unreadable";
    if (roomLeft(chain.terms[termId].maxUnits, claimed) === 0) return "unit_cap_reached";
    const evidence = `${platform}:${handle}`;
    if (await workUsed(chain.id, evidence)) return "work_used";
    /* 같은 그룹 · 서버를 건 지난 시즌에서 이미 받았으면 다시 주지 않는다 (`onceTarget`) */
    const elsewhere = await paidInOtherSeason(chain, mission, evidence);
    if (elsewhere === "unreadable") return c.unreadable;
    if (elsewhere) return "work_used_season";
    try {
      await payMission({chain, termId, recipient, mission, evidence});
      return "paid";
    } catch (err) {
      console.error(`[joinCredit] ${platform} pay failed:`, (err as Error).message);
      return revertCode((err as Error).message ?? "") ?? "failed";
    }
  });
}

export interface JoinTarget {
  chain: ChainCampaign;
  termId: number;
  /** 텔레그램 chat id · 디스코드 서버 id — 미션 메타에 실린 값 */
  target: string;
}

/**
 * 지금 열린 가입 미션 — `target` 을 주면 그 그룹 · 서버를 건 것만.
 * 목록은 캐시(`loadChainCampaigns`)에서 고르고, 체인 상태는 한 건씩 새로 읽는다(예산 · 마감).
 */
/** 미션에 적힌 대상이 이벤트의 그룹인가. 텔레그램 그룹이 슈퍼그룹으로 바뀌었으면 새 id 로도 맞춘다 */
async function targetMatches(platform: JoinPlatform, value: string, wanted: Set<string> | null): Promise<boolean> {
  if (!wanted || wanted.has(value.toLowerCase())) return true;
  if (platform !== "tg") return false;
  const moved = await migratedChatId(value);
  return moved !== null && wanted.has(moved);
}

export async function openJoinTargets(platform: JoinPlatform, target?: string | string[]): Promise<JoinTarget[]> {
  const wanted = target === undefined ? null : new Set((Array.isArray(target) ? target : [target]).map((x) => x.toLowerCase()));
  const c = CFG[platform];
  const listed = await loadChainCampaigns();
  const now = Date.now() / 1000;
  const out: JoinTarget[] = [];
  for (const {campaign} of listed) {
    const id = campaign.onchainId;
    if (id === undefined || RETIRED_CAMPAIGN_IDS.has(id)) continue;
    const terms: {termId: number; value: string}[] = [];
    for (const [termId, t] of campaign.terms.entries()) {
      const value = t.mission?.template === c.template ? String(t.mission.params[c.param] ?? "") : "";
      if (value && (await targetMatches(platform, value, wanted))) terms.push({termId, value});
    }
    if (terms.length === 0) continue;
    const chain = await readChainCampaign(id);
    if (!chain || chain.cancelled || chain.deadline < now) continue;
    for (const t of terms) out.push({chain, termId: t.termId, target: t.value});
  }
  return out;
}

/* ───────────── 캠페인 참여 전에 들어간 가입 — 참여하는 순간 다시 본다 (§3.8 의 6) ───────────── */

/**
 * 연결된 사람이 캠페인에 참여하기 전에 그룹에 들어갔다 — 이벤트는 그때 한 번뿐이라 그냥 두면 영영 못 받는다.
 * 핸들(HMAC)과 항목만 들고 있다가 그 지갑이 참여하면(`/api/join`) 다시 적립한다. user id 는 들고 있지 않다.
 * 색인기 DB 에 둔다(`pending-join`, 14일) — 전에는 프로세스 메모리라 재시작(배포)하면 잊었다 (MISSION-GAPS.md D2).
 * 못 적으면 로그만 남긴다 — 모달의 "다시 확인"(위젯 · 디스코드 로그인)이 남는다.
 */
const PENDING_SEC = 14 * 86_400;
const pendingKey = (platform: JoinPlatform, handle: string, campaignId: number, termId?: number) =>
  `${platform}:${handle}:${campaignId}:${termId ?? ""}`;

export async function rememberPending(platform: JoinPlatform, handle: string, campaignId: number, termId: number): Promise<void> {
  await kvPut("pending-join", pendingKey(platform, handle, campaignId, termId), {at: Date.now()}, PENDING_SEC).catch((err: Error) =>
    console.error("[joinCredit] could not remember a pending join:", err.message),
  );
}

export async function takePending(platform: JoinPlatform, handle: string, campaignId: number): Promise<number[]> {
  const rows = await kvTake<{at: number}>("pending-join", pendingKey(platform, handle, campaignId)).catch((err: Error) => {
    console.error("[joinCredit] could not read pending joins:", err.message);
    return [];
  });
  return rows.map((r) => Number(r.key.split(":").pop())).filter((n) => Number.isSafeInteger(n));
}

/** 캠페인 참여 직후 — 이 지갑에 묶인 텔레그램 · 디스코드의 미뤄 둔 가입을 적립한다 */
export async function creditPendingAfterJoin(recipient: Address, chain: ChainCampaign): Promise<number> {
  const ids = await findIdentities(recipient);
  if (ids.status !== "ok") return 0;
  let paid = 0;
  for (const platform of ["tg", "dc"] as const) {
    const handle = ids.identities.find((i) => i.platform === CFG[platform].platform)?.handle;
    if (!handle) continue;
    for (const termId of await takePending(platform, handle, chain.id)) {
      if ((await creditJoin({platform, handle, recipient, chain, termId})) === "paid") paid++;
    }
  }
  return paid;
}

/**
 * 연결 직후 · 가입 이벤트 — 열린 미션을 돌며 적립한다. 시즌 참여 전이면 미뤄 둔다.
 * `isMember` 는 그 그룹 · 서버에 지금 있는지(연결 경로는 봇에 묻고, 이벤트 경로는 이벤트가 근거라 늘 참).
 */
export async function creditOpenJoins(input: {
  platform: JoinPlatform;
  handle: string;
  recipient: Address;
  targets: JoinTarget[];
  isMember: (target: string) => Promise<boolean | "unreadable">;
}): Promise<{paid: {campaignId: number; termId: number}[]; pending: number}> {
  const paid: {campaignId: number; termId: number}[] = [];
  let waiting = 0;
  for (const t of input.targets) {
    /* 한 항목이 던져도 나머지는 본다 — 연결 경로에서는 신원을 이미 발급한 뒤다 (리뷰 L8) */
    const code = await (async () => {
      if ((await input.isMember(t.target)) !== true) return "not_member";
      return creditJoin({platform: input.platform, handle: input.handle, recipient: input.recipient, chain: t.chain, termId: t.termId});
    })().catch((err: Error) => {
      console.error(`[joinCredit] ${input.platform} credit failed:`, err.message);
      return "failed";
    });
    if (code === "paid") paid.push({campaignId: t.chain.id, termId: t.termId});
    else if (code === "join_first") {
      await rememberPending(input.platform, input.handle, t.chain.id, t.termId);
      waiting++;
    }
  }
  return {paid, pending: waiting};
}

/** 가입 이벤트 하나 — 봇 소비자(`botEvents.ts`)가 부른다 */
/**
 * @param target 이벤트가 준 그룹 · 서버의 이름들 — 텔레그램은 숫자 id 와 공개 그룹이면 `@username` 둘 다.
 *   미션의 chat 은 만들 때 `@이름` 으로 적었을 수 있다 (리뷰 M2)
 */
export async function onJoinEvent(platform: JoinPlatform, userId: string | number, target: string | string[]): Promise<void> {
  const handle = joinHandle(platform, userId);
  const owner = await joinOwner(platform, handle);
  /* 연결하지 않은 사람 — 그 사람은 모달에서 연결하는 순간 확인된다 */
  if (!owner || owner === "unreadable") return;
  const targets = await openJoinTargets(platform, target);
  if (targets.length === 0) return;
  const r = await creditOpenJoins({platform, handle, recipient: owner, targets, isMember: async () => true});
  if (r.paid.length || r.pending) console.log(`[joinCredit] ${platform} join → paid ${r.paid.length} · pending ${r.pending}`);
}
