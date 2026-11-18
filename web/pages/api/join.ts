import type {NextApiRequest, NextApiResponse} from "next";
import {creditPendingAfterJoin} from "@/lib/server/joinCredit";
import type {Address} from "viem";
import {RETIRED_CAMPAIGN_IDS} from "@/lib/chain";
import {markJoined} from "@/lib/server/recentJoins";
import {b32ToString} from "@/lib/chain/campaignMeta";
import {adapterForOnchain} from "@/lib/observe";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {isVerified, mismatchedGates, unverifiedGates} from "@/lib/core/qualification";
import {attestorReady, joinOnchain, revertCode} from "@/lib/server/attestor";
import {resolveQualification} from "@/lib/server/qualification";
import {readSession, requireSession} from "@/lib/server/session";
import {withLock} from "@/lib/server/locks";
import {admitWallet} from "@/lib/server/walletGate";
import {payOrphans} from "@/lib/server/ledger";
import {payJoinMissions} from "@/lib/server/missions";

/**
 * 캠페인 참여를 온체인에 올린다.
 *
 * 전에는 `참여하기`를 눌러도 아무 일도 일어나지 않고, 지급할 때가 되어서야
 * `joinCampaign`이 나갔다. 그래서 광고주가 "지금 몇 명이 잡았나"를 체인에서 볼 수
 * 없었다 — 참여자 수가 크리에이터 브라우저에만 있었다.
 *
 * ⚠️ **요청 본문에 자격 값이 없다.** 받을 주소는 세션에서, 팔로워·플랫폼은 서버가
 * 직접 읽는다 (`lib/server/qualification.ts`). 전에는 본문의 `credential` 을 그대로
 * 어테스테이션에 서명해서, 팔로워를 999,999 로 적어 보내면 통과했다.
 *
 * 캠페인이 조건으로 거는 값을 서버가 확인하지 못하면 참여를 거절한다 — 확인하지
 * 않은 것을 확인했다고 선언하지 않는다.
 */

interface Body {
  campaignId?: unknown;
}

/** 같은 사람 · 같은 캠페인의 참여를 줄 세운다 — 참여 보상을 두 번 발급하지 않게 (`payout.ts` 와 같은 이유) */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const who = readSession(req)?.address?.toLowerCase() ?? "anon";
  return withLock(`join:${who}:${String((req.body ?? {}).campaignId)}`, () => handle(req, res));
}

