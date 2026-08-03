import {ensureWallet, signOwnership} from "./demo/wallet";
import {bindMessage} from "./signedMessages";

/**
 * 크리에이터 세션 — 브라우저 쪽.
 *
 * 서버가 지급·참여를 세션으로 막는다 (`lib/server/session.ts`). 그래서 로그인할
 * 때 쿠키를 받아 두고, 받을 주소를 서명으로 한 번 묶어 둬야 한다.
 *
 * 크리에이터에게는 이 과정이 보이지 않는다 — 지갑도 서명도 화면에 올리지 않는다
 * (UX.md §6). 실패하면 조용히 넘어가고, 온체인 지급이 필요한 순간에 서버가
 * 사유를 돌려준다.
 */

export interface CreatorSession {
  id: string;
  email: string;
  xHandle?: string;
  address?: string;
}

async function post(path: string, body?: unknown): Promise<any> {
  const res = await fetch(path, {
    method: "POST",
    headers: {"content-type": "application/json"},
    body: JSON.stringify(body ?? {}),
  });
  return res.json();
}

/** 서버에 세션을 만든다. 실패해도 화면 로그인은 그대로 간다 */
export async function openSession(email: string): Promise<void> {
  try {
    await post("/api/session", {email});
  } catch {
    /* 서버가 없어도 데모 화면은 돈다 */
  }
}

export async function closeSession(): Promise<void> {
  try {
    await fetch("/api/session", {method: "DELETE"});
  } catch {
    /* 무시 */
  }
}

export async function currentSession(): Promise<CreatorSession | null> {
  try {
    const res = await fetch("/api/session");
    const body = (await res.json()) as {session?: CreatorSession | null};
    return body.session ?? null;
  } catch {
    return null;
  }
}

/**
 * 받을 주소를 세션에 묶는다. 이미 묶여 있으면 아무것도 하지 않는다.
 *
 * 서버가 주소를 본문에서 받지 않기 때문에 이걸 해 두지 않으면 지급이 막힌다.
 * 돌려주는 값은 이 크리에이터의 주소다 (묶기에 실패해도 주소 자체는 있다).
 */
export async function bindPayoutAddress(influencerId: string): Promise<string> {
  const address = ensureWallet(influencerId);
  try {
    const now = await currentSession();
    if (now?.address?.toLowerCase() === address.toLowerCase()) return address;
    const signature = await signOwnership(influencerId, bindMessage(influencerId));
    await post("/api/session/address", {address, signature});
  } catch {
    /* 못 묶으면 온체인 지급만 막힌다. 화면은 계속 돈다 */
  }
  return address;
}

export interface XLinkResult {
  status: "linked" | "deleted" | "unavailable" | "no_code" | "error";
  handle?: string;
  reason?: string;
}

/** X 계정 연결 — 코드 확인을 서버가 한다 */
export async function linkX(url: string): Promise<XLinkResult> {
  try {
    const body = await post("/api/session/x", {url});
    if (body.error) return {status: "error", reason: body.error};
    return body as XLinkResult;
  } catch {
    return {status: "error", reason: "확인 서버에 연결하지 못했어요."};
  }
}
