import type {Address} from "viem";
import {findIdentities, type Identity} from "./identity";
import {authorIdOwner, handleOwner, type HandleOwner} from "./identityIndex";

/**
 * 이 지갑에 묶인 X 계정의 불변 id. `identity_pending` 은 인증은 했는데 체인 기록이 아직 없는 상태,
 * `identity_outdated` 는 불변 id 가 없는 옛 기록이다 — 핸들을 바꾼 뒤 다른 지갑에 다시 묶으면 같은 계정인지 가릴 수 없어 다시 인증받는다
 */
export type XAccount = {ok: true; account: string} | {ok: false; code: "no_account_link" | "identity_unreadable" | "identity_pending" | "identity_outdated"};

type Lookup = Awaited<ReturnType<typeof findIdentities>>;

/**
 * 이 지갑이 **체인에 X 계정을 묶었고, 그 계정의 주인이 지금도 이 지갑인가.**
 *
 * 파트너 연결 미션과 `params.xOnchain` 을 건 글 미션은 체인 기록이 끝난 뒤에만 준다 — X 계정 하나에 한 번을 체인 기록으로 지킨다.
 * 쿠키(`linked`)는 안내를 고르는 데만 쓴다 — 통과시키지 않는다
 */
export async function xAccountOf(who: Address, o: {linked?: string | null; lookup?: Lookup} = {}): Promise<XAccount> {
  const lookup = o.lookup ?? (await findIdentities(who));
  if (lookup.status === "unreadable") return {ok: false, code: "identity_unreadable"};
  const x = lookup.identities.find((i) => i.platform.trim().toLowerCase() === "x");
  if (!x) return {ok: false, code: o.linked ? "identity_pending" : "no_account_link"};
  return judgeOwners(who, x, [await handleOwner("X", x.handle), ...(x.authorId ? [await authorIdOwner("X", x.authorId)] : [])]);
}

/** 색인이 말한 주인들로 판정한다. 남이 주인이면 거절, 모르거나 아직 색인에 없으면 잠시 뒤 */
export function judgeOwners(who: Address, x: Pick<Identity, "authorId">, owners: HandleOwner[]): XAccount {
  if (!x.authorId) return {ok: false, code: "identity_outdated"};
  const known = owners.map((o) => (o.status === "ok" ? o.owner?.toLowerCase() : undefined));
  if (known.some((o) => o && o !== who.toLowerCase())) return {ok: false, code: "no_account_link"};
  if (known.some((o) => !o)) return {ok: false, code: "identity_unreadable"};
  return {ok: true, account: x.authorId};
}

/**
 * `xOnchain` 글 미션의 근거 열쇠 — 글이 아니라 **X 계정마다 한 번.** 체인이 같은 열쇠를 캠페인 안에서 한 번만 적립하므로,
 * 같은 X 의 다른 글로 두 번째 지갑이 받지 못한다. ⚠️ 모양을 바꾸지 말 것
 */
export const xAccountWorkKey = (termId: number, account: string) => `xpost:${termId}:x:id:${account}`;
