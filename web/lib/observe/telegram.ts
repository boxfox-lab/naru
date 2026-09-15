/**
 * 텔레그램 공개 채널 게시물 관측 — 서버 전용.
 *
 * X 의 게스트 토큰 GraphQL 같은 비공식 경로가 아니라, 텔레그램이 임베드용으로
 * 공개한 위젯 HTML 이다. 인증도 심사도 UA 도 필요 없다.
 *
 * ⚠️ **어테스터에는 아직 이 매체가 없다.** `attestor/` 는 독립된 pnpm 프로젝트라
 * 소스를 공유할 수 없고, 지금은 X 하나만 안다 (`attestor/src/observe/x/`).
 * 어테스터 CLI 로 이 매체의 게시물을 관측하려면 같은 판정을 그쪽에 복제해야 한다.
 * 지급 자체는 `web/pages/api/payout.ts` 가 하므로 지금 동작에는 구멍이 없지만,
 * 두 쪽이 갈리면 화면이 "확인됨" 이라 한 글을 어테스터가 지급 불가로 판정한다.
 *
 * ⚠️ **`?embed=1` 없이 읽으면 안 된다.** 비-embed 페이지는 삭제된 글에 HTTP 200 과
 * 함께 **채널 소개문**을 `og:description` 으로 붙여 준다 — 존재하지 않는 글이
 * 본문 있는 글로 보인다. 판정은 embed 위젯의 `Post not found` 로만 한다.
 *
 * ⚠️ `og:description` 을 규칙 판정에 쓰면 안 된다. 예고 없이 잘린다 (1,273자 글이
 * 1,027자에서 끊긴 실측이 있고, 2,148자 글은 온전했다 — 길이로 예측이 안 된다).
 * 미디어 글에는 태그 자체가 없다.
 *
 * ⚠️ **텔레그램은 메시지를 수정해도 id 가 바뀌지 않는다.** X 는 수정하면 새 글이
 * 되는데 여기는 같은 주소에서 내용만 갈린다 — 규칙을 통과해 지급받은 뒤 광고
 * 문구만 지워도 주소는 그대로다. 위젯에 `edited` 표식은 붙지만 **수정 시각이
 * 없어서** 우리 관측 이후인지 구분할 수 없다. 지금 구조(관측 1회 → 지급)로는
 * 막지 못한다 — 귀속 기간 재관측이 따로 필요하다.
 */

import {keccak256, toHex} from "viem";
import {blockByClass, normalize, richText} from "./html";
import {
  SourceKind,
  canonicalize,
  retryObserve,
  type ObserveAdapter,
  type ObserveResult,
  type Observation,
  type OwnershipReject,
  type ParseResult,
  type ProfileResult,
} from "./types";

const HOSTS = ["t.me", "telegram.me", "telegram.dog"];

/** UA 는 필요 없지만(실측) 붙여 둔다 — 나중에 요구가 바뀌어도 티가 안 난다 */
const UA = "Mozilla/5.0 (compatible; NaruAttestor/0.1)";

/** 채널명 규칙. 텔레그램 username 은 영문·숫자·밑줄 5~32자다 */
const CHANNEL = /^[A-Za-z0-9_]{4,32}$/;

/** `t.me/{ch}/{id}` · `t.me/s/{ch}/{id}` · `tg://resolve?domain=…&post=…` */
export function parseTelegramRef(input: string): ParseResult {
  const trimmed = input.trim();

  if (trimmed.toLowerCase().startsWith("tg://resolve")) {
    const q = new URLSearchParams(trimmed.slice(trimmed.indexOf("?") + 1));
    const channel = q.get("domain") ?? "";
    const post = q.get("post") ?? "";
    return CHANNEL.test(channel) && /^\d{1,12}$/.test(post)
      ? {ok: true, ref: `${channel}/${post}`}
      : {ok: false, code: "bad_post_url"};
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return {ok: false, code: "bad_post_url"};
  }
  if (!HOSTS.includes(url.hostname.replace(/^www\./, "").toLowerCase())) {
    return {ok: false, code: "unsupported_host"};
  }

  /* `/s/` 는 채널 미리보기 주소다. 사람들이 이 주소로도 붙여 넣는다 */
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "s") parts.shift();
  const [channel, post] = parts;
  if (!channel || !post) return {ok: false, code: "bad_post_url"};
  return CHANNEL.test(channel) && /^\d{1,12}$/.test(post)
    ? {ok: true, ref: `${channel}/${post}`}
    : {ok: false, code: "bad_post_url"};
}