async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;

  if (!attestorReady()) {
    /* 설정이 없으면 화면 참여만 한다. 거짓 트랜잭션을 만들지 않는다 */
    return res.status(200).json({status: "disabled", code: "attestor_disabled"});
  }
  if (!session.address) {
    return res.status(400).json({error: "no payout address in session", code: "no_session_address"});
  }

  const {campaignId} = (req.body ?? {}) as Body;
  if (typeof campaignId !== "number") {
    return res.status(400).json({error: "campaignId is required"});
  }
  /* 체인을 읽기 전에 — 파밍 요청이 RPC 쿼터까지 먹지 않게 (`walletGate.ts`) */
  const gate = await admitWallet(req, session.address);
  if (!gate.ok) return res.status(200).json({status: "rejected", code: gate.code});

  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "no such campaign on chain"});
  /* 내린 캠페인에 참여를 올리면 가스만 쓰고 지급은 막혀 있다 */
  if (RETIRED_CAMPAIGN_IDS.has(campaignId)) return res.status(200).json({status: "campaign_closed", code: "campaign_closed"});
  void payOrphans(session.address as Address).catch(() => {});

  const el = {
    minTemp: chain.eligibility.minScore / 10,
    minFollowers: chain.eligibility.minFollowers,
    category: b32ToString(chain.eligibility.category),
    platform: b32ToString(chain.eligibility.platform),
  };

  /* 캠페인이 매체를 걸었으면 그 매체의 신원을 근거로 삼는다 */
  const q = await resolveQualification(session, {platform: el.platform});
  if (q.unreadable) {
    /*
     * 인증 기록을 못 읽었다. 이걸 미확인으로 눕히면 이미 인증한 사람에게
     * "계정을 인증해 주세요" 를 띄우게 된다 — 시키는 대로 해도 안 풀린다.
     */
    return res.status(200).json({status: "unavailable", code: "identity_unreadable"});
  }

  /*
   * 캠페인이 요구하는 매체의 **코드**. 화면이 `platformName` 으로 옮긴다 —
   * 온체인 표기(`NaverBlog`)를 그대로 보내면 사전에 그 키가 없어 원문이 흘러 나간다.
   */
  const wantPlatform = el.platform
    ? (adapterForOnchain(el.platform)?.platform ?? el.platform)
    : "";

  /*
   * 값은 확인했는데 조건과 다른 경우를 먼저 거른다.
   *
   * ⚠️ 실제로 여기에 걸리는 경우는 드물다 — 바로 위 `resolveQualification` 이
   * 요구 매체의 신원만 근거로 고르기 때문에(`pick`), 다른 매체만 인증한 사람은
   * `mismatch` 가 아니라 아래의 `unverifiable` 로 떨어진다. 그래도 남겨 둔다:
   * 근거를 고르는 규칙이 바뀌어도 체인까지 가서 `PlatformMismatch` 로 되돌아오지는
   * 않게 하는 자리다 (되돌아올 때는 이미 어테스테이션 발급 가스를 쓴 뒤다).
   */
  const wrong = mismatchedGates(el, q.set);
  if (wrong.length > 0) {
    return res.status(200).json({
      status: "mismatch",
      fields: wrong.map((g) => g.field),
      code: "platform_mismatch",
      platform: wantPlatform,
    });
  }

  const missing = unverifiedGates(el, q.set);
  if (missing.length > 0) {
    /*
     * 무엇을 해야 하는지 적는다. "확인할 수 없다"만 쓰면 크리에이터가 할 게 없다.
     *
     * ⚠️ **"X 계정을 인증하세요" 로 고정하면 안 된다.** 이 광고가 요구하는 매체는
     * 네이버 블로그일 수도 있다 (커머스 기본값이다 · `lib/core/presets.ts`).
     * 시키는 대로 X 를 인증해도 그 광고는 계속 막힌다 — 매체를 이름으로 말한다.
     */
    /*
     * ⚠️ **미확인과 모호를 갈라야 한다.**
     *
     * 팔로워가 여기 들어오는 경로가 둘이다: 값을 아예 못 읽었거나(계정 미인증),
     * 값은 읽었는데 매체가 유효숫자로 잘라 줘서 임계값이 그 눈금 안에 든 경우다
     * (`followersAmbiguous` — TikTok 17,900 에 조건 17,900 이 그렇다). 뒤의 것은
     * 계정을 다시 인증해도 매체가 반올림해 주는 한 결과가 안 바뀌므로, "인증해
     * 주세요" 로 합치면 안내대로 해도 광고가 계속 잠긴 채로 남는다.
     */
    const needsAccount = missing.some(
      (g) =>
        (g.field === "platform" || g.field === "followers") && !isVerified(q.set[g.field].source),
    );
    const ambiguous = missing.some((g) => g.field === "followers" && isVerified(q.set.followers.source));
    return res.status(200).json({
      status: "unverifiable",
      /*
       * 항목 이름이 아니라 **필드 코드**를 돌려준다. 화면이 `gateLabel` 로 옮긴다 —
       * 여기서 이름을 만들면 영어 화면에 한국어 항목명이 실린다.
       */
      fields: missing.map((g) => g.field),
      code: needsAccount
        ? wantPlatform
          ? "verify_platform"
          : "unverifiable_platform"
        : ambiguous
          ? "followers_ambiguous"
          : "unverifiable_other",
      platform: wantPlatform,
    });
  }

  try {
    const result = await joinOnchain({
      campaignId,
      influencer: session.address as Address,
      credential: {
        score: q.set.score.value,
        followers: q.set.followers.value,
        category: q.set.category.value,
        platform: q.set.platform.value,
      },
      sourceHash: q.sourceHash,
    });
    /*
     * 참여 보상 미션이 있으면 그 자리에서 준다. 이미 받았으면 건너뛴다. 실패해도 참여는
     * 되돌리지 않는다 — 발급 뒤 지급만 실패한 몫은 장부가 다음 청구 때 줍는다.
     * Open 캠페인(참여 기록 없음)도 같다 — 참여 버튼이 곧 시즌 입장이다.
     */
    if (result.skipped !== "not_reputation") markJoined(campaignId, session.address);
    const rewards = await payJoinMissions(chain, session.address as Address).catch((err: Error) => {
      console.error("[api/join] join reward failed:", err.message);
      return [];
    });
    const rewardTx = rewards.map((r) => r.payTx);
    /* 연결해 둔 텔레그램 · 디스코드로 시즌 참여 전에 들어간 그룹 · 서버 — 지금 적립한다 (§3.8 의 6) */
    await creditPendingAfterJoin(session.address as Address, chain).catch((err: Error) => console.error("[api/join] pending join credit failed:", err.message));
    if (result.skipped === "not_reputation") {
      return res.status(200).json({status: "skipped", code: "not_reputation", rewardTx});
    }
    if (result.already) return res.status(200).json({status: "already", rewardTx});
    return res.status(200).json({
      status: "joined",
      joinTx: result.joinTx,
      rewardTx,
      /* 화면이 "팔로워 N명으로 확인됐어요" 를 쓸 수 있게 돌려준다 */
      followers: q.set.followers.source === "platform_api" ? q.set.followers.value : null,
    });
  } catch (err) {
    const message = (err as Error).message ?? "failed to join";
    /* 아는 이름이면 코드로 넘긴다. 모르면 원문 — 번역할 수 없는 문장이다 */
    return res.status(200).json({
      status: "failed",
      code: revertCode(message),
      reason: message.slice(0, 200),
    });
  }
}
