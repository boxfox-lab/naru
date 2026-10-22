import type {Address} from "viem";
import {identityReady, readAllIdentities, withRecentIdentities, type Identity} from "./identity";

/**
 * 핸들 → 주소 색인.
 *
 * **왜 필요한가.** 인증 코드는 지갑 주소에서 결정적으로 나오고(`lib/identity/link.ts`),
 * 크리에이터는 그걸 공개 게시물이나 소개글에 적는다. 즉 **코드는 남이 볼 수 있다.**
 * 그런데 발급 쪽은 주소로만 찾고 있었다 — 같은 핸들이 여러 주소에 묶이는 것을 막는
 * 코드가 어디에도 없었다. 남의 코드를 자기 채널에 올리면 그 채널이 두 주소에 묶인다.
 *
 * 매체가 X 하나일 때도 뚫려 있던 구멍인데, 채널 대여 시장이 있는 텔레그램이 붙으면
 * 값이 매겨진 공격이 된다. 그래서 매체 추가보다 이걸 먼저 막는다.
 *
 * ⚠️ **여기는 fail-closed 다.** 못 읽으면 "안 묶여 있음" 이 아니라 "모른다" 로
 * 돌려주고, 부르는 쪽이 인증을 거절한다. 지급 판정의 fail-open(관측 실패를 미달로
 * 바꾸지 않는다)과 방향이 반대이고, 이유가 다르다 — 인증을 한 번 거절하면 다시
 * 누르면 되지만, 잘못 묶으면 되돌릴 경로가 없다(우리 코드에 철회 도구가 없다).
 *
 * 색인 자체는 `campaignCache.ts` 와 같은 모양으로 감싼다. 전수 훑기 + 로그당
 * `getAttestation` 한 번이라 인증마다 돌리면 RPC 를 갈아 먹는다.
 */

/** 인증은 드물게 일어난다. 캠페인 목록(20초)보다 길게 들고 있어도 된다 */
const TTL = 5 * 60_000;

/*
 * `globalThis` 에 둔다 — Next 는 공개 페이지와 `pages/api` 를 따로 묶어 모듈이 두 벌 생긴다. 모듈 변수면 API 가
 * 비운 캐시를 페이지 쪽은 TTL 동안 그대로 써서, 저장 직후 페이지가 옛 값을 그렸다 (2026-10-22 QA).
 */
interface IndexState {
  cache: {at: number; data: Identity[]} | null;
  /** 마지막으로 **성공한** 읽기. RPC 가 잠깐 흔들려도 인증이 통째로 멎지 않게 하는 바닥 */
  lastGood: Identity[] | null;
  /**
   * 진행 중인 읽기와, 그 읽기가 시작된 시점의 세대.
   * 세대가 바뀌면(= 누가 색인을 버렸으면) 그 읽기 결과는 못 쓴다.
   */
  inFlight: {gen: number; p: Promise<Identity[]>} | null;
  generation: number;
}
const g = globalThis as {__naruIdentityIndex?: IndexState};
const st = (g.__naruIdentityIndex ??= {cache: null, lastGood: null, inFlight: null, generation: 0});

/**
 * 인증이 성공하면 색인이 낡는다. 다음 사람이 새 값을 읽게 비운다.
 *
 * ⚠️ **`lastGood` 도 같이 버린다.** 전에는 `cache` 만 비웠다. 그러면 방금 발급한
 * 신원이 빠진 스냅샷이 바닥에 남아서, 다음 사람의 읽기가 실패하는 순간 그 옛
 * 스냅샷으로 중복 검사를 한다 — 방금 묶인 계정이 "아직 아무에게도 안 묶임" 으로
 * 보이고 두 번째 지갑에 또 묶인다. 머리말이 fail-closed 라고 적어 둔 것이
 * 실제로는 fail-open 이었다. 버리면 읽기가 실패했을 때 `unreadable` 로 떨어지고,
 * 부르는 쪽이 인증을 거절한다.
 *
 * ⚠️ **진행 중인 읽기도 같이 버린다.** `cache`·`lastGood` 만 비우면 `load()` 가
 * 아직 안 끝난 옛 읽기를 그대로 돌려줬다. 전수 훑기는 수 초 걸리므로 그 창이
 * 넓다 — 앞사람이 시작한 읽기가 도는 동안 A 가 핸들 H 를 인증하면, A 의 잠금
 * 안에서 부른 `load()` 가 **H 가 아직 없던 스냅샷**을 받는다. A 가 발급을 마치고
 * B 가 같은 H 로 들어와도 마찬가지라 H 하나가 두 지갑에 묶인다. `generation` 을
 * 올려서 그 이전에 시작한 읽기는 캐시에도 못 앉고 다음 `load()` 를 막지도 못하게
 * 한다.
 */