/** `t.me/{ch}` 또는 `@ch` */
export function parseTelegramHandle(input: string): ParseResult {
  const trimmed = input.trim().replace(/^@/, "");
  if (CHANNEL.test(trimmed)) return {ok: true, ref: trimmed};
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return {ok: false, code: "bad_post_url"};
  }
  if (!HOSTS.includes(url.hostname.replace(/^www\./, "").toLowerCase())) {
    return {ok: false, code: "unsupported_host"};
  }
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "s") parts.shift();
  const channel = parts[0] ?? "";
  return CHANNEL.test(channel) ? {ok: true, ref: channel} : {ok: false, code: "bad_post_url"};
}

/** `data-view` 안의 base64url JSON. `c` 가 채널의 불변 id 다 */
function channelId(html: string): string {
  const raw = html.match(/data-view\s*=\s*"([A-Za-z0-9_-]+)"/)?.[1];
  if (!raw) return "";
  try {
    const json = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as {c?: number};
    /*
     * ⚠️ 같은 응답의 `t`(요청 시각)·`h`(nonce)는 요청마다 바뀐다. `c` 와 `p` 만
     * 안정적이다 — 그래서 응답 원문을 해시하면 안 된다.
     */
    return typeof json.c === "number" ? String(json.c) : "";
  } catch {
    return "";
  }
}

/** 위젯 HTML 을 관측으로 바꾼다. 파싱만 한다 — 테스트가 고정본으로 직접 부른다 */
export function parseTelegramWidget(html: string, ref: string, fetchedAt: number): ObserveResult {
  if (/tgme_widget_message_error/.test(html) && /Post not found/i.test(html)) {
    return {status: "deleted", postId: ref};
  }

  /* `data-post` 는 소문자로 정규화돼 온다 (`pythontelegrambotgroup/1`) */
  const post = html.match(/data-post\s*=\s*"([^"]+)"/)?.[1] ?? "";
  const handle = post.split("/")[0] ?? "";
  if (!handle) return {status: "unavailable", reason: "no author in the widget"};

  /*
   * 그룹 메시지는 본문 블록 자체가 없다. 아무나 글을 쓸 수 있어서 "이 글을
   * 올렸다" 가 소유 증명이 되지 않는 자리다 — 본문을 못 읽는 게 다행이지만,
   * 그건 우리가 기대는 우연이지 보장이 아니라 채널 여부를 따로 확인한다.
   */
  const body = blockByClass(html, "tgme_widget_message_text");
  if (body === null) return {status: "unavailable", reason: "no message text in the widget"};

  /* 관측에 안 실리는 판정이라 여기서 기억해 둔다 (`authorGuard` 가 읽는다) */
  rememberForwarded(ref, isForwarded(html));

  const {text, restored} = richText(body);
  const when = html.match(/<time\b[^>]*\bdatetime\s*=\s*"([^"]+)"/i)?.[1];
  const parsed = when ? Date.parse(when) : NaN;

  const observation: Observation = {
    platform: "telegram",
    postId: ref,
    authorId: channelId(html),
    authorHandle: handle,
    text,
    restored,
    canonical: canonicalize(restored),
    createdAt: Number.isNaN(parsed) ? null : Math.floor(parsed / 1000),
    metrics: {},
    /*
     * ⚠️ 응답 바이트가 아니라 뽑아낸 부분집합을 해시한다. `data-view` 의 nonce 가
     * 요청마다 바뀌어서, 원문을 해시하면 같은 글을 두 번 받아도 값이 달라진다 —
     * 제3자 재대조라는 이 값의 목적이 통째로 사라진다.
     */
    snapshotHash: keccak256(
      toHex(
        JSON.stringify({
          p: "telegram",
          post: ref,
          author: channelId(html),
          handle,
          text: canonicalize(restored),
        }),
      ),
    ),
    fetchedAt,
  };
  return {status: "ok", observation};
}

/** 전달된 글인가 — 남의 광고 게시물을 자기 채널로 옮긴 것이다 */
export function isForwarded(html: string): boolean {
  return /tgme_widget_message_forwarded_from/.test(html);
}

