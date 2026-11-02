import {kvDelete, kvList, kvPut} from "./store";
import {keccak256, toHex, type Address, type Hex} from "viem";
import {isRetiredTerm, isV2, RETIRED_CAMPAIGN_IDS} from "@/lib/chain";
import {termVerified, type CampaignMeta, type ChainCampaign} from "@/lib/chain/campaignMeta";
import {readCampaignMetasFor, readMembership, readUnitsClaimed, readWorkUsed} from "@/lib/chain/onchain";
import {taggedHandles} from "@/lib/core/brief";
import {missionHash, onceTarget, referralGroup, roomLeft, siblingSeasons, windowUnpayable} from "@/lib/core/mission";
import type {Mission} from "@/lib/core/types";
import {payOnchain, type PayoutResult} from "./attestor";
import {handleOwner} from "./identityIndex";
import {alreadyAttested, findPaidEvidence, findPaidPost, markDead} from "./ledger";
import {withLock} from "./locks";
import {readChainCampaign} from "./chainCampaign";
import {loadChainCampaigns, sources} from "@/lib/server/campaignCache";

/**
 * 게시물이 아닌 미션의 판정기 (PROJECT-PAGES.md §4.2).
 *
 * - `join` — 참여가 체인에 오르면 그 자리에서
 * - `referral` — 피초대자의 기준 트윗이 지급되면, 그 글에 태그된 첫 참여자에게
 * - `keep_post` — 기준 트윗을 받고 N일 뒤, 같은 글이 살아 있으면 (게시물 청구 입구에서)
 *
 * 판정의 근거는 전부 체인이다 — 참여 기록 · 지급 기록 · 신원(핸들 → 주소).
 * 어느 메타를 믿을지는 `/api/payout` 과 같다: **체인 해시와 맞는 메타**만.
 */

/** 이 항목의 미션 — 체인에 고정된 해시와 맞는 메타에서만 꺼낸다 */
export function verifiedMission(chain: ChainCampaign, metas: CampaignMeta[], termId: number): Mission | null {
  const meta = metas.find((m) => termVerified(m, chain, termId));
  return meta?.terms[termId]?.mission ?? null;
}

const ZERO = `0x${"00".repeat(32)}` as Hex;
/* 본인이 청구하지 않는 지급이라 자격을 새로 확인할 자리가 없다. 참여한 사람에게만 준다 (`noAutoJoin`) */
const NO_CREDENTIAL = {score: 0, followers: 0, category: "", platform: ""};

/** 1인 상한을 서버가 먼저 잰다 (`payout.ts` 와 같은 이유). 못 읽으면 주지 않는다. 상한 0 은 무제한 */
async function hasRoom(campaignId: number, termId: number, who: Address, perPerson: number): Promise<boolean> {
  return (await roomOf(campaignId, termId, who, perPerson)) === "room";
}

async function roomOf(campaignId: number, termId: number, who: Address, perPerson: number): Promise<"room" | "full" | "unreadable"> {
  const claimed = await readUnitsClaimed(campaignId, termId, who);
  if (claimed === null) return "unreadable";
  return roomLeft(perPerson, claimed) > 0 ? "room" : "full";
}

export async function payMission(input: {
  chain: ChainCampaign;
  termId: number;
  recipient: Address;
  mission: Mission;
  /** 어테스테이션의 `postIdHash` 자리에 들어갈 근거. 같은 근거로 두 번 주지 않는 열쇠다 */
  evidence: string;
  refUID?: Hex;
}): Promise<PayoutResult> {
  /* 모든 미션 지급이 여기를 지난다 — 입구가 기간을 빠뜨려도 공개 전 · 닫힌 미션으로 돈이 나가지 않게 마지막에 한 번 더 */
  const win = windowUnpayable(input.mission, Date.now() / 1000);
  if (win) throw new Error(win);
  return payOnchain({
    campaignId: input.chain.id,
    termId: input.termId,
    recipient: input.recipient,
    units: 1,
    snapshotHash: ZERO,
    postId: input.evidence,
    observedAt: Math.floor(Date.now() / 1000),
    sourceKind: 0,
    credential: NO_CREDENTIAL,
    conditionHash: missionHash(input.mission),
    noAutoJoin: true,
    refUID: input.refUID,
    /* v2 는 체인이 이 열쇠로 캠페인 안에서 한 번만 적립한다 — 미션마다 접두사가 이미 붙어 있다 */
    workKey: input.evidence,
  });
}

