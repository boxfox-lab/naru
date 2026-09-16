import type {NextApiRequest, NextApiResponse} from "next";
import type {Address} from "viem";
import {adapterForUrl} from "@/lib/observe";
import {choiceForOnchain} from "@/lib/observe/catalog";
import {normalizeHandle, type ObserveAdapter, type Observation} from "@/lib/observe/types";
import {hasLinkCode} from "@/lib/identity/link";
import {identityReady, issueIdentity} from "@/lib/server/identity";
import {authorIdOwner, dropIdentityIndex, handleOwner} from "@/lib/server/identityIndex";
import {withLocks} from "@/lib/server/locks";
import {requireSession, writeSession} from "@/lib/server/session";

/**
 * 계정 인증 — 매체를 가리지 않는다. 서버가 확인하고 **체인에 남긴다.**
 *
 * 흐름:
 *   1. 주소의 호스트로 매체를 고른다
 *   2. 매체가 정한 방식으로 소유를 확인한다
 *      · 게시물 코드 (X · 텔레그램) — 우리가 준 코드를 그 계정으로 올렸는가
 *      · 소개글 코드 (네이버 · TikTok) — 계정 소개글에 코드가 있는가
 *      · 지갑 대조 (Farcaster) — 계정에 이미 붙어 있는 지갑에 이 주소가 있는가
 *   3. 그 핸들이 이미 다른 주소에 묶여 있지 않은지 본다
 *   4. 팔로워를 읽어 EAS 어테스테이션으로 발급한다 (수신자 = 크리에이터 주소)
 *
 * ⚠️ **매체를 본문 필드로 받지 않는다.** 받으면 주소와 다른 매체를 주장할 수 있고,
 * 그러면 3번의 중복 검사가 엉뚱한 네임스페이스에서 돌아 한 계정이 여러 지갑에
 * 묶이는 것을 막지 못한다.
 *
 * ⚠️ 코드는 **주소**에서 나온다. 지갑이 신원이므로 크리에이터 id 가 아니라 주소로
 * 묶어야 세션이 바뀌어도 같은 코드가 된다.
 */

interface Confirmed {
  handle: string;
  authorId: string;
  followers: number | null;
  sourceHash: string;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;

  /* 지갑을 먼저 묶어야 한다. 신원 기록의 수신자가 그 주소다 */
  if (!session.address) {
    return res.status(200).json({status: "no_wallet", code: "need_wallet_first"});
  }
  const address = session.address;

  const {url} = (req.body ?? {}) as {url?: unknown};
  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({error: "a link is required"});
  }

  const adapter = adapterForUrl(url);
  if (!adapter) {
    return res.status(200).json({status: "error", code: "unsupported_host"});
  }
  /*
   * 어댑터는 있는데 지금 권하지 않는 매체다 (`catalog.ts` 의 `enabled`).
   *
   * ⚠️ 여기서 걸러야 "읽지 못했어요" 로 안내되지 않는다. 그 문구는 다시 해 보라는
   * 뜻인데, 꺼진 매체는 몇 번을 해도 안 된다 — 크리에이터가 영영 못 푸는 안내를
   * 받는다. 화면 선택지에서는 이미 빠져 있지만 주소를 직접 붙여 넣으면 여기로 온다.
   */
  const choice = choiceForOnchain(adapter.onchain);
  if (choice && !choice.enabled) {
    return res.status(200).json({status: "error", code: "platform_disabled"});
  }

  const proof =
    adapter.ownership === "wallet_proof"
      ? await proveByWallet(adapter, url, address)
      : adapter.ownership === "bio_code"
        ? await proveByBio(adapter, url, address)
        : await proveByPost(adapter, url, address);

  if ("reject" in proof) {
    /*
     * ⚠️ **어느 매체로 판정했는지 같이 알린다.** 매체는 주소의 호스트에서 정해지는데
     * (`adapterForUrl`), 화면의 칩은 사람이 따로 고른 것이라 둘이 갈릴 수 있다.
     * 갈린 채로 `no_code` 를 받으면 화면은 **한 번도 보여준 적 없는 코드**를 두고
     * "거기에 이 코드가 없어요" 라고 말한다 — 시키는 대로 해도 영영 안 풀린다.
     * 문장이 아니라 코드다. 옮기는 건 화면 몫이다.
     */
    return res.status(200).json({
      status: proof.reject,
      code: proof.code ?? proof.reject,
      platform: adapter.platform,
    });
  }

  const {handle, authorId, followers, sourceHash} = proof.confirmed;

  /*
   * 여기부터 **한 계정에 한 사람씩** 들어간다.
   *
   * 중복 검사와 체인 기록 사이가 트랜잭션 영수증만큼(수 초) 벌어져 있었다. 그
   * 사이에 같은 계정으로 다른 지갑이 들어오면 둘 다 검사를 통과한다 — 앞사람의
   * 어테스테이션이 아직 채굴 전이라 색인에 없기 때문이다. 그러면 한 계정이 두
   * 지갑에 묶이고, 같은 게시물로 1인당 상한을 두 번 받는다.
   *
   * 핸들과 불변 식별자를 둘 다 잠근다. 핸들을 바꾼 계정과 그 옛 핸들을 가져간
   * 계정이 같은 순간에 들어오는 경우가 있어서 한쪽만으로는 부족하다.
   */
  const scope = adapter.onchain.toLowerCase();
  const keys = [`identity:${scope}:handle:${normalizeHandle(handle)}`];
  if (authorId) keys.push(`identity:${scope}:id:${authorId}`);

  const outcome = await withLocks(keys, () =>
    claimAccount({address, adapter, handle, authorId, followers, sourceHash}),
  );

  if (outcome.kind === "reject") {
    return res.status(200).json({status: outcome.status, code: outcome.code});
  }

  /*
   * 쿠키에도 넣어 둔다 — 매 요청마다 체인을 읽지 않게 하는 캐시일 뿐이다.
   * X 만 넣는다: 새 매체까지 쿠키에 쌓으면 쿠키 크기와 정합성이 같이 문제가 된다.
   * 체인이 원본이고 이건 X 화면의 옛 경로를 위한 것이다.
   */
  if (adapter.platform === "x") writeSession(res, {...session, xHandle: handle});

  return res.status(200).json({
    status: "linked",
    platform: adapter.platform,
    handle,
    followers,
    onchain: outcome.onchain,
    ...(outcome.uid ? {uid: outcome.uid} : {}),
    ...(outcome.reason ? {reason: outcome.reason} : {}),
  });
}