/**
 * 전달 여부는 HTML 에만 있고 관측(`Observation`)에는 안 남는다. 그 판정만 따로 든다.
 *
 * ⚠️ 채우는 자리는 `parseTelegramWidget` **하나뿐**이다. 네트워크를 타는 쪽에서
 * 따로 채우면 고정본으로 돌리는 검사가 이 가드를 통과해 버려서, 지급 경로가
 * 뚫려도 검사에서는 안 보인다.
 *
 * ⚠️ **크기를 묶는다.** `/api/observe` 는 세션을 요구하지 않아서 누구나 이 표를
 * 키울 수 있고, 키는 입력 주소에서 만든 `{채널}/{글번호}` 다 — 텔레그램 username
 * 은 대소문자를 안 가리고 글번호에 앞자리 0 을 붙여도 같은 글이라, **글 하나로도
 * 서로 다른 키를 얼마든지 만들 수 있다.** PM2 로 계속 도는 프로세스에서 이게
 * 영구히 쌓이면 메모리가 끝없이 자란다.
 */
const FORWARDED_MAX = 500;
const forwarded = new Map<string, boolean>();

/**
 * 표에 넣고 오래된 것부터 버린다.
 *
 * ⚠️ 버리는 건 "모름" 이 되고, `authorGuard` 는 모름을 통과시키지 않는다
 * (전달된 글로 본다). 그래서 상한은 **한 요청이 관측한 뒤 그 판정을 읽기까지**
 * 다른 관측이 그만큼 끼어들 수 없을 만큼 넉넉해야 한다 — 그 사이는 같은 요청
 * 안이라 밀리초 단위다.
 */
function rememberForwarded(ref: string, value: boolean): void {
  /* 다시 넣을 때 삽입 순서를 갱신한다 — Map 은 넣은 순서를 지킨다 */
  forwarded.delete(ref);
  forwarded.set(ref, value);
  while (forwarded.size > FORWARDED_MAX) {
    const oldest = forwarded.keys().next();
    if (oldest.done) break;
    forwarded.delete(oldest.value);
  }
}