/**
 * 한 번만 할 일(그룹 · 서버 가입)을 같은 프로젝트의 다른 시즌에서 이미 받았는가 (`onceTarget` 참고).
 * 같은 열쇠(`tg:<핸들>` · `dc:<핸들>`)가 같은 대상을 건 다른 v2 캠페인에서 쓰였는지 체인에 묻는다.
 * 못 읽으면 "unreadable" — 부르는 쪽은 주지 않는다. 모르는 채로 주면 이중 지급이 될 수 있다.
 */
export async function paidInOtherSeason(chain: ChainCampaign, mission: Mission, evidence: string): Promise<boolean | "unreadable"> {
  const target = onceTarget(mission);
  if (!target) return false;
  let listed;
  try {
    listed = await loadChainCampaigns();
  } catch {
    return "unreadable";
  }
  const ids = siblingSeasons(
    listed.map((l) => l.campaign),
    {id: chain.id, brand: chain.brand},
    target,
  ).filter(isV2);
  if (ids.length === 0) return false;
  const workId = keccak256(toHex(evidence));
  try {
    const used = await Promise.all(ids.map((id) => readWorkUsed(id, workId)));
    return used.some(Boolean);
  } catch {
    return "unreadable";
  }
}

/* ──────────────────────────── join ──────────────────────────── */

/**
 * 참여 보상. 참여가 체인에 오른 직후(`/api/join`) 부른다. 이미 받았으면 건너뛴다.
 * 1인 1회는 예치 전 검사가 강제하고(`missionTermsProblem`), 체인 상한이 마지막에 막는다.
 */
export async function payJoinMissions(chain: ChainCampaign, recipient: Address): Promise<PayoutResult[]> {
  /* 확인된 사람(평판 모집)에게만. 예치 경로가 막지만 다른 경로로 만든 캠페인도 있을 수 있다 (M3 리뷰 M8) */
  if (chain.access !== 2) return [];
  const metas = await readCampaignMetasFor(chain, sources());
  if (!metas) return [];
  const out: PayoutResult[] = [];
  for (const termId of chain.terms.keys()) {
    const mission = verifiedMission(chain, metas, termId);
    if (mission?.template !== "join") continue;
    if (termUnpayable(chain, termId, mission)) continue;
    if (!(await hasRoom(chain.id, termId, recipient, 1))) continue;
    out.push(await payMission({chain, termId, recipient, mission, evidence: `join:${recipient.toLowerCase()}`}));
  }
  return out;
}

/* ─────────────────────────── referral ─────────────────────────── */

/**
 * 친구 초대. 기준 트윗(`sourceTermId`)이 지급된 직후 부른다.
 *
 * 초대 기록은 서버 DB 가 아니라 **피초대자의 트윗에 있다** — 글에 태그된 핸들 중
 * 이 캠페인 참여자인 첫 사람이 초대자다 (MISSIONS.md M5).
 *
 * 빼는 핸들: 본인 · 기준 미션이 요구한 필수 태그(프로젝트 계정). 필수 태그를 세면 프로젝트
 * 계정을 가진 지갑이 모든 초대를 가져간다.
 *
 * 한 글에서 한 명 · 피초대자 한 명은 기준 미션 1인 1회라 두 번 셀 수 없다 · 같은 글로는
 * 한 번만 발급한다 (`ref:<글 id>` 근거).
 */
