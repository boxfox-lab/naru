import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {b32ToString, campaignFromChain, metaVerified, termVerified} from "@/lib/chain/campaignMeta";
import {isAddress} from "@/lib/chain";
import {checkBrief, type PostContext} from "@/lib/core/brief";
import {resolveEngage} from "@/lib/server/engage";
import {missionHash, POST_TEMPLATES, postInWindow, windowUnpayable} from "@/lib/core/mission";
import {findPaidPost, payOrphans, postWorkKey} from "@/lib/server/ledger";
import {checkKeepPost, payReferralReliably, termUnpayable} from "@/lib/server/missions";
import {
  isVerified,
  mismatchedGates,
  unverifiedGates,
  type QualificationSource,
} from "@/lib/core/qualification";
import {routePostUrl} from "@/lib/observe";
import type {ObserveAdapter} from "@/lib/observe/types";
import {findIdentities, type Identity} from "@/lib/server/identity";
import {handleOwner} from "@/lib/server/identityIndex";
import {readCampaignMetasFor, readMembership, readUnitsClaimed} from "@/lib/chain/onchain";
import {readChainCampaign} from "@/lib/server/chainCampaign";
import {attestorReady, payOnchain, revertCode} from "@/lib/server/attestor";
import {resolveQualification} from "@/lib/server/qualification";
import {readSession, requireSession, type Session} from "@/lib/server/session";
import {withLock} from "@/lib/server/locks";
import {postProof, recordPostProof} from "@/lib/server/postProof";
import {sources} from "@/lib/server/campaignCache";
import {admitWallet} from "@/lib/server/walletGate";
import {xAccountOf, xAccountWorkKey} from "@/lib/server/xAccount";

/**
 * 게시물이 확인되면 온체인으로 지급한다.
 *
 * 흐름: 주소를 **여기서 다시 관측**한다 → 성과 어테스테이션 발급 → `pay()`.
 * 클라이언트가 보낸 관측 결과를 믿지 않는다. 돈이 나가는 판정이라 근거는
 * 서버가 직접 만든 것이어야 한다.
 *
 * 같은 이유로 **받는 주소와 계정도 본문에서 받지 않는다.** 주소는 세션에서 꺼내고
 * (서버가 서명으로 확인한 것), 계정은 **체인의 신원 기록**에서 읽는다. 전에는
 * 본문에서 받아서, 주소와 캠페인 번호만 알면 남의 게시물로 자기 지갑에 지급을
 * 유발할 수 있었다.
 *
 * ⚠️ **매체는 주소의 호스트에서 고른다** (`routePostUrl`). 그리고 캠페인이 조건으로
 * 건 매체와 같아야 한다 — 다르면 관측 전에 끝낸다. 예전에는 체인까지 가서
 * `PlatformMismatch` 로 되돌아왔고, 그때는 이미 어테스테이션 발급 가스를 쓴 뒤였다.
 */

/** 작성자 대조에 쓸 계정. 불변 식별자가 없는 옛 기록은 핸들로만 대조한다 */
interface LinkedAuthor {
  authorId: string | null;
  handle: string;
}

/**
 * 이 지갑이 이 매체에서 "내가 올린 글" 이라고 말할 수 있는 계정을 고른다.
 *
 * 근거는 체인의 신원 기록이다. 다만 그것만 보면 **참여는 되는데 지급만 안 되는**
 * 비대칭이 생긴다: `/api/session/link` 는 소유 증명을 끝낸 뒤 `issueIdentity` 가
 * 가스 부족·RPC 오류로 실패하면 `onchain: false` 로 연결만 알리고 쿠키에 핸들을
 * 남기는데, `resolveQualification` 은 바로 그 경우를 위해 쿠키 폴백을 두고 있어서
 * `/api/join` 은 온체인에 올라간다. 여기서만 `no_account_link` 로 끝내면
 * 크리에이터는 "인증해 주세요" 를 받고, 시키는 대로 다시 인증해도 `issueIdentity`
 * 가 계속 실패하는 한 같은 자리에 멈춘다.
 *
 * 쿠키가 말할 수 있는 매체는 X 하나뿐이다 — `link.ts` 가 X 만 쿠키에 넣는다.
 */
