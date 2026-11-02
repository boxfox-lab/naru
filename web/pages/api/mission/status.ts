import type {NextApiRequest, NextApiResponse} from "next";
import {recentlyJoined} from "@/lib/server/recentJoins";
import type {Address} from "viem";
import {isAddress, isV2} from "@/lib/chain";
import {readClaimable, readMembership, readUnitsClaimed} from "@/lib/chain/onchain";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {readCampaignMetasFor} from "@/lib/chain/onchain";
import {paidInvites, readPerfAttestations, isUsed} from "@/lib/server/ledger";
import {identitiesForDisplay} from "@/lib/server/identityIndex";
import {myRanks, type MyRank} from "@/lib/server/projectPage";
import {verifiedMission} from "@/lib/server/missions";
import {readSession} from "@/lib/server/session";
import {findIdentities} from "@/lib/server/identity";
import {TELEGRAM_USER_PLATFORM} from "@/lib/server/telegram";
import {DISCORD_USER_PLATFORM} from "@/lib/server/discord";
import {fetchEarnedFor, fetchProgress, INDEXER_ENABLED} from "@/lib/server/indexer";
import {blockTime} from "@/lib/chain";
import {dailyKey, streakFromDays} from "@/lib/core/mission";
import {readStreak} from "@/lib/server/streak";
import {sources} from "@/lib/server/campaignCache";

/**
 * 지금 보는 사람의 미션 진행 — `GET /api/mission/status?c=11&c=12` (PROJECT-PAGES.md §6.1).
 *
 * 프로젝트 페이지는 공개라 정적으로 그리고, 내 상태만 여기서 따로 읽는다. 전부 체인 값이다:
 * 참여 여부 · 항목별 받은 건수(`unitsClaimed`) · 게시 유지 보너스를 받을 수 있는 시각
 * (기준 트윗 지급 어테스테이션의 발급 시각 + 기간).
 *
 * 로그인 안 했으면 `{session: null}` — 오류가 아니다. 페이지는 그대로 보여 준다.
 */

export interface CampaignStatus {
  joined: boolean | null;
  /** 항목 번호 → 받은 건수. 못 읽었으면 null */
  claimed: Record<number, number | null>;
  /** 게시 유지 항목 번호 → 청구할 수 있는 시각(초). 기준 트윗을 아직 안 받았으면 null */
  keepAvailableAt: Record<number, number | null>;
  /** 내가 받은 초대 보상 — 누구를 데려왔나 (초대 어테스테이션의 refUID). 못 읽었으면 null */
  invites: InviteRow[] | null;
  /**
   * 매일 체크인 항목 번호 → 받은 날(`YYYYMMDD` 한국 시간). 체인 적립 이벤트의 블록 시각으로 낸다 (색인기).
   * 못 읽었으면 그 항목이 없다 — 화면은 받은 건수만 보여 준다
   */
  daily?: Record<number, string[]>;
  /**
   * 연속 보너스 항목 번호 → 지금 연속 진척. `count` 는 다음 보너스까지 쌓인 날, `left` 는 남은 날.
   * 못 읽었으면 그 항목이 없다 — 화면은 진척 없이 설명만 보여 준다 (진척을 지어내지 않는다)
   */
  streak?: Record<number, {run: number; count: number; left: number; checkedToday: boolean}>;
}

export interface InviteRow {
  /** 피초대자의 X 핸들. 옛 초대(refUID 없음)거나 신원을 못 찾으면 null */
  handle: string | null;
  termId: number;
  /** 지급 어테스테이션 발급 시각 (초) */
  at: number;
}

const MAX_CAMPAIGNS = 4;
/**
 * 사람 · 캠페인 묶음별로 잠깐 들고 있는다. 페이지를 열 때마다 · 행동할 때마다 부르므로
 * 그대로 두면 RPC 쿼터를 먹는다 (M3 코드 리뷰 H3). 행동 직후 새로고침은 `fresh=1` 로 건너뛴다.
 */