export async function payReferral(input: {
  chain: ChainCampaign;
  sourceTermId: number;
  invitee: Address;
  inviteeHandle: string;
  postText: string;
  postId: string;
  /** 지급 경로가 이미 읽은 메타. 넘기면 다시 훑지 않는다 */
  metas?: CampaignMeta[];
  /** 피초대자가 받은 기준 어테스테이션. 초대 어테스테이션의 refUID 로 걸어 "누구를 데려왔나" 를 남긴다 */
  sourceUid?: Hex;
}): Promise<ReferralOutcome> {
  const {chain, sourceTermId} = input;
  if (chain.access !== 2) return NONE;
  const metas = input.metas ?? (await readCampaignMetasFor(chain, sources()));
  if (!metas) return RETRY;

  /*
   * 같은 기준의 초대 항목이 여럿일 수 있다 — 상한이 체인에 고정돼 있어 상한을 풀려면 무제한 항목을
   * 더 붙인다 (#15 의 2번 상한 10 → 무제한 항목). 체인 해시와 맞는 메타로 판정한 것만 센다.
   */
  const verified = chain.terms.map((_, i) => ({mission: verifiedMission(chain, metas, i) ?? undefined}));
  const group = referralGroup(verified, sourceTermId);
  if (group.length === 0) return NONE;
  /*
   * 트윗 초대와 친구 유지 보너스는 같은 글이다. v2 는 같은 일을 **캠페인 안에서** 한 번만 받으므로
   * 열쇠를 갈라 둔다 — 같으면 유지 보너스가 "이미 적립됨" 으로 막힌다.
   */
  const sourceIsKeep = verifiedMission(chain, metas, sourceTermId)?.template === "keep_post";
  const evidence = `${sourceIsKeep ? "refkeep" : "ref"}:${input.postId}`;
  const key = `${chain.id}:${group.join(",")}:${evidence}`;

  /*
   * 같은 글의 초대는 한 번에 하나만 판정한다 (리뷰 H1). 지급 경로는 초대를 기다리지 않고 던지고,
   * 이미 받은 글을 다시 내면(`cap_reached`) 또 던진다 — 두 판정이 장부에 아직 안 보이는 사이에 둘 다
   * `alreadyAttested` 를 통과하면 초대자가 두 번 받는다. 무제한 항목엔 체인 상한이라는 마지막 방어선도 없다.
   * 장부(로그 캐시)가 방금 발급한 것을 못 볼 수 있어서, 이 프로세스가 낸 것은 따로 기억한다.
   */
  return withLock(`referral:${key}`, async () => {
    if (issued.has(key)) return NONE;
    if (await alreadyAttested(chain.id, group, evidence)) return NONE;

    const source = verifiedMission(chain, metas, sourceTermId);
    const inviter =
      source?.template === "keep_post"
        ? await originalInviter(chain, verified, source.params.source as number, `ref:${input.postId}`)
        : await taggedInviter(chain, metas, source, input);
    if (typeof inviter === "object" && inviter !== null) return RETRY;
    if (!inviter) return NONE;

    /*
     * 그 사람에게 **자리가 있는 첫 항목**에서 준다 — 상한 10 이 찼으면 무제한 항목으로 넘어간다.
     * 같은 초대자의 판정은 줄을 세운다: 서로 다른 피초대자 둘이 동시에 9/10 을 보고 둘 다 상한 항목에
     * 발급하면 하나는 `UnitCapReached` 로 죽는다 (리뷰 M3). 그래도 죽으면 다음 항목으로 넘어간다.
     */
    return withLock(`referral-inviter:${chain.id}:${inviter.toLowerCase()}`, async () => {
      for (const termId of group) {
        if (termUnpayable(chain, termId, verifiedMission(chain, metas, termId))) continue;
        const room = await roomOf(chain.id, termId, inviter, Number(chain.terms[termId].maxUnits));
        /* 못 읽으면 멈춘다. 넘어가면 앞 항목에 자리가 있는데 뒤 예산을 쓴다 */
        if (room === "unreadable") return RETRY;
        if (room === "full") continue;
        const mission = verifiedMission(chain, metas, termId)!;
        issued.add(key);
        try {
          return {status: "paid", result: await payMission({chain, termId, recipient: inviter, mission, evidence, refUID: input.sourceUid})};
        } catch (err) {
          const uid = (err as {attestationUid?: Hex}).attestationUid;
          const message = (err as Error).message ?? "";
          /* v2: 체인이 이미 이 일을 받았다 — 다른 판정이 먼저 적립했다. 끝이다 */
          if (message.includes("WorkAlreadyAccrued")) return NONE;
          /* v2: 상한 · 예산에 막히면 발급 자체가 되돌려진다 (uid 없음) — 죽은 증명 없이 바로 다음 항목으로 */
          if (!uid && FALL_THROUGH.some((name) => message.includes(name))) {
            issued.delete(key);
            continue;
          }
          /* 발급 전에 실패했다 — 아무것도 안 나갔다. 다시 판정한다 */
          if (!uid) {
            issued.delete(key);
            console.error("[referral] attest failed, will retry:", (err as Error).message);
            return RETRY;
          }
          /* 상한 · 예산에 막혔다 — 이 발급은 죽은 것으로 두고 다음 항목으로 */
          if (FALL_THROUGH.some((name) => message.includes(name))) {
            markDead(uid);
            issued.delete(key);
            continue;
          }
          /* 그 밖의 지급 실패는 발급이 체인에 남아 있다 — 장부 청소가 줍는다 (`sweepOrphans`). 새로 발급하지 않는다 */
          console.error("[referral] pay failed after attest, orphan sweep will retry:", message);
          return {status: "orphaned"};
        }
      }
      return NONE;
    });
  });
}