async function fetchOnce(ref: string): Promise<ObserveResult> {
  const fetchedAt = Math.floor(Date.now() / 1000);
  const [channel, post] = ref.split("/");
  const url = `https://t.me/${encodeURIComponent(channel ?? "")}/${encodeURIComponent(post ?? "")}?embed=1&mode=tme`;

  let html: string;
  try {
    const res = await fetch(url, {
      headers: {"User-Agent": UA, Accept: "text/html"},
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    /* 채널이 없거나 비공개면 302 다. 삭제와 다르게 다룬다 */
    if (res.status >= 300 && res.status < 400) {
      return {status: "unavailable", reason: `redirected (${res.status})`};
    }
    if (res.status === 429) return {status: "unavailable", reason: "rate limited (429)"};
    if (!res.ok) return {status: "unavailable", reason: `HTTP ${res.status}`};
    html = await res.text();
  } catch (err) {
    return {status: "unavailable", reason: `network error: ${(err as Error).message}`};
  }

  /* 전달 여부는 파서가 기억한다 — 두 곳에서 채우면 한쪽만 도는 경로가 생긴다 */
  return parseTelegramWidget(html, ref, fetchedAt);
}

export async function observeTelegramPost(ref: string, retries = 3): Promise<ObserveResult> {
  return retryObserve(() => fetchOnce(ref), retries);
}

/**
 * 이 채널이 **직접 쓴 글인가**.
 *
 * 전달된 글은 URL 도 `data-post` 도 `data-view` 의 채널 id 도 전부 옮긴 채널
 * 것이 되고 본문만 원본이다. 즉 작성자 대조가 그대로 통과한다 — 남의 광고문을
 * 한 번 전달하는 것으로 지급을 받을 수 있고, N 개 채널이 각자 받을 수 있다.
 *
 * 인증 경로와 지급 경로가 **둘 다** 이걸 본다. 그래서 소유 증명(채널인가)에서
 * 떼어 놨다 — 지급마다 채널 여부를 다시 물으면 그 요청이 흔들릴 때 정상 지급이
 * `not_a_channel` 로 막힌다.
 */
async function authorGuard(obs: Observation): Promise<OwnershipReject | null> {
  /*
   * ⚠️ `undefined` 를 통과로 보지 않는다. 이 표는 같은 프로세스에서 방금 관측한
   * 글에만 채워지므로, 값이 없다는 건 전달 여부를 **모른다**는 뜻이다.
   * 모르는 채로 통과시키면 이 가드가 있으나 마나다.
   */
  return forwarded.get(obs.postId) === false ? null : "forwarded_post";
}

/**
 * 소유 증명의 매체별 가드.
 *
 * 두 가지를 본다:
 *   1. **전달된 글이 아닌가** (`authorGuard`) — 남의 광고 게시물을 자기 채널로
 *      전달하면 URL 은 자기 채널 것이 되지만 쓴 사람은 남이다
 *   2. **그룹이 아닌 채널인가** — 그룹은 아무나 글을 쓸 수 있어서 "이 글을 올렸다"
 *      가 소유 증명이 되지 않는다
 */
async function ownershipGuard(obs: Observation): Promise<OwnershipReject | null> {
  const notAuthor = await authorGuard(obs);
  if (notAuthor) return notAuthor;
  const kind = await channelKind(obs.authorHandle);
  /* 못 읽었으면 통과시키지 않는다 — 인증은 다시 누르면 된다 */
  return kind === "channel" ? null : "not_a_channel";
}

/** `t.me/s/{ch}` 가 200 이면 채널, 302 면 그룹이다 (실측) */
async function channelKind(handle: string): Promise<"channel" | "group" | "unknown"> {
  try {
    const res = await fetch(`https://t.me/s/${encodeURIComponent(handle)}`, {
      headers: {"User-Agent": UA},
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return "channel";
    if (res.status >= 300 && res.status < 400) return "group";
    return "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * 구독자 수를 뽑는다.
 *
 * ⚠️ **정확한 값이다.** `t.me/s/{ch}` 헤더의 `9.61M` 은 반올림이라 쓰지 않는다.
 * ⚠️ 구분자는 U+00A0 가 아니라 **일반 공백**이고 세 자리마다 들어간다.
 * ⚠️ 그룹은 같은 자리에 `10 033 members, 1 533 online` 이 온다 — `subscribers` 로
 * 끝나는지가 채널 판별의 두 번째 근거다.
 */
export function parseSubscribers(html: string): number | null {
  const extra = blockByClass(html, "tgme_page_extra");
  if (extra === null) return null;
  const m = normalize(extra).match(/([\d\s,]+)\s*subscribers/i);
  if (!m?.[1]) return null;
  const n = Number(m[1].replace(/[\s,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * 그 핸들이 실제로 존재하는가.
 *
 * ⚠️ **없는 핸들도 HTTP 200 이다** (2026-09-07 실측). 조사 단계에서는 302 로
 * 나왔는데 실제로는 200 에 "If you have Telegram, you can contact @X right away"
 * 라는 일반 안내 페이지가 온다. 상태 코드로 판정하면 없는 계정이 있는 것으로
 * 보인다. 존재하는 계정에만 있는 `tgme_page_title` 로 가른다.
 */
export function pageExists(html: string): boolean {
  return blockByClass(html, "tgme_page_title") !== null;
}

export async function observeTelegramChannel(handle: string): Promise<ProfileResult> {
  const channel = handle.trim().replace(/^@/, "");
  if (!CHANNEL.test(channel)) return {status: "unavailable", reason: "not a channel name"};

  let html: string;
  try {
    const res = await fetch(`https://t.me/${encodeURIComponent(channel)}`, {
      headers: {"User-Agent": UA, Accept: "text/html"},
      /* ⚠️ 없는 채널은 302 다. 따라가면 리다이렉트 뒤 200 을 성공으로 오독한다 */
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status >= 300 && res.status < 400) return {status: "missing"};
    if (!res.ok) return {status: "unavailable", reason: `HTTP ${res.status}`};
    html = await res.text();
  } catch (err) {
    return {status: "unavailable", reason: (err as Error).message};
  }

  if (!pageExists(html)) return {status: "missing"};

  const followers = parseSubscribers(html);
  if (followers === null) {
    /* 그룹이거나 형식이 바뀌었다. 0 으로 두면 조건 미달로 읽힌다 — 그러지 않는다 */
    return {status: "unavailable", reason: "no subscriber count on the page"};
  }

  const description = blockByClass(html, "tgme_page_description");

  return {
    status: "ok",
    profile: {
      handle: channel,
      /* 프로필 페이지에는 내부 id 가 없다. 게시물 관측에서 채운다 */
      authorId: "",
      followers,
      /* 텔레그램이 계산한 정확한 수다. 자르지 않는다 */
      resolution: 1,
      bio: description ? richText(description).text : "",
      createdAt: null,
      snapshotHash: keccak256(toHex(JSON.stringify({p: "telegram", channel, followers}))),
      fetchedAt: Math.floor(Date.now() / 1000),
    },
  };
}

export const telegramAdapter: ObserveAdapter = {
  platform: "telegram",
  onchain: "Telegram",
  sourceKind: SourceKind.WEB_PREVIEW,
  ownership: "post_code",
  hosts: HOSTS,
  parseRef: parseTelegramRef,
  parseHandle: parseTelegramHandle,
  observePost: (ref) => observeTelegramPost(ref),
  observeProfile: (handle) => observeTelegramChannel(handle),
  ownershipGuard,
  authorGuard,
};
