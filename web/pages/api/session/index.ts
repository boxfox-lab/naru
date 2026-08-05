import type {NextApiRequest, NextApiResponse} from "next";
import {recoverMessageAddress, type Address, type Hex} from "viem";
import {isAddress} from "@/lib/chain";
import {SEED_INFLUENCERS, influencerByEmail} from "@/lib/core/seed";
import {findIdentity} from "@/lib/server/identity";
import {
  SESSION_SECRET_SET,
  checkNonce,
  clearNonce,
  clearSession,
  newSession,
  readSession,
  writeSession,
} from "@/lib/server/session";
import {loginMessage} from "@/lib/signedMessages";

/**
 * 크리에이터 세션 — 두 갈래로 발급한다.
 *
 * **지갑 로그인** (`{address, signature, nonce}`) — 진짜 로그인이다. 서버가 발급한
 * 1회용 nonce 를 그 지갑으로 서명하게 하고, 복구한 주소가 같은지 본다. 지갑이 곧
 * 신원이라 **주소가 세션에 처음부터 들어간다** — 따로 묶는 단계가 없어진다.
 *
 * **둘러보기** (`{email}`) — 표본 데이터를 보여주는 경로다. 주소가 없으므로 온체인
 * 참여·지급은 할 수 없다. 그게 맞다 — 남의 프로필로 돈을 움직일 수는 없어야 한다.
 *
 * ⚠️ 예전에는 이메일 한 줄이 유일한 발급 경로였다. 그래서 남으로 로그인할 수 있었다.
 * 지갑 로그인은 서명이 필요하므로 그게 막힌다.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const session = readSession(req);
    /*
     * X 인증은 체인에 있다 (`lib/server/identity.ts`). 쿠키가 아니라 그걸 본다 —
     * 새 브라우저에서 다시 로그인하면 쿠키에는 핸들이 없지만 체인에는 있다.
     * 팔로워도 같이 돌려준다: 화면의 참여 자격 판정이 이 값을 쓴다. 안 주면
     * 프로필의 팔로워가 0으로 남아서, 조건을 채운 사람에게도 광고가 잠겨 보인다.
     */
    let xHandle = session?.xHandle;
    let followers: number | null = null;
    if (session?.address) {
      const identity = await findIdentity(session.address as Address);
      if (identity) {
        xHandle = xHandle || identity.handle;
        followers = identity.followers;
      }
    }
    return res.status(200).json({
      session: session
        ? {id: session.id, email: session.email, xHandle, address: session.address, followers}
        : null,
      /* 배포에 SESSION_SECRET이 없으면 재시작마다 로그인이 풀린다. 숨기지 않는다 */
      persistent: SESSION_SECRET_SET,
    });
  }

  if (req.method === "DELETE") {
    clearSession(res);
    return res.status(200).json({ok: true});
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({error: "GET, POST, DELETE only"});
  }

  const {address, signature, nonce, email} = (req.body ?? {}) as Record<string, unknown>;

  /* ── 지갑 로그인 ── */
  if (typeof address === "string" && typeof signature === "string") {
    if (!isAddress(address)) return res.status(400).json({error: "invalid address (0x…)"});
    if (typeof nonce !== "string" || !checkNonce(req, nonce)) {
      return res.status(400).json({error: "the sign-in request expired; try again"});
    }

    let recovered: string;
    try {
      recovered = await recoverMessageAddress({
        message: loginMessage(nonce),
        signature: signature as Hex,
      });
    } catch {
      return res.status(400).json({error: "could not verify the signature"});
    }
    if (recovered.toLowerCase() !== address.toLowerCase()) {
      return res.status(400).json({error: "signature does not match that address"});
    }

    /*
     * 앱 안의 크리에이터 id 는 주소에서 결정적으로 만든다.
     * 같은 지갑으로 다시 오면 같은 id 가 되어 참여·정산 이력이 이어진다.
     */
    const id = `inf_${recovered.slice(2, 10).toLowerCase()}`;
    const session = newSession(id, "", recovered);
    writeSession(res, session);
    /* 쓴 nonce 는 버린다 — 같은 서명을 다시 못 쓰게 하는 유일한 장치다 */
    clearNonce(res);
    return res.status(200).json({session: {id, address: recovered}});
  }

  /* ── 둘러보기 ── */
  if (typeof email === "string" && email.trim()) {
    const id = influencerByEmail(email.trim());
    const who = SEED_INFLUENCERS.find((i) => i.id === id);
    const session = newSession(id, who?.email ?? email.trim());
    writeSession(res, session);
    return res.status(200).json({session: {id: session.id, email: session.email}, tour: true});
  }

  return res.status(400).json({error: "a wallet signature or an email is required"});
}