export type ReferralOutcome = {status: "paid"; result: PayoutResult} | {status: "orphaned"} | {status: "none"} | {status: "retry"};
const NONE = {status: "none"} as const;
const RETRY = {status: "retry"} as const;

/**
 * 초대 판정을 **끝까지** 해낸다 — 읽기가 막혀 멈췄으면 시간을 두고 다시 한다.
 *
 * 지급 경로는 초대를 기다리지 않고 던진다. 전에는 신원 · 참여 · 상한을 한 번 못 읽으면 그 초대가
 * 그냥 멈췄고, 피초대자가 같은 글을 다시 내야만 다시 셌다 — 피초대자는 그럴 이유가 없다.
 * 발급까지 갔는데 지급만 실패한 것은 여기서 다루지 않는다: 체인에 남아 장부 청소가 줍는다.
 *
 * 다시 할 일은 색인기 DB(`referral-retry`)에 적는다 — 전에는 `setTimeout` 이라 재시작(배포)하면 대기 중이던 초대가
 * 사라졌다 (MISSION-GAPS.md D2). `instrumentation` 의 청소가 1분마다 때가 된 것을 꺼내 다시 판정한다(`runReferralRetries`).
 */
export function payReferralReliably(input: Parameters<typeof payReferral>[0], attempt = 0): void {
  void payReferral(input)
    .catch((err: Error) => {
      console.error("[referral] judge failed:", err.message);
      return RETRY;
    })
    .then((outcome) => {
      if (outcome.status === "retry") void queueReferralRetry(input, attempt);
    });
}

/** 다시 할 초대 한 건 — 체인 값(`ChainCampaign` · bigint)은 싣지 않고 번호만. 다시 할 때 새로 읽는다 */
interface ReferralJob {
  campaignId: number;
  sourceTermId: number;
  invitee: Address;
  inviteeHandle: string;
  postText: string;
  postId: string;
  sourceUid?: Hex;
  attempt: number;
  nextAt: number;
}

async function queueReferralRetry(input: Parameters<typeof payReferral>[0], attempt: number): Promise<void> {
  const delay = RETRY_DELAYS_MS[attempt];
  if (delay === undefined) {
    console.error(`[referral] gave up after ${attempt} retries: campaign ${input.chain.id} post ${input.postId}`);
    return;
  }
  const job: ReferralJob = {
    campaignId: input.chain.id,
    sourceTermId: input.sourceTermId,
    invitee: input.invitee,
    inviteeHandle: input.inviteeHandle,
    postText: input.postText.slice(0, 4000),
    postId: input.postId,
    sourceUid: input.sourceUid,
    attempt: attempt + 1,
    nextAt: Date.now() + delay,
  };
  /* 남은 재시도를 다 기다려도 넘지 않게 — 마지막 6시간 + 여유 */
  await kvPut("referral-retry", `${job.campaignId}:${job.sourceTermId}:${job.postId}`, job, 2 * 86_400).catch((err: Error) =>
    console.error("[referral] could not queue a retry:", err.message),
  );
}