const TTL = 15_000;
const memo = new Map<string, {at: number; body: unknown}>();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({error: "GET only"});
  }
  const session = readSession(req);
  const address = session?.address;
  if (!address || !isAddress(address)) return res.status(200).json({session: null});

  const raw = req.query.c;
  const ids = [...new Set((Array.isArray(raw) ? raw : raw ? [raw] : []).map(Number))]
    .filter((n) => Number.isSafeInteger(n) && n >= 0)
    .slice(0, MAX_CAMPAIGNS);

  const key = `${address.toLowerCase()}|${ids.join(",")}|${typeof req.query.p === "string" ? req.query.p : ""}`;
  const hit = memo.get(key);
  if (hit && req.query.fresh !== "1" && Date.now() - hit.at < TTL) return res.status(200).json(hit.body);
  if (memo.size > 500) memo.clear();

  const who = address as Address;
  const campaigns: Record<number, CampaignStatus> = {};
  /* v2 캠페인의 정산 토큰 — 받을 수 있는 잔고는 토큰별이다 (ESCROW-V2.md §3.2) */
  const v2Tokens = new Set<string>();
  /*
   * 평소에는 색인기 한 번으로 참여 · 받은 건수 · 잔고를 받는다 (RPC 0번). 막 행동한 직후(`fresh=1`)는
   * 색인 틱(30초)이 아직 안 돌았을 수 있어 체인을 직접 읽는다 — "받았는데 안 받은 것으로 보임" 을 피한다.
   * 색인기가 없거나 실패하면 전처럼 RPC 로 간다.
   */
  const fresh = req.query.fresh === "1";
  /*
   * 행동 직후라도 **방금 한 항목만** 체인에서 다시 읽는다 (`fc` 캠페인 · `ft` 항목). 전부 다시 읽으면 행동 한 번에 항목 수만큼
   * RPC 가 나가고, 여럿이 동시에 움직이는 순간(시즌 공유 직후) 그것만으로 쿼터가 찬다. 초점이 없으면 전부 다시 읽는다(옛 화면).
   */
  const fc = Number(req.query.fc);
  const ft = req.query.ft === undefined ? undefined : Number(req.query.ft);
  const hasFocus = fresh && Number.isSafeInteger(fc);
  const freshFor = (id: number, termId?: number) => fresh && (!hasFocus || (fc === id && (ft === undefined || termId === undefined || ft === termId)));
  const indexed = !INDEXER_ENABLED || ids.length === 0 ? null : await fetchProgress(who, ids).catch(() => null);
  /*
   * 행동 직후(`fresh`)에도 색인기를 같이 본다. 체인 읽기가 몇 블록 뒤처진 노드에 걸리면 방금 받은 것이 빠진 값이 온다
   * (실체인 QA #1000008: 지급 직후 받은 건수 0 · 잔고 6, 색인기는 1 · 15). 참여 · 받은 건수는 한 방향으로만 변하므로
   * 둘 중 큰 쪽이 맞다.
   */
  try {
    let ledger: Awaited<ReturnType<typeof readPerfAttestations>> | null = null;

    for (const id of ids) {
      const chain = await readChainCampaign(id);
      if (!chain) continue;
      if (isV2(id)) v2Tokens.add(chain.token.toLowerCase());
      const metas = (await readCampaignMetasFor(chain, sources())) ?? [];
      const membership =
        chain.access !== 2 ? null : indexed?.joined[id] || recentlyJoined(id, who) ? {joined: true} : !freshFor(id) && indexed ? {joined: false} : await readMembership(id, who);
      const status: CampaignStatus = {
        joined: chain.access === 2 ? (membership ? membership.joined : null) : true,
        claimed: {},
        keepAvailableAt: {},
        invites: [],
      };
      const referralTerms: number[] = [];
      let earned: Awaited<ReturnType<typeof fetchEarnedFor>> | undefined;
      for (const termId of chain.terms.keys()) {
        const fromIndex = indexed?.units[id]?.[termId];
        if (indexed && !freshFor(id, termId)) status.claimed[termId] = fromIndex ?? 0;
        else {
          const onChain = await readUnitsClaimed(id, termId, who);
          status.claimed[termId] = onChain === null ? (fromIndex ?? null) : Math.max(onChain, fromIndex ?? 0);
        }
        const mission = verifiedMission(chain, metas, termId);
        if (mission?.template === "daily_checkin" && INDEXER_ENABLED && isV2(id)) {
          try {
            const rows = (earned ??= await fetchEarnedFor(id, who, true)).filter((r) => r.termId === termId);
            status.daily = {...status.daily, [termId]: rows.map((r) => dailyKey(blockTime(r.blockNumber) * 1000))};
          } catch {
            /* 못 읽으면 날짜 없이 — 받은 건수는 위에서 따로 왔다 */
          }
        }
        if (mission?.template === "daily_streak" && isV2(id)) {
          const days = Number(mission.params.days);
          const source = Number(mission.params.source);
          const today = dailyKey(Date.now());
          try {
            if (!INDEXER_ENABLED) throw new Error("no indexer");
            /* 색인기 날짜로 센다 — RPC 0번. 방금 체크인했으면(`fresh`) 색인 틱 전이라 체인으로 */
            if (freshFor(id)) throw new Error("fresh");
            const rows = (earned ??= await fetchEarnedFor(id, who, true));
            const day = (r: {blockNumber: Parameters<typeof blockTime>[0]}) => dailyKey(blockTime(r.blockNumber) * 1000);
            const progress = streakFromDays(rows.filter((r) => r.termId === source).map(day), rows.filter((r) => r.termId === termId).map(day), days, today);
            status.streak = {...status.streak, [termId]: progress};
          } catch {
            const progress = await readStreak(chain, who, days, today);
            if (progress) status.streak = {...status.streak, [termId]: progress};
          }
        }
        if (mission?.template === "referral") {
          /* 못 읽었으면 "아직 없음" 이 아니라 "못 읽음" 이다 (리뷰 L7) */
          if (status.claimed[termId] === null) status.invites = null;
          else if (status.claimed[termId]) referralTerms.push(termId);
        }
        if (mission?.template !== "keep_post") continue;
        try {
          ledger ??= await readPerfAttestations();
          const source = mission.params.source as number;
          const days = mission.params.days as number;
          let at: number | null = null;
          for (const a of ledger) {
            if (a.revoked || a.campaignId !== id || a.termId !== source) continue;
            if (a.recipient.toLowerCase() !== who.toLowerCase()) continue;
            if (await isUsed(a.uid)) at = a.time + days * 86_400;
          }
          status.keepAvailableAt[termId] = at;
        } catch {
          status.keepAvailableAt[termId] = null;
        }
      }
      /* 받은 초대가 있을 때만 장부를 연다 — 대부분의 사람은 0 이다 */
      if (referralTerms.length > 0 && status.invites !== null) {
        try {
          const rows = await paidInvites(who, id, referralTerms);
          const handles = await handleMap();
          status.invites = rows.map((r) => ({handle: r.invitee ? (handles.get(r.invitee.toLowerCase()) ?? null) : null, termId: r.termId, at: r.time}));
        } catch {
          status.invites = null;
        }
      }
      campaigns[id] = status;
    }
  } catch {
    /* 못 읽었다. 화면은 상태 없이 그린다 — 500 으로 터뜨리지 않는다 (M3 코드 리뷰 M5) */
    return res.status(200).json({session: {address, xHandle: session?.xHandle ?? null}, campaigns: {}, unreadable: true});
  }

  /* 내 순위 — 프로젝트 페이지가 `p=<slug>` 를 준다. 못 읽으면 빼고 보낸다 (순위는 곁가지다) */
  const slug = typeof req.query.p === "string" ? req.query.p : "";
  let ranks: MyRank[] | null = null;
  if (slug) ranks = await myRanks(slug, address).catch(() => null);

  /* 받을 수 있는 잔고. 못 읽은 토큰은 null — 0 과 섞지 않는다 */
  const claimable = await Promise.all(
    [...v2Tokens].map(async (token) => {
      /* 잔고는 받으면 줄어 한 방향이 아니다 — 행동 직후엔 체인 값을 쓴다 */
      const fromIndex = indexed?.claimable.find((c) => c.token === token);
      if (fromIndex && !fresh) return {token, raw: fromIndex.raw};
      const raw = await readClaimable(who, token as Address);
      return {token, raw: raw === null ? null : raw.toString()};
    }),
  );

  /* 텔레그램 · 디스코드를 이 지갑에 묶었나 — 가입 미션 모달이 "연결하기" 와 "들어가기" 를 가른다 (§4.5). 못 읽으면 null */
  const mine = await findIdentities(who).catch(() => ({status: "unreadable" as const}));
  const linked =
    mine.status === "ok"
      ? {telegram: mine.identities.some((i) => i.platform === TELEGRAM_USER_PLATFORM), discord: mine.identities.some((i) => i.platform === DISCORD_USER_PLATFORM)}
      : null;

  const body = {session: {address, xHandle: session?.xHandle ?? null}, campaigns, ranks, claimable, linked};
  memo.set(key, {at: Date.now(), body});
  return res.status(200).json(body);
}

async function handleMap(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const id of await identitiesForDisplay()) {
    if (id.platform.toLowerCase() === "x") out.set(id.address.toLowerCase(), id.handle.replace(/^@/, ""));
  }
  return out;
}
