/**
 * 네이버 블로그 계정 관측 — 이웃 수와 소개글.
 *
 * ⚠️ **이 파일은 게시물 관측과 일부러 갈라 두었다.** 여기 쓰는
 * `m.blog.naver.com/api/` 는 그쪽 robots.txt 의 `Disallow: /api/` 다. 자격 판정만
 * 이 경로에 의존하게 두고, **지급의 근거가 되는 게시물 관측은 robots 에 안 막힌
 * 경로만 쓴다** (`naverBlog.ts`). 이쪽이 막혀도 지급은 계속 돌아야 한다.
 *
 * 소개글은 RSS 의 `<channel><description>` 에서 읽는다 — 블로그 설정의 소개글이
 * 그대로 실린다. 주인만 고칠 수 있으니 소유 증명에 쓸 수 있고, 프로필 API 응답에는
 * 소개글 필드가 없다 (2026-09-07 실측).
 */

import {keccak256, toHex} from "viem";
import {decodeEntities, normalize} from "./html";
import type {ParseResult, ProfileResult} from "./types";

const UA = "Mozilla/5.0 (compatible; NaruAttestor/0.1)";
const BLOG_ID = /^[A-Za-z0-9_-]{1,40}$/;
const HOSTS = ["blog.naver.com", "m.blog.naver.com", "rss.blog.naver.com"];

/** `blog.naver.com/{blogId}` 또는 blogId 그 자체 */
export function parseNaverHandle(input: string): ParseResult {
  const bare = input.trim();
  if (BLOG_ID.test(bare)) return {ok: true, ref: bare};
  let url: URL;
  try {
    url = new URL(bare);
  } catch {
    return {ok: false, code: "bad_post_url"};
  }
  if (!HOSTS.includes(url.hostname.replace(/^www\./, "").toLowerCase())) {
    return {ok: false, code: "unsupported_host"};
  }
  const blogId =
    url.searchParams.get("blogId") ??
    (url.pathname.split("/").filter(Boolean)[0] ?? "").replace(/\.xml$/, "");
  return BLOG_ID.test(blogId) ? {ok: true, ref: blogId} : {ok: false, code: "bad_post_url"};
}

interface BlogApi {
  isSuccess?: boolean;
  result?: {
    blogId?: string;
    blogNo?: number;
    nickName?: string;
    subscriberCount?: number;
    blogDirectoryName?: string;
  };
  error?: {code?: string};
}

/** RSS `<channel><description>` — 블로그 소개글. 인증 코드가 여기 들어간다 */
export function parseRssDescription(xml: string): string {
  /* 채널 설명이 글마다 붙는 설명보다 먼저 온다. 첫 번째를 쓴다 */
  const m = xml.match(/<description>\s*(?:<!\[CDATA\[([\s\S]*?)\]\]>|([\s\S]*?))\s*<\/description>/);
  const raw = m?.[1] ?? m?.[2] ?? "";
  return normalize(decodeEntities(raw)).trim();
}

/**
 * 소개글을 읽는다. **못 읽으면 `null` 이다 — 빈 문자열이 아니다.**
 *
 * ⚠️ 전에는 실패를 `""` 로 눕혔다. 그러면 소유 증명이 "코드가 없다" 라는 확정
 * 판정으로 나간다 — 소개글에 코드를 제대로 넣어 둔 사람이 RSS 가 흔들린 그 순간에
 * "코드를 넣은 뒤 다시 해주세요" 를 받고, 시키는 대로 해도 원인(읽기 실패)과
 * 무관해서 안 풀린다. 관측 실패와 판정을 합치지 않는 게 이 파일의 원칙인데
 * 여기서만 깨져 있었다.
 */
async function readBio(blogId: string): Promise<string | null> {
  try {
    const res = await fetch(`https://rss.blog.naver.com/${encodeURIComponent(blogId)}.xml`, {
      headers: {"User-Agent": UA},
      /* ⚠️ 별칭 blogId 는 302 로 정본으로 넘어간다. 따라가면 남의 소개글을 읽는다 */
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    return parseRssDescription(await res.text());
  } catch {
    return null;
  }
}

export async function observeNaverBlogProfile(handle: string): Promise<ProfileResult> {
  const blogId = handle.trim();
  if (!BLOG_ID.test(blogId)) return {status: "unavailable", reason: "not a blog id"};

  let body: BlogApi;
  try {
    const res = await fetch(
      `https://m.blog.naver.com/api/blogs/${encodeURIComponent(blogId)}`,
      {
        headers: {
          "User-Agent": UA,
          /* ⚠️ referer 가 없으면 403 이다 */
          referer: `https://m.blog.naver.com/${blogId}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    /*
     * ⚠️ 없는 blogId 는 **HTTP 400** 에 `blog_id_invalidate` 를 담아 온다
     * (2026-09-07 실측). 상태 코드로 먼저 끊으면 "없는 계정" 과 "못 읽음" 이
     * 합쳐진다 — 본문을 먼저 읽는다.
     */
    body = (await res.json().catch(() => null)) as BlogApi | null as BlogApi;
    if (!body) return {status: "unavailable", reason: `HTTP ${res.status}`};
  } catch (err) {
    return {status: "unavailable", reason: (err as Error).message};
  }

  if (body.isSuccess === false) {
    /* 없는 blogId 는 `blog_id_invalidate` 로 온다. 읽기 실패와 구분된다 */
    return body.error?.code === "blog_id_invalidate"
      ? {status: "missing"}
      : {status: "unavailable", reason: body.error?.code ?? "api said not ok"};
  }

  const r = body.result;
  if (!r || typeof r.subscriberCount !== "number") {
    return {status: "unavailable", reason: "no subscriber count in the response"};
  }

  const bio = await readBio(r.blogId ?? blogId);

  return {
    status: "ok",
    /*
     * ⚠️ 응답의 `blogId` 를 쓴다. 입력이 별칭이면 정본과 다르다
     * (`naver_diary` → `naverofficial`). 별칭으로 묶으면 나중에 같은 사람인지
     * 확인이 안 된다.
     */
    profile: {
      handle: r.blogId ?? blogId,
      /* blogNo 가 불변이다. 문자열 blogId 는 별칭이 생긴다 */
      authorId: typeof r.blogNo === "number" ? String(r.blogNo) : "",
      followers: r.subscriberCount,
      /* 네이버가 계산한 정확한 수다. 자르지 않는다 */
      resolution: 1,
      bio,
      createdAt: null,
      snapshotHash: keccak256(
        toHex(
          JSON.stringify({
            p: "naver",
            blogNo: r.blogNo ?? null,
            blogId: r.blogId ?? blogId,
            followers: r.subscriberCount,
          }),
        ),
      ),
      fetchedAt: Math.floor(Date.now() / 1000),
    },
  };
}