/**
 * 때가 된 초대 재시도를 꺼내 다시 판정한다. 꺼낼 때 지운다 — 다시 막히면 `payReferralReliably` 가 다음 시도로 다시 적는다.
 * PM2 인스턴스 1 전제는 청소(`sweepOrphans`)와 같다. 같은 글은 `withLock` · 장부(`alreadyAttested`)가 한 번만 발급하게 막는다.
 */
export async function runReferralRetries(now = Date.now()): Promise<number> {
  const due = (await kvList<ReferralJob>("referral-retry")).filter((r) => r.value.nextAt <= now);
  let ran = 0;
  for (const {key, value: job} of due) {
    await kvDelete("referral-retry", key);
    const chain = await readChainCampaign(job.campaignId);
    if (!chain) {
      /* 체인을 못 읽었다 — 이 시도는 실패로 치고 다음 간격으로 */
      await kvPut("referral-retry", key, {...job, attempt: job.attempt + 1, nextAt: now + (RETRY_DELAYS_MS[job.attempt] ?? 0)}, 2 * 86_400);
      continue;
    }
    payReferralReliably({chain, sourceTermId: job.sourceTermId, invitee: job.invitee, inviteeHandle: job.inviteeHandle, postText: job.postText, postId: job.postId, sourceUid: job.sourceUid}, job.attempt);
    ran++;
  }
  return ran;
}
/* 1분 · 5분 · 30분 · 2시간 · 6시간. 쿼터(24초) · 색인 서버 재시작(수십 초) · RPC 장애(수십 분)를 넘긴다 */
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 6 * 3_600_000];

/** 상한 · 예산 때문에 이 항목으론 안 되지만 다음 항목으론 될 수 있는 실패 */
const FALL_THROUGH = ["UnitCapReached", "TermBudgetExhausted"];
/** 이 프로세스가 발급한 초대 — 장부가 따라잡기 전의 중복을 막는다. 프로세스마다 따로 산다 (`locks.ts` 와 같은 한계) */
const issued = new Set<string>();

/** 피초대자의 기준 트윗에 태그된 첫 시즌 참여자 (MISSIONS.md M5). 본인 · 필수 태그는 건너뛴다 */
async function taggedInviter(
  chain: ChainCampaign,
  metas: CampaignMeta[],
  source: Mission | null,
  input: {invitee: Address; inviteeHandle: string; postText: string},
): Promise<Address | null | typeof RETRY> {
  const required = new Set(
    (source?.rules ?? []).flatMap((r) => r.params?.handles ?? []).map((h) => `@${h.replace(/^@/, "").toLowerCase()}`),
  );
  const self = `@${input.inviteeHandle.replace(/^@/, "").toLowerCase()}`;
  for (const handle of taggedHandles(input.postText)) {
    if (handle === self || required.has(handle)) continue;
    /*
     * 못 읽으면 **다음 태그로 넘어가지 않고 멈춘다.** 넘어가면 "첫 참여자가 초대자" 가 깨져
     * 엉뚱한 사람이 받는다 (M3 리뷰 M2). 멈춘 초대는 같은 글을 다시 내면 다시 센다.
     */
    const owned = await handleOwner("X", handle.slice(1));
    if (owned.status !== "ok") return RETRY;
    if (!owned.owner) continue;
    if (owned.owner.toLowerCase() === input.invitee.toLowerCase()) continue;
    /* 초대자는 이 캠페인 참여자여야 한다. 아니면 다음 태그를 본다 */
    const membership = await readMembership(chain.id, owned.owner);
    if (!membership) return RETRY;
    if (!membership.joined) continue;
    return owned.owner;
  }
  return null;
}

