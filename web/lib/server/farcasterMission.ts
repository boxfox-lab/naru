import type {Address} from "viem";
import type {Mission} from "@/lib/core/types";
import {findIdentities} from "./identity";

/**
 * Farcaster 미션의 판정 — 팔로우 · 리캐스트 · 답글. 허브의 **서명된 공개 메시지**로 본다.
 *
 * X 와 달리 Farcaster 는 팔로우 · 리캐스트가 누구나 읽는 공개 기록이라 무료로 판정된다. 판정 근거가 공개라
 * 누구든 같은 허브에 다시 물어 확인할 수 있다 (공개 글 판정과 같은 등급).
 *
 * 참여자의 Farcaster 계정(fid)은 그 지갑에 묶인 신원 어테스테이션에서 꺼낸다 — 계정 연결(`/api/session/link`)이 먼저다.
 * ⚠️ 허브 NotFound(400)만 "안 했다" 로 본다. 나머지 실패는 "못 읽음" — 한 사람에게 다시 하라고 말하지 않는다.
 */
const HUB = "https://snap.farcaster.xyz:3381";

export type FcVerdict = {ok: true; fid: number} | {ok: false; code: "fc_no_link" | "fc_not_done" | "fc_unreadable"};

async function hub(path: string): Promise<{status: "found"; body: unknown} | {status: "missing"} | {status: "unreadable"}> {
  try {
    const res = await fetch(`${HUB}${path}`, {headers: {Accept: "application/json"}, signal: AbortSignal.timeout(10_000)});
    if (res.ok) return {status: "found", body: await res.json()};
    if (res.status === 400) {
      const text = await res.text();
      return /NotFound/i.test(text) ? {status: "missing"} : {status: "unreadable"};
    }
    return {status: "unreadable"};
  } catch {
    return {status: "unreadable"};
  }
}

/** 이 지갑에 묶인 Farcaster fid. 없으면 null, 못 읽으면 "unreadable" */
export async function linkedFid(who: Address): Promise<number | null | "unreadable"> {
  const lookup = await findIdentities(who);
  if (lookup.status === "unreadable") return "unreadable";
  const id = lookup.identities.find((i) => i.platform.trim().toLowerCase() === "farcaster");
  const fid = Number(id?.authorId);
  return Number.isSafeInteger(fid) && fid > 0 ? fid : null;
}

/** 체인 · 허브를 묻지 않는 판정 — 이미 읽은 사실로. 테스트가 직접 부른다 */
export function repliedTo(messages: unknown, target: {fid: number; hash: string}): boolean {
  const list = (messages as {messages?: Array<{data?: {castAddBody?: {parentCastId?: {fid?: number; hash?: string}}}}>})?.messages ?? [];
  return list.some((m) => {
    const p = m.data?.castAddBody?.parentCastId;
    return p?.fid === target.fid && p?.hash?.toLowerCase() === target.hash.toLowerCase();
  });
}

/** 답글은 그 사람의 최근 캐스트에서 찾는다 (최대 3쪽 · 300건). 원글의 답글 목록을 다 훑는 것보다 짧다 */
const REPLY_PAGES = 3;

export async function checkFarcaster(mission: Mission, who: Address): Promise<FcVerdict> {
  const me = await linkedFid(who);
  if (me === "unreadable") return {ok: false, code: "fc_unreadable"};
  if (me === null) return {ok: false, code: "fc_no_link"};
  return farcasterDone(mission, me);
}

/** fid 를 안 뒤의 판정 — 허브만 묻는다 */
export async function farcasterDone(mission: Mission, me: number): Promise<FcVerdict> {
  const target = Number(mission.params.fid);
  const cast = String(mission.params.cast ?? "");
  const action = mission.params.action;

  if (action === "follow") {
    const r = await hub(`/v1/linkById?fid=${me}&target_fid=${target}&link_type=follow`);
    return r.status === "found" ? {ok: true, fid: me} : {ok: false, code: r.status === "missing" ? "fc_not_done" : "fc_unreadable"};
  }
  if (action === "recast") {
    const r = await hub(`/v1/reactionById?fid=${me}&reaction_type=Recast&target_fid=${target}&target_hash=${cast}`);
    return r.status === "found" ? {ok: true, fid: me} : {ok: false, code: r.status === "missing" ? "fc_not_done" : "fc_unreadable"};
  }
  let token = "";
  for (let page = 0; page < REPLY_PAGES; page++) {
    const r = await hub(`/v1/castsByFid?fid=${me}&pageSize=100&reverse=true${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`);
    if (r.status !== "found") return {ok: false, code: "fc_unreadable"};
    if (repliedTo(r.body, {fid: target, hash: cast})) return {ok: true, fid: me};
    token = (r.body as {nextPageToken?: string}).nextPageToken ?? "";
    if (!token) break;
  }
  return {ok: false, code: "fc_not_done"};
}