async function linkedAuthor(
  adapter: ObserveAdapter,
  identities: Identity[],
  session: Session,
  recipient: string,
): Promise<LinkedAuthor | null> {
  const want = adapter.onchain.trim().toLowerCase();
  const identity = identities.find((i) => i.platform.trim().toLowerCase() === want);
  if (identity) return {authorId: identity.authorId, handle: identity.handle};

  if (want !== "x" || !session.xHandle) return null;

  /*
   * ⚠️ **쿠키를 쓰기 전에 이 핸들의 주인을 체인에 다시 묻는다.**
   *
   * 쿠키는 발급 시점의 사실이고 그대로 남는다. 그 사이에 다른 지갑이 같은 계정을
   * 제대로 묶었으면, 쿠키를 그냥 믿을 때 한 계정으로 두 지갑이 각각 대금을 받는다
   * (`link.ts` 가 잠금까지 걸어 막고 있는 바로 그것이다).
   *
   * 못 읽으면 쓰지 않는다 — 인증은 다시 하면 되지만 잘못 지급하면 되돌릴 경로가
   * 없다. `link.ts` 의 중복 검사와 같은 방향으로 닫는다.
   */
  const owned = await handleOwner(adapter.onchain, session.xHandle);
  if (owned.status !== "ok") return null;
  if (owned.owner && owned.owner.toLowerCase() !== recipient.toLowerCase()) return null;

  /* 옛 X 어테스테이션과 같다 — 불변 식별자가 없으니 핸들로 대조한다 */
  return {authorId: null, handle: session.xHandle};
}

interface Body {
  url?: unknown;
  campaignId?: unknown;
  termId?: unknown;
  units?: unknown;
}