/**
 * 유지 연동 초대의 받는 사람 — **트윗 때 초대 보상을 받은 그 사람**이다 (리뷰 M4). 지금 글을 다시 읽어
 * 태그를 고르면, 그 사이 늦게 참여한 사람이나 핸들을 넘겨받은 사람이 받는다. 트윗 초대가 없었으면 없다.
 */
async function originalInviter(
  chain: ChainCampaign,
  verified: {mission?: Mission}[],
  tweetTermId: number,
  evidence: string,
): Promise<Address | null> {
  /*
   * 지급 대기 중인 트윗 초대도 받는 사람은 이미 정해져 있다 (발급 때 고정된다). 지급된 것만 보면
   * 트윗 초대가 장부 청소를 기다리는 사이 유지 보너스가 청구될 때 초대분이 조용히 빠졌다.
   */
  const found = await findPaidEvidence(chain.id, referralGroup(verified, tweetTermId), evidence, {includePending: true});
  return found?.recipient ?? null;
}

/* ─────────────────────────── keep_post ─────────────────────────── */

export type KeepCheck =
  | {ok: true; sourceTermId: number}
  | {ok: false; status: "keep_not_paid" | "keep_too_early"; availableAt?: number};

/**
 * 게시 유지 보너스를 줄 수 있는가. 글이 지금 살아 있고 규칙을 통과하는지는 부르는 쪽
 * (`/api/payout`)이 이미 봤다. 여기서는 **그 글로 기준 미션을 받았고, 기간이 지났는가** 만 본다.
 *
 * 기간은 기준 미션 어테스테이션의 발급 시각부터 센다 — 지급 직전에 발급되므로 사실상 지급 시각이다.
 */
export async function checkKeepPost(input: {
  campaignId: number;
  recipient: Address;
  mission: Mission;
  postId: string;
}): Promise<KeepCheck> {
  const sourceTermId = input.mission.params.source as number;
  const days = input.mission.params.days as number;
  const paid = await findPaidPost(input.recipient, input.campaignId, sourceTermId, input.postId, "tweet");
  if (!paid) return {ok: false, status: "keep_not_paid"};
  const availableAt = paid.time + days * 86_400;
  if (Date.now() / 1000 < availableAt) return {ok: false, status: "keep_too_early", availableAt};
  return {ok: true, sourceTermId};
}

/**
 * 이 항목이 아직 돈을 낼 수 있는가 — 가스를 쓰기 전에 본다 (M4 리뷰 M4).
 *
 * 마감 + 청구 유예가 지났거나, 취소됐거나, 남은 예산이 한 건 값보다 적으면 `pay()` 가 되돌린다.
 * 그걸 모르고 발급하면 신원 · 성과 어테스테이션 가스만 쓰고, 그 어테스테이션은 장부에 남아
 * 계속 재지급을 시도한다.
 */
export function termUnpayable(
  chain: ChainCampaign,
  termId: number,
  /** 넘기면 미션의 공개 기간(`opensAt` · `closesAt`)도 본다 — 주간 미션은 그 주에만 받는다 */
  mission?: Mission | null,
): "campaign_closed" | "budget_exhausted" | "not_open" | "mission_closed" | null {
  if (chain.cancelled || Date.now() / 1000 > chain.deadline + chain.claimGrace) return "campaign_closed";
  if (mission) {
    const win = windowUnpayable(mission, Date.now() / 1000);
    if (win) return win;
  }
  /* v2 로 옮겨 내린 v1 캠페인 — 새 지급을 내지 않는다 (ESCROW-V2.md D4) */
  if (RETIRED_CAMPAIGN_IDS.has(chain.id)) return "campaign_closed";
  if (isRetiredTerm(chain.id, termId)) return "mission_closed";
  const t = chain.terms[termId];
  if (!t || t.budgetRaw - t.spentRaw < t.unitPriceRaw) return "budget_exhausted";
  return null;
}