export function dropIdentityIndex() {
  st.cache = null;
  st.lastGood = null;
  st.generation += 1;
  st.inFlight = null;
}

function load(): Promise<Identity[]> {
  if (st.inFlight) return st.inFlight.p;
  const gen = st.generation;
  const p = readAllIdentities()
    .then((read) => {
      const data = withRecentIdentities(read);
      /* 읽는 사이에 색인을 버렸으면 이 스냅샷은 이미 낡았다. 앉히지 않는다 */
      if (gen === st.generation) {
        st.cache = {at: Date.now(), data};
        st.lastGood = data;
      }
      return data;
    })
    .finally(() => {
      /* 내가 세운 것만 치운다 — 남의 읽기를 지우면 그 읽기가 두 번 돈다 */
      if (st.inFlight?.gen === gen) st.inFlight = null;
    });
  st.inFlight = {gen, p};
  return p;
}

export type HandleOwner =
  /** 확실히 읽었다. `owner` 가 null 이면 아직 아무에게도 안 묶였다 */
  | {status: "ok"; owner: Address | null}
  /** 지금은 모른다. **비어 있다는 뜻이 아니다** */
  | {status: "unreadable"};

/**
 * 이 매체의 이 핸들이 이미 다른 주소에 묶여 있는가.
 *
 * 핸들 비교는 대소문자를 구분하지 않는다 — 다섯 매체 어디서도 대소문자만 다른
 * 두 계정이 동시에 존재하지 않는다.
 */
export async function handleOwner(platform: string, handle: string): Promise<HandleOwner> {
  if (!identityReady()) {
    /* 어테스터 설정이 없으면 체인에 아무것도 없다. 막을 것도 없다 */
    return {status: "ok", owner: null};
  }

  let all: Identity[];
  if (st.cache && Date.now() - st.cache.at < TTL) {
    all = st.cache.data;
  } else {
    try {
      all = await load();
    } catch {
      /* 마지막 성공본이 있으면 그걸로 판단한다 — 없는 것보다 낫다 */
      if (!st.lastGood) return {status: "unreadable"};
      all = st.lastGood;
    }
  }

  const wantPlatform = platform.toLowerCase();
  const wantHandle = handle.trim().replace(/^@/, "").toLowerCase();
  let owner: Address | null = null;
  for (const id of all) {
    if (id.platform.toLowerCase() !== wantPlatform) continue;
    if (id.handle.trim().replace(/^@/, "").toLowerCase() !== wantHandle) continue;
    /* 나중 것이 이긴다 — 같은 사람이 재인증한 경우 */
    owner = id.address;
  }
  return {status: "ok", owner};
}

/**
 * 불변 식별자로도 같은 것을 본다.
 *
 * 핸들만 보면 놓친다: 계정이 핸들을 바꾼 뒤 옛 핸들을 남이 가져가면, 핸들은
 * 안 겹치는데 실제로는 같은 계정이 두 주소에 묶일 수 있다(반대 방향도 마찬가지).
 */
export async function authorIdOwner(platform: string, authorId: string): Promise<HandleOwner> {
  if (!identityReady() || !authorId) return {status: "ok", owner: null};

  let all: Identity[];
  if (st.cache && Date.now() - st.cache.at < TTL) {
    all = st.cache.data;
  } else {
    try {
      all = await load();
    } catch {
      if (!st.lastGood) return {status: "unreadable"};
      all = st.lastGood;
    }
  }

  const wantPlatform = platform.toLowerCase();
  let owner: Address | null = null;
  for (const id of all) {
    if (id.platform.toLowerCase() !== wantPlatform) continue;
    if (id.authorId !== authorId) continue;
    owner = id.address;
  }
  return {status: "ok", owner};
}

/**
 * 신원 전부 — 화면 표시용 (순위표의 주소 → 핸들).
 *
 * ⚠️ **검사에 쓰지 말 것.** 못 읽으면 마지막 성공본을 준다 (fail-open). 중복 검사는
 * `handleOwner` · `authorIdOwner` 를 쓴다 — 그쪽은 못 읽으면 `unreadable` 이다.
 */
export async function identitiesForDisplay(): Promise<Identity[]> {
  if (!identityReady()) return [];
  if (st.cache && Date.now() - st.cache.at < TTL) return st.cache.data;
  try {
    return await load();
  } catch {
    return st.lastGood ?? [];
  }
}