type Claim =
  | {kind: "reject"; status: string; code: string}
  | {kind: "ok"; onchain: boolean; uid?: string; reason?: string};

/**
 * 중복 검사와 체인 기록. **잠금 안에서만 부른다.**
 *
 * ⚠️ 들어오자마자 색인을 버린다. 잠금은 한 프로세스 안에서만 도는데(PM2 cluster
 * 는 프로세스가 여럿이다), 색인이 5분짜리 캐시라 옆 프로세스가 방금 묶은 계정을
 * 못 본다. 그 자리에서 체인을 다시 물으면 창이 트랜잭션 채굴 시간만큼으로 줄어든다.
 */
async function claimAccount(input: {
  address: string;
  adapter: ObserveAdapter;
  handle: string;
  authorId: string;
  followers: number | null;
  sourceHash: string;
}): Promise<Claim> {
  const {address, adapter, handle, authorId, followers, sourceHash} = input;

  dropIdentityIndex();

  /*
   * 이 계정이 이미 **다른 주소**에 묶여 있으면 거절한다.
   *
   * 핸들과 불변 식별자를 둘 다 본다. 핸들만 보면 놓친다 — 계정이 핸들을 바꾼 뒤
   * 옛 핸들을 남이 가져가면 핸들은 안 겹치는데 실제로는 같은 계정이다.
   *
   * ⚠️ 못 읽었을 때는 통과시키지 않는다. 인증은 다시 누르면 되지만, 잘못 묶으면
   * 되돌릴 경로가 없다 (철회 도구가 아직 없다).
   */
  for (const owned of [
    await handleOwner(adapter.onchain, handle),
    await authorIdOwner(adapter.onchain, authorId),
  ]) {
    if (owned.status === "unreadable") {
      return {kind: "reject", status: "error", code: "identity_unreadable"};
    }
    if (owned.owner && owned.owner.toLowerCase() !== address.toLowerCase()) {
      return {kind: "reject", status: "handle_taken", code: "handle_taken"};
    }
  }

  if (!identityReady()) {
    /* 어테스터 설정이 없으면 체인에 못 남긴다. 있는 척하지 않는다 */
    return {kind: "ok", onchain: false};
  }

  try {
    /*
     * ⚠️ **0 은 "못 읽었다" 라는 뜻이기도 하다.** 어테스테이션의 팔로워 자리는
     * uint 라 미확인을 적을 데가 없어서, 프로필 관측이 실패하면(`withProfile`)
     * 여기서 0 이 나간다. 읽는 쪽이 그 0 을 확인된 값으로 선언하면 관측 실패가
     * 조건 미달로 바뀐다 — `lib/server/qualification.ts` 가 0 을 낡은 값처럼
     * 다시 읽는 것이 그 짝이다. 한쪽만 고치면 규약이 깨진다.
     */
    const uid = await issueIdentity({
      address: address as Address,
      platform: adapter.onchain,
      handle,
      authorId,
      followers: followers ?? 0,
      sourceHash: sourceHash as `0x${string}`,
    });
    /* 색인이 낡았다. 다음 사람이 이 핸들을 물으면 새로 읽어야 한다 */
    dropIdentityIndex();
    return {kind: "ok", onchain: true, uid};
  } catch (err) {
    /* 확인은 끝났다. 체인 기록만 실패한 것이라 연결 자체를 되돌리지 않는다 */
    return {kind: "ok", onchain: false, reason: (err as Error)?.message?.slice(0, 160)};
  }
}

