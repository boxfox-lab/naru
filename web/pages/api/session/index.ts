import type {NextApiRequest, NextApiResponse} from "next";
import {TELEGRAM_USER_PLATFORM} from "@/lib/server/telegram";
import {recoverMessageAddress, type Address, type Hex} from "viem";
import {isAddress} from "@/lib/chain";
import {adapterForOnchain} from "@/lib/observe";
import {findIdentities} from "@/lib/server/identity";
import {
  SESSION_SECRET_SET,
  checkNonce,
  clearNonce,
  clearSession,
  newSession,
  readSession,
  writeSession,
} from "@/lib/server/session";
import {loginMessage} from "@/lib/identity/signedMessages";

/**
 * 크리에이터 세션 — 지갑 서명으로만 발급한다.
 *
 * 서버가 발급한 1회용 nonce 를 그 지갑으로 서명하게 하고, 복구한 주소가 같은지 본다.
 * 지갑이 곧 신원이라 **주소가 세션에 처음부터 들어간다** — 따로 묶는 단계가 없다.
 *
 * ⚠️ 이메일 한 줄로도 세션을 내주던 경로가 있었다 (표본 계정 둘러보기용). 지웠다
 * (2026-08-05) — 서명 없이 발급되는 세션은 남의 이름으로 들어갈 수 있는 문이고,
 * 실서비스에 그런 문을 열어 둘 이유가 없다.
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
    let links: Array<{platform: string; handle: string; followers: number}> = [];
    /** 신원을 **못 읽었다**. `links` 가 비어 있는 이유가 "없어서" 가 아니다 */
    let linksUnreadable = false;
    if (session?.address) {
      const lookup = await findIdentities(session.address as Address);
      /*
       * 못 읽었으면 `links` 를 비운 채로 내보내되, **비었다는 것과 못 읽었다는 것을
       * 가르는 필드를 같이 준다.**
       *
       * ⚠️ 전에는 이 주석이 화면더러 "인증이 없다" 로 굳히지 말라고만 하고 정작
       * 가를 수단을 안 줬다. 그래서 RPC 가 흔들리면 이미 인증한 사람에게 게시 화면이
       * "계정을 먼저 연결해 주세요" 를, 내 기록이 "아직 연결한 계정이 없어요" 를
       * 띄웠다 — 시키는 대로 해도 원인과 무관해서 안 풀린다.
       * `/api/join`·`/api/payout` 이 `identity_unreadable` 로 가르는 것과 같은 구분이다.
       */
      if (lookup.status === "unreadable") linksUnreadable = true;
      const identities = lookup.status === "ok" ? lookup.identities : [];
      /*
       * ⚠️ **매체 코드로 눕혀서 내보낸다.** 체인에는 온체인 표기(`NaverBlog`)가
       * 적혀 있고 `/api/session/link` 는 어댑터 코드(`naver`)를 돌려준다. 두 판이
       * 섞여 오면 화면이 사전을 못 타서 한국어 화면에 `NaverBlog` 가 그대로 뜨고,
       * 같은 계정이 `NaverBlog`·`네이버 블로그` 두 줄로 남는다 (중복 제거가
       * 문자열 비교라 빗나간다). 모르는 표기는 그대로 흘린다.
       */
      /* 텔레그램 사용자 신원은 그룹 가입 확인용 HMAC 값이다 — 보여 줄 계정이 아니다 (`lib/server/telegram.ts`) */
      links = identities.filter((i) => i.platform !== TELEGRAM_USER_PLATFORM).map((i) => ({
        platform: adapterForOnchain(i.platform)?.platform ?? i.platform,
        handle: i.handle,
        followers: i.followers,
      }));
      /*
       * `xHandle`·`followers` 는 X 화면의 옛 경로를 위해 남긴다. 매체가 여럿이면
       * `links` 를 본다 — 여기에 아무 매체나 실으면 X 캠페인 화면이 텔레그램
       * 핸들을 X 계정이라고 띄운다.
       */
      const x = identities.find((i) => i.platform.trim().toLowerCase() === "x");
      if (x) {
        xHandle = xHandle || x.handle;
        followers = x.followers;
      }
    }
    return res.status(200).json({
      session: session
        ? {
            id: session.id,
            email: session.email,
            xHandle,
            address: session.address,
            followers,
            links,
            linksUnreadable,
          }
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

  const {address, signature, nonce} = (req.body ?? {}) as Record<string, unknown>;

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

  return res.status(400).json({error: "a wallet signature is required"});
}