/**
 * 같은 사람 · 같은 항목의 청구를 줄 세운다. 동시에 두 번 누르면 둘 다 상한 검사를 통과해 둘 다
 * 발급하고, 체인은 하나만 지급한다 — 나머지는 가스만 쓰고 장부에 쌓인다 (M3 코드 리뷰 M7).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const who = readSession(req)?.address?.toLowerCase() ?? "anon";
  const body = (req.body ?? {}) as Body;
  return withLock(`claim:${who}:${String(body.campaignId)}:${String(body.termId)}`, () => handle(req, res));
}

async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;

  if (!attestorReady()) {
    /* 설정이 없으면 조용히 거절한다. 화면은 표본 정산으로 계속 간다 */
    return res.status(200).json({status: "disabled", code: "attestor_disabled"});
  }

  /* 돈이 갈 곳은 세션에 서명으로 묶인 주소뿐이다 */
  const recipient = session.address;
  if (!recipient || !isAddress(recipient)) {
    return res.status(400).json({error: "no payout address in session", code: "no_session_address"});
  }

  const {url, campaignId, termId, units} = (req.body ?? {}) as Body;

  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({error: "post url is required"});
  }
  /*
   * 숫자인지만 보면 부족하다. 이 둘은 그대로 `BigInt` 로 바뀌어 uint256 자리에
   * 들어간다 — 음수나 소수면 체인 호출이 터지고, 크리에이터에게는 번역할 수 없는
   * 원문 오류가 뜬다. 그건 서버가 걸렀어야 할 입력이다 (2026-08-07).
   */
  const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
  if (!isIndex(campaignId)) {
    return res.status(400).json({error: "campaignId must be a non-negative integer"});
  }
  if (!isIndex(termId)) {
    return res.status(400).json({error: "termId must be a non-negative integer"});
  }

  const routed = routePostUrl(url);
  if (!routed.ok) {
    /* 주소가 틀린 건 관측 실패가 아니다. 고쳐서 다시 넣으면 된다 */
    return res.status(400).json({error: "could not read that link", code: routed.code});
  }
  const {adapter} = routed;

  /*
   * 캠페인이 건 매체와 다르면 여기서 끝낸다.
   *
   * 조건을 안 걸었으면(빈 값) 아무 매체나 받는다 — 컨트랙트도 그렇게 본다.
   */
  const chain = await readChainCampaign(campaignId);
  if (!chain) return res.status(400).json({error: "no such campaign on chain"});
  /* 지난번에 발급만 되고 못 받은 몫부터 준다 (장부 · PROJECT-PAGES.md §4.4). 이번 청구를 기다리게 하지 않는다 */
  void payOrphans(recipient as Address).catch(() => {});
  /* 돈을 낼 수 없는 항목이면 관측 · 발급 가스를 쓰기 전에 끝낸다 (M4 리뷰 M4) */
  const unpayable = termUnpayable(chain, termId);
  if (unpayable) return res.status(200).json({status: unpayable, code: unpayable});

  const wantPlatform = b32ToString(chain.eligibility.platform);
  if (wantPlatform && wantPlatform.toLowerCase() !== adapter.onchain.toLowerCase()) {
    return res.status(200).json({status: "platform_mismatch", code: "platform_mismatch"});
  }

  /*
   * 이 매체의 계정이 이 지갑에 묶여 있어야 한다. 없으면 "이 사람이 올렸다" 를
   * 말할 수 없어 지급하지 않는다.
   *
   * ⚠️ 근거는 체인이다. 쿠키(`session.xHandle`)를 보면 세션이 만료된 크리에이터가
   * 이미 인증했는데도 지급에서 막힌다.
   */
  const lookup = await findIdentities(recipient as Address);
  if (lookup.status === "unreadable") {
    /*
     * 못 읽은 것을 "안 묶여 있음" 으로 바꾸지 않는다. 바꾸면 이미 인증한 사람에게
     * 다시 인증하라고 말하게 되고, 시키는 대로 해도 원인과 무관해서 안 풀린다.
     */
    return res.status(200).json({status: "identity_unreadable", code: "identity_unreadable"});
  }
  const author = await linkedAuthor(adapter, lookup.identities, session, recipient);
  if (!author) {
    /*
     * ⚠️ 상태 이름이 `no_x_link` 였다. 화면이 그 이름으로 분기해서 "X 계정 연결을
     * 확인하지 못했어요" 를 띄웠는데, 없는 건 이 광고가 요구하는 매체의 계정이지
     * X 가 아니다 — 시키는 대로 X 를 다시 연결해도 안 풀린다.
     */
    return res.status(200).json({status: "no_account_link", code: "no_account_link"});
  }

  const seen = await adapter.observePost(routed.ref);
  if (seen.status !== "ok") {
    /* 관측이 안 되면 지급하지 않는다. 미달성으로 기록하지도 않는다 (RULES.md §3.2) */
    return res.status(200).json({
      status: seen.status,
      code: seen.status === "deleted" ? "post_deleted" : undefined,
      reason: seen.status === "deleted" ? undefined : seen.reason,
    });
  }
  /*
   * 이 지갑에 묶인 계정이 올린 글이어야 한다. 남의 글로는 통과하지 못한다.
   *
   * ⚠️ **불변 식별자로 대조한다.** 핸들은 바뀌고, 놓아준 핸들은 남이 가져간다 —
   * 문자열만 비교하면 인증했던 계정이 아닌 계정의 글이 통과할 수 있다.
   * 옛 X 어테스테이션에는 식별자가 없으므로(`authorId === null`) 그때는
   * 지금까지처럼 핸들로 비교한다.
   */
  const sameAuthor =
    author.authorId && seen.observation.authorId
      ? author.authorId === seen.observation.authorId
      : seen.observation.authorHandle.trim().toLowerCase() ===
        author.handle.replace(/^@/, "").trim().toLowerCase();
  if (!sameAuthor) {
    return res.status(200).json({status: "author_mismatch", author: seen.observation.authorHandle});
  }

  /*
   * 작성자가 맞아도 **직접 쓴 글이 아닐 수 있다.**
   *
   * 텔레그램은 남의 채널 글을 한 번 전달하면 주소·`data-post`·채널 id 가 전부 내
   * 채널 것이 되고 본문만 원본이다 — 바로 위 대조가 통과하고 규칙도 통과한다.
   * 같은 원본 글을 N 개 채널이 각자 전달하면 N 명이 각자 받는다. 인증 경로는
   * 이걸 막고 있었는데(`ownershipGuard`) 그건 계정을 묶을 때 한 번뿐이라
   * 지급에는 아무 효력이 없었다.
   */
  const authored = await adapter.authorGuard?.(seen.observation);
  if (authored) {
    return res.status(200).json({status: "not_authored", code: authored});
  }

  /*
   * 브리프 규칙을 서버가 직접 판정한다.
   *
   * 전에는 브라우저가 `checkBrief`를 돌려 통과했을 때만 이 라우트를 불렀다.
   * 라우트를 직접 부르면 그 판정을 건너뛸 수 있었다 — 규칙을 어긴 글로도 돈이 나갔다.
   *
   * 규칙은 체인에서 가져온다(광고주가 낸 메타 어테스테이션). 그리고 그 규칙의 해시가
   * 예치할 때 컨트랙트에 고정된 `rulesHash`와 같은지 본다. 다르면 판정하지 않는다 —
   * "나중에 규칙을 바꿔 지급을 거부할 수 없다"가 이 대조로 성립한다.
   */
  const metas = await readCampaignMetasFor(chain, sources());
  if (!metas || metas.length === 0) {
    return res.status(200).json({
      status: "no_brief",
      code: "brief_missing",
    });
  }
  /*
   * **맞는 메타**를 고른다. 가장 최근 것이 아니다.
   *
   * 최근 것만 보면 광고주가 미션을 지운(또는 바꾼) 메타를 하나 더 내서 지급을 마감까지
   * 막을 수 있다 — "나중에 규칙을 바꿔 지급을 거부할 수 없다" 가 깨진다. 체인에 고정된
   * 해시와 맞는 메타가 하나라도 있으면 그걸로 판정한다.
   *
   * - 미션 항목: 이 항목의 `missionHash` 가 체인 `terms[termId].briefHash` 와 맞는 메타
   *   (PROJECT-PAGES.md §3.2). 나중에 붙인 항목의 메타가 늦어도 다른 항목은 안 막힌다
   * - 옛 캠페인: 캠페인 규칙 해시가 `rulesHash` 와 맞는 메타
   *
   * 두 해시는 접두사가 달라(`naru.mission.v1` / `kind:text`) 서로 위조할 수 없다.
   */
  const missionMeta = metas.find((m) => termVerified(m, chain, termId));
  const legacyMeta = missionMeta
    ? undefined
    : metas.find((m) => !m.terms.some((t) => t?.mission) && metaVerified(m, chain));
  const verifiedMeta = missionMeta ?? legacyMeta;
  if (!verifiedMeta) {
    return res.status(200).json({
      status: "brief_mismatch",
      code: "brief_mismatch",
    });
  }
  const mission = missionMeta?.terms[termId]?.mission;
  /* 게시물로 판정하는 미션만 이 입구로 받는다 — 트윗, 그리고 그 트윗의 게시 유지 보너스 */
  if (mission && !POST_TEMPLATES.includes(mission.template)) {
    return res.status(200).json({status: "wrong_template", code: "wrong_template"});
  }
  /*
   * 체인에 묶인 X 계정만 받는 미션(`params.xOnchain`) — 신원 발급이 끝난 뒤에 준다. 이 값이 없는 미션은 지금까지처럼 간다
   */
  let accountKey: string | undefined;
  if (mission?.params.xOnchain === true) {
    /* 참여 입구와 같은 문을 지난다 (`walletGate.ts`) */
    const gate = await admitWallet(req, recipient);
    if (!gate.ok) return res.status(200).json({status: "rejected", code: gate.code});
    /* 고치기 전 판의 주소다 — 표시 문장 · 사진을 지운 뒤 옛 주소로 받지 못하게. 지금 판의 주소를 내면 된다 */
    if (seen.observation.superseded) return res.status(200).json({status: "rejected", code: "post_edited"});
    const x = await xAccountOf(recipient as Address, {linked: session.xHandle, lookup});
    if (!x.ok) return res.status(200).json({status: x.code === "no_account_link" ? x.code : "identity_unreadable", code: x.code});
    accountKey = xAccountWorkKey(termId, x.account);
  }
  if (mission) {
    /* 공개 기간 — 주간 미션은 그 주에만. 글도 그 주에 쓴 것이어야 한다 (지난주 글을 이번 주 미션에 내지 못하게) */
    const win = windowUnpayable(mission, Date.now() / 1000);
    if (win) return res.status(200).json({status: win, code: win});
    if (mission.template === "tweet") {
      const when = postInWindow(mission, seen.observation.createdAt);
      if (when !== "ok") {
        const code = when === "too_early" ? "post_before_window" : when === "too_late" ? "post_after_window" : "post_time_unknown";
        return res.status(200).json({status: code, code});
      }
    }
  }

  const campaign = campaignFromChain(chain, verifiedMeta);

  /*
   * 게시 유지 보너스는 **기준 트윗의 규칙**으로 같은 글을 다시 판정한다. 받은 뒤 글을 고쳐
   * 조건을 지웠으면(텔레그램은 고쳐도 id 가 그대로다) 여기서 걸린다.
   */
  const judgeTerm = mission?.template === "keep_post" ? (mission.params.source as number) : termId;
  /* 답글 · 인용 규칙은 본문 밖(관측한 글의 답글 대상 · 인용 대상)을 본다 — 지급에서는 항상 넘긴다 */
  const post: PostContext = {
    platform: seen.observation.platform,
    replyTo: seen.observation.replyTo,
    quoted: seen.observation.quoted,
    media: seen.observation.media,
    photos: seen.observation.photos,
  };
  /* 사진 수를 못 읽은 것은 사진이 없는 것이 아니다 — 미달로 돌려보내지 않는다 */
  if (post.photos === undefined && missionMeta?.terms[judgeTerm]?.mission?.rules.some((r) => r.check === "has_photo")) {
    return res.status(200).json({status: "unavailable", reason: "photo count unknown"});
  }
  /* 작성자 기준 인용 · 답글 — 대상 글을 한 번 더 관측해 작성자 · 시각을 붙인다. 기간은 판정하는 미션의 것 */
  const judged = mission ? missionMeta?.terms[judgeTerm]?.mission : undefined;
  if (judged) {
    const eng = await resolveEngage(judged.rules, {quoted: seen.observation.quoted, replyTo: seen.observation.replyTo});
    if (eng.status === "unavailable") return res.status(200).json({status: "unavailable", code: "engage_unverifiable"});
    if (eng.status === "ok") {
      post.engage = eng.engage;
      post.window = {
        opensAt: typeof judged.params.opensAt === "number" ? judged.params.opensAt : undefined,
        closesAt: typeof judged.params.closesAt === "number" ? judged.params.closesAt : undefined,
      };
    }
  }
  const checks = checkBrief(seen.observation.restored, campaign, mission ? judgeTerm : undefined, post);
  const failed = checks.filter((c) => c.state === "fail");
  if (failed.length > 0) {
    return res.status(200).json({
      status: "rules_failed",
      /* 화면은 코드로 문장을 만든다. `checks` 의 `text` 는 광고주가 적은 원문이다 */
      code: "rules_failed",
      checks: failed.map((c) => ({text: c.text, note: c.note})),
    });
  }

  if (mission?.template === "keep_post") {
    /*
     * X 에서 글을 고치면 새 id 가 생기고 옛 id 는 옛 본문을 계속 보여 준다. 받은 뒤 고쳐서
     * 광고 표기나 태그를 지웠어도 옛 id 로는 통과한다 — 고친 글은 유지된 글이 아니다 (M3 리뷰 M4).
     */
    if (seen.observation.superseded) {
      return res.status(200).json({status: "keep_edited", code: "keep_edited"});
    }
    /*
     * X 인데 고친 글인지 모르면(예비 경로 FxTwitter 는 판 정보를 안 준다) 지급하지 않고
     * 관측 실패로 돌려보낸다. 미달이 아니다 — syndication 이 돌아오면 다시 누르면 된다.
     */
    if (seen.observation.platform === "x" && seen.observation.superseded === undefined) {
      return res.status(200).json({status: "unavailable", reason: "edit state unknown"});
    }
    let keep: Awaited<ReturnType<typeof checkKeepPost>>;
    try {
      keep = await checkKeepPost({campaignId, recipient: recipient as Address, mission, postId: seen.observation.postId});
    } catch {
      /* 장부를 못 읽었다. 미달이 아니다 — 다시 누르면 된다 (M3 리뷰 M5) */
      return res.status(200).json({status: "unavailable", code: "ledger_unreadable"});
    }
    if (!keep.ok) {
      return res.status(200).json({status: keep.status, code: keep.status, availableAt: keep.availableAt});
    }
  }

  /*
   * 1인당 상한을 **서버가 잰다.**
   *
   * 원래는 컨트랙트에 맡겼다. 그런데 `fund.ts` 가 그 자리(`maxUnitsPerInfluencer`)에
   * 캠페인 전체 상한을 써 넣고 있었다 — #3~#6 이 그렇게 예치됐고, 조건은 예치 뒤
   * 바꿀 수 없다. 그 캠페인들에서는 컨트랙트가 한 사람에게 예산 전액을 내준다
   * (#6 이면 게시물 하나로 600,000). 화면이 `1인 1건` 이라 말하는 그 약속을 지키는 게
   * 여기밖에 없다.
   *
   * 재사용 방지(`usedAttestation`)로는 못 막는다. 어테스테이션은 우리가 매번 새로
   * 발급하므로, 1건씩 나눠 부르면 컨트랙트 상한까지 계속 나간다. 그래서 **누적**으로 센다.
   */
  const term = campaign.terms[termId];
  if (!term) return res.status(400).json({error: "no such term in this campaign"});

  /*
   * 트윗 미션이 지급되면 그 글로 초대를 센다. 응답을 기다리게 하지 않는다 — 초대자 지급이
   * 실패해도 이 사람의 지급은 끝났다. 발급 뒤 지급만 실패한 몫은 장부가 나중에 줍는다.
   */
  /*
   * 게시 유지 보너스도 초대를 센다 — "친구가 7일 남기면 초대자에게 한 번 더" (MISSIONS.md M5).
   * 같은 글이고, 그 글에 이미 초대자 태그가 있다. 기준이 유지 항목인 초대 항목이 없으면 아무 일도 없다.
   */
  const countsReferral = mission?.template === "tweet" || mission?.template === "keep_post";
  /* 기준 어테스테이션을 모르면(이미 받은 글을 다시 낸 경우) 장부에서 찾는다. 못 찾아도 초대는 준다 */
  const triggerReferral = (sourceUid?: `0x${string}`) =>
    void (async () => {
      const uid =
        sourceUid ??
        (await findPaidPost(recipient as Address, campaignId, termId, seen.observation.postId, mission?.template).catch(() => null))?.uid;
      /* 읽기가 막혀 멈추면 시간을 두고 다시 판정한다 — 피초대자가 같은 글을 다시 낼 이유는 없다 */
      payReferralReliably({
        chain,
        sourceTermId: termId,
        invitee: recipient as Address,
        inviteeHandle: seen.observation.authorHandle,
        postText: seen.observation.restored,
        postId: seen.observation.postId,
        metas,
        sourceUid: uid,
      });
    })().catch((err: Error) => console.error("[api/payout] referral failed:", err.message));

  const claimed = await readUnitsClaimed(campaignId, termId, recipient as Address);
  if (claimed === null) {
    /*
     * 못 읽었다. 0으로 두면 이미 다 받은 사람에게 상한을 다시 열어 주는 것이라,
     * 지급하지 않고 멈춘다 — 관측 실패와 같은 취급이다(미달성으로 기록하지 않는다).
     */
    return res.status(200).json({status: "unavailable", code: "cap_unreadable"});
  }

  /*
   * 0 을 무제한으로 읽지 **않는다** (리뷰 M5). `perPerson` 은 광고주 메타의 값이라 해시에 안 들어가고,
   * 옛 캠페인(#3~#6)은 체인 상한이 캠페인 전체 상한이라 서버가 지키는 이 값이 유일한 1인 상한이다.
   * 무제한 항목은 초대뿐이고, 초대는 이 입구로 청구하지 않는다 (`payReferralReliably`).
   */
  const room = Math.max(0, term.perPerson - claimed);
  if (room === 0) {
    /*
     * 이미 받은 트윗이면 초대만 다시 센다. 지급 직후 초대 판정이 실패했으면(메타 · 신원을 못
     * 읽음 등) 그 초대는 다시 셀 길이 없었다 — 같은 글을 다시 내면 여기서 센다. `ref:<글 id>`
     * 로 발급하므로 두 번 나가지 않는다 (M3 리뷰 M1).
     */
    if (countsReferral) triggerReferral();
    return res.status(200).json({status: "cap_reached", code: "unit_cap_reached"});
  }

  /* 모양이 틀린 값은 1로 본다. 그 위에 남은 건수로 자른다 */
  const asked = Number.isSafeInteger(units) && (units as number) > 0 ? (units as number) : 1;
  const payUnits = Math.min(asked, room);

  /*
   * 자격도 서버가 만든다. 여기서 필요한 이유는 `payOnchain` 이 참여가 없으면 그 자리에서
   * 올리기 때문이다 (참여 때 실패했거나 예전 방식으로 참여한 사람을 막지 않으려고).
   * 본문에서 받지 않는다 — 받으면 팔로워를 적어 보내 조건을 우회할 수 있다.
   */
  /*
   * ⚠️ **위에서 읽은 신원을 넘긴다.** 안 넘기면 지급 한 번에 체인 훑기가 두 번 돈다 —
   * 지연이 두 배가 되고, 그 읽기는 fail-closed 라 `identity_unreadable` 로 떨어질
   * 확률도 두 배가 된다 (규칙을 다 통과한 사람이 대금을 못 받는다). 같은 주소
   * (`recipient === session.address`)로 읽은 목록이라 그대로 쓸 수 있다.
   */
  const q = await resolveQualification(session, {platform: adapter.onchain, lookup});
  if (q.unreadable) {
    /*
     * 위에서 읽은 목록을 넘겼으니 지금은 여기 걸리지 않는다. 그래도 남겨 둔다 —
     * 넘기는 인자가 빠지는 날 이 자리가 조용히 "미확인" 으로 눕지 않게 하는 그물이다.
     */
    return res.status(200).json({status: "identity_unreadable", code: "identity_unreadable"});
  }

  /*
   * 참여 때와 **같은 잣대로** 본다.
   *
   * `/api/join` 은 확인하지 못한 값으로 서명하지 않으려고 `unverifiedGates` 를
   * 거친다. 그런데 지급 경로에는 그 검사가 없었고, 바로 아래 `payOnchain` 은
   * 참여가 없으면 그 자리에서 참여를 올린다 — 참여에서 막힌 사람이 지급을 직접
   * 부르면 같은 값이 검사 없이 서명돼 통과했다. 매체가 잘라 준 팔로워가 임계값
   * 눈금 안에 드는 경우가 그 구멍이었다 (`followersAmbiguous`).
   *
   * ⚠️ Reputation 캠페인에서만 본다. 다른 접근 방식(공개·allowlist)에서는
   * 컨트랙트가 자격 어테스테이션을 아예 안 읽으므로, 조건이 적혀 있어도 그건
   * 판정에 쓰이지 않는다 — 거기서 막으면 안 막아도 될 사람을 막는다.
   *
   * ⚠️ **그리고 참여가 아직 안 올라갔을 때만 본다.**
   *
   * 컨트랙트의 `pay()` 는 Reputation 캠페인에서 `joined[campaignId][influencer]`
   * 하나만 확인한다 — 자격 값을 다시 읽지 않는다 (`CampaignEscrow.sol`). 그래서
   * 이미 참여를 마친 사람에게 이 검사를 걸면, 체인이 내주는 대금을 서버가 막는
   * 것이 된다. 참여할 때 `/api/join` 이 같은 잣대로 이미 통과시킨 사람이다.
   * 매체 프로필을 그 순간 못 읽어 팔로워가 `unverified` 로 눕기만 해도 그렇게
   * 되고, `score`·`category` 는 `resolveQualification` 이 늘 `unverified` 로
   * 두므로 그 둘을 건 캠페인에서는 다시 눌러도 영영 안 풀린다.
   *
   * 막으려던 구멍은 **참여가 없을 때만** 열린다: 그때 아래 `payOnchain` 이 그
   * 자리에서 `joinCampaign` 을 올리므로, 참여에서 걸린 사람이 지급을 직접 부르면
   * 같은 값이 검사 없이 서명된다. 그 경우에만 검사한다.
   *
   * 못 읽으면(`null`) 검사하는 쪽으로 둔다 — 구멍을 열어 두지 않는다. 그때는
   * `payOnchain` 의 `joinOnchain` 도 같은 값을 못 읽어 어차피 지급이 안 나간다.
   */
  const membership = chain.access === 2 ? await readMembership(campaignId, recipient as Address) : null;
  if (chain.access === 2 && !membership?.joined) {
    const el = {
      minTemp: chain.eligibility.minScore / 10,
      minFollowers: chain.eligibility.minFollowers,
      category: b32ToString(chain.eligibility.category),
      platform: wantPlatform,
    };
    const ungated = [...mismatchedGates(el, q.set), ...unverifiedGates(el, q.set)];
    if (ungated.length > 0) {
      const fields = [...new Set(ungated.map((g) => g.field))];
      return res.status(200).json({
        status: "unverifiable",
        fields,
        /*
         * 눈금 때문에 판정이 안 되는 것과 계정을 안 묶은 것은 크리에이터가 할 수
         * 있는 일이 다르다. 합쳐서 "인증해 주세요" 만 띄우면, 이미 인증한 사람이
         * 다시 인증해도 매체가 값을 반올림해 주는 한 결과가 안 바뀐다.
         */
        code: onlyAmbiguousFollowers(fields, q) ? "followers_ambiguous" : "unverifiable_payout",
      });
    }
  }

  try {
    const result = await payOnchain({
      campaignId,
      termId,
      recipient: recipient as `0x${string}`,
      /* 위에서 1인당 남은 건수로 잘랐다. 컨트랙트 상한은 그 뒤의 마지막 방어선이다 */
      units: payUnits,
      snapshotHash: seen.observation.snapshotHash as `0x${string}`,
      postId: seen.observation.postId,
      observedAt: seen.observation.fetchedAt,
      /* 어느 경로로 봤는지를 어테스테이션에 남긴다 — 감사자가 신뢰도를 구분한다 */
      sourceKind: seen.observation.sourceKind ?? adapter.sourceKind,
      credential: {
        score: q.set.score.value,
        followers: q.set.followers.value,
        category: q.set.category.value,
        platform: q.set.platform.value,
      },
      sourceHash: q.sourceHash,
      conditionHash: mission ? missionHash(mission) : undefined,
      /* v2: 같은 글은 캠페인 안에서 한 번 — 트윗과 게시 유지는 접두사로 갈린다. `xOnchain` 미션은 X 계정마다 한 번 */
      workKey: accountKey ?? postWorkKey(campaignId, mission?.template, seen.observation.postId),
    });
    /*
     * 트윗 미션이 지급되면 그 글로 초대를 센다. 응답을 기다리게 하지 않는다 — 초대자 지급이
     * 실패해도 이 사람의 지급은 끝났다. 발급 뒤 지급만 실패한 몫은 장부가 나중에 줍는다.
     */
    if (countsReferral) triggerReferral(result.attestationUid);
    /* 파트너가 자기 보상을 따로 주려면 지갑 · 글 주소가 필요하다 — 체인엔 글 id 가 해시로만 남는다 (`postProof.ts`) */
    if (mission?.template === "tweet" && seen.observation.platform === "x") {
      void recordPostProof(postProof({campaignId, termId, wallet: recipient, handle: seen.observation.authorHandle, postId: seen.observation.postId}));
    }
    return res.status(200).json({status: "paid", ...result});
  } catch (err) {
    const message = (err as Error).message ?? "payout failed";
    /* 승인이 아직 체인에 없으면 오류가 아니라 "기다려야 하는 상태"다 */
    if (message.includes("PreApprovalMissing")) {
      return res.status(200).json({
        status: "awaiting_approval",
        code: "awaiting_approval",
      });
    }
    /* viem이 커스텀 에러 이름을 문장에 넣어 준다. 아는 이름이면 사람 말로 바꾼다 */
    /* 아는 이름이면 코드로 넘긴다. 모르면 원문 — 번역할 수 없는 문장이다 */
    return res.status(200).json({
      status: "failed",
      code: revertCode(message),
      reason: message.slice(0, 200),
    });
  }
}

/**
 * 막고 있는 것이 **팔로워 눈금 하나뿐**인가.
 *
 * 매체가 유효숫자로 잘라 준 팔로워가 임계값 눈금 안에 들면 통과라고도 미달이라고도
 * 말할 수 없다 (`followersAmbiguous`). 값은 이미 확인된 것이라 계정 인증을 다시
 * 해도 달라지지 않는다 — 안내를 갈라야 하는 이유가 그것이다.
 */
function onlyAmbiguousFollowers(
  fields: string[],
  q: {set: {followers: {source: QualificationSource}}},
): boolean {
  return fields.length === 1 && fields[0] === "followers" && isVerified(q.set.followers.source);
}