type Proof =
  | {confirmed: Confirmed}
  | {reject: string; code?: string};

/** 게시물 코드 — X · 텔레그램 */
async function proveByPost(
  adapter: ObserveAdapter,
  url: string,
  address: string,
): Promise<Proof> {
  const parsed = adapter.parseRef(url);
  if (!parsed.ok) return {reject: "error", code: parsed.code};

  const seen = await adapter.observePost(parsed.ref);
  if (seen.status === "deleted") return {reject: "deleted"};
  if (seen.status !== "ok") return {reject: "unavailable"};

  /*
   * ⚠️ **게시된 원문(`text`)에서 찾는다. `restored` 가 아니다.** `restored` 는 매체가
   * 손댄 것을 펼친 본문이라, 남의 글에 걸린 링크가 펼쳐지면서 코드 문자열이
   * 들어올 수 있다 — 그러면 그 글을 낸 사람이 그 계정의 주인이 아닌데도 통과한다.
   * 코드는 사람이 본문에 적는 값이므로 원문에 있어야 맞다.
   */
  if (!hasLinkCode(seen.observation.text, adapter.platform, address)) {
    return {reject: "no_code"};
  }

  /* 매체별 추가 가드 — 텔레그램은 그룹·전달된 글을 여기서 거른다 */
  const guard = await adapter.ownershipGuard?.(seen.observation);
  if (guard) return {reject: guard, code: guard};

  return withProfile(adapter, seen.observation.authorHandle, {
    handle: seen.observation.authorHandle,
    authorId: seen.observation.authorId,
    followers: null,
    sourceHash: seen.observation.snapshotHash,
  });
}

/** 소개글 코드 — 네이버 · TikTok. 글을 하나 버리지 않아도 된다 */
async function proveByBio(
  adapter: ObserveAdapter,
  url: string,
  address: string,
): Promise<Proof> {
  const parsed = adapter.parseHandle(url);
  if (!parsed.ok) return {reject: "error", code: parsed.code};

  const seen = await adapter.observeProfile(parsed.ref);
  if (seen.status === "missing") return {reject: "deleted"};
  if (seen.status !== "ok") return {reject: "unavailable"};

  /*
   * ⚠️ 소개글을 **못 읽은 것**과 소개글에 **코드가 없는 것**을 가른다. 합치면
   * 코드를 제대로 넣어 둔 사람이 "코드를 넣은 뒤 다시 해주세요" 를 받는다 —
   * 시키는 대로 해도 원인(읽기 실패)과 무관해서 안 풀린다.
   */
  if (seen.profile.bio === null) return {reject: "unavailable"};
  if (!hasLinkCode(seen.profile.bio, adapter.platform, address)) {
    return {reject: "no_code"};
  }
  return {
    confirmed: {
      handle: seen.profile.handle,
      authorId: seen.profile.authorId,
      followers: seen.profile.followers,
      sourceHash: seen.profile.snapshotHash,
    },
  };
}

/** 지갑 대조 — Farcaster. 계정에 이미 붙어 있는 서명을 읽는다 */
async function proveByWallet(
  adapter: ObserveAdapter,
  url: string,
  address: string,
): Promise<Proof> {
  const parsed = adapter.parseHandle(url);
  if (!parsed.ok) return {reject: "error", code: parsed.code};
  if (!adapter.proveByWallet) return {reject: "error", code: "unsupported_host"};

  const proof = await adapter.proveByWallet(parsed.ref, address);
  if (proof.status === "missing") return {reject: "deleted"};
  if (proof.status === "unavailable") return {reject: "unavailable"};
  if (proof.status === "rejected") return {reject: proof.code, code: proof.code};

  return withProfile(adapter, proof.handle, {
    handle: proof.handle,
    authorId: proof.authorId,
    followers: null,
    sourceHash: proof.sourceHash,
  });
}

/**
 * 같은 자리에서 팔로워를 읽는다. 크리에이터가 입력하는 값이 아니다.
 * 못 읽으면 인증 자체는 그대로 간다 — 팔로워는 조건 판정 때 다시 읽는다.
 */
async function withProfile(
  adapter: ObserveAdapter,
  handle: string,
  base: Confirmed,
): Promise<Proof> {
  const profile = await adapter.observeProfile(handle);
  if (profile.status !== "ok") return {confirmed: base};
  return {
    confirmed: {
      handle: profile.profile.handle || base.handle,
      /* 게시물에서 못 얻은 매체는 프로필에서 채운다 */
      authorId: base.authorId || profile.profile.authorId,
      followers: profile.profile.followers,
      /* 근거는 프로필 관측 — 팔로워를 여기서 읽었으므로 */
      sourceHash: profile.profile.snapshotHash,
    },
  };
}

export type {Observation};
