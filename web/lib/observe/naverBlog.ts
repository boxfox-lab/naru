/**
 * 네이버 블로그 게시물 관측 — 서버 전용.
 *
 * 구조적으로 X 보다 나은 점이 하나 있다: **귀속이 URL 로 증명된다.**
 * `m.blog.naver.com/{blogId}/{logNo}` 는 그 글이 그 blogId 의 것일 때만 200 이다 —
 * 남의 글 주소를 자기 blogId 로 물으면 404 다. 응답에서 작성자를 파싱해 대조할
 * 필요가 없다.
 *
 * 구조적으로 나쁜 점도 하나 있다: **본문을 나중에 고칠 수 있다.** 같은 logNo 로
 * 내용만 갈린다. 지급 이후 광고 문구만 지워도 주소가 그대로라, 관측 1회로 끝나는
 * 지금 구조로는 막지 못한다 — 귀속 기간 재관측이 따로 필요하다.
 *
 * ⚠️ **어테스터에는 아직 이 매체가 없다.** 지급은 `web/pages/api/payout.ts` 가
 * 하므로 동작에 구멍은 없지만, 어테스터 CLI 로는 이 매체를 관측할 수 없다.
 *
 * ⚠️ **`blog.naver.com/{id}/{logNo}` 를 쓰지 않는다.** 302 가 아니라 200 인데
 * iframe 껍데기라 본문이 없다. `m.blog` 쪽이 한 번에 전문을 준다.
 *
 * ⚠️ **이 파일은 robots 에 막힌 경로를 쓰지 않는다.** 자격 판정용 프로필 API
 * (`m.blog.naver.com/api/`)는 `naverProfile.ts` 에 따로 뒀다 — 그쪽이 막혀도
 * 지급의 근거가 되는 게시물 관측은 계속 돌아야 한다.
 */

import {keccak256, toHex} from "viem";
import {blockByClass, richText} from "./html";
import {
  SourceKind,
  canonicalize,
  retryObserve,
  type ObserveAdapter,
  type ObserveResult,
  type Observation,
  type ParseResult,
} from "./types";
import {observeNaverBlogProfile, parseNaverHandle} from "./naverProfile";

const HOSTS = ["blog.naver.com", "m.blog.naver.com", "rss.blog.naver.com"];
const UA = "Mozilla/5.0 (compatible; NaruAttestor/0.1)";

const BLOG_ID = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * `blog.naver.com/{blogId}/{logNo}` · `m.blog…` ·
 * `PostView.naver?blogId=&logNo=` · `?Redirect=Log&logNo=`
 */
export function parseNaverRef(input: string): ParseResult {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return {ok: false, code: "bad_post_url"};
  }
  if (!HOSTS.includes(url.hostname.replace(/^www\./, "").toLowerCase())) {
    return {ok: false, code: "unsupported_host"};
  }

  const qBlog = url.searchParams.get("blogId");
  const qLog = url.searchParams.get("logNo");
  const parts = url.pathname.split("/").filter(Boolean);
  const blogId = qBlog ?? parts[0] ?? "";
  const logNo = qLog ?? parts[1] ?? "";

  if (!BLOG_ID.test(blogId) || !/^\d{6,20}$/.test(logNo)) return {ok: false, code: "bad_post_url"};
  return {ok: true, ref: `${blogId}/${logNo}`};
}

/**
 * 본문을 꺼낸다. 파싱만 한다 — 테스트가 고정본으로 직접 부른다.
 *
 * ⚠️ 경계를 `se-main-container` 블록으로 정확히 잡는다. 끝을 안 자르면
 * "공감을 삭제하시겠습니까" · "블로그 마켓 가입 완료" 같은 화면 문자열이 본문에
 * 섞여 들어와, 금칙어 규칙이 우리가 넣지도 않은 문자열에 걸린다.
 */
export function parseNaverPost(html: string, ref: string, fetchedAt: number): ObserveResult {
  const body = blockByClass(html, "se-main-container");
  if (body === null) return {status: "unavailable", reason: "no post body in the page"};

  const [blogId, logNo] = ref.split("/");
  const {text, restored} = richText(body);
  if (!text.trim()) return {status: "unavailable", reason: "empty post body"};

  const observation: Observation = {
    platform: "naver",
    postId: ref,
    /*
     * 귀속이 URL 로 증명된다 — 이 주소가 200 을 냈다는 것 자체가 그 글이 이
     * blogId 의 것이라는 뜻이다. 불변 식별자(blogNo)는 프로필에서 채운다.
     */
    authorId: "",
    authorHandle: blogId ?? "",
    text,
    restored,
    canonical: canonicalize(restored),
    /*
     * ⚠️ 게시 시각은 게시물 페이지에 없다. `blog_date` 는 서버에서 비어 오고 JS 가
     * 채운다. 지어내지 않고 null 로 둔다 — 필요하면 목록 API 의 `addDate` 를
     * 읽어야 하는데, 그쪽은 robots 에 막힌 경로라 지급 근거로 쓰지 않는다.
     */
    createdAt: null,
    metrics: {},
    snapshotHash: keccak256(
      toHex(JSON.stringify({p: "naver", post: ref, blogId, logNo, text: canonicalize(restored)})),
    ),
    fetchedAt,
  };
  return {status: "ok", observation};
}

async function fetchOnce(ref: string): Promise<ObserveResult> {
  const fetchedAt = Math.floor(Date.now() / 1000);
  const [blogId, logNo] = ref.split("/");
  const url = `https://m.blog.naver.com/${encodeURIComponent(blogId ?? "")}/${encodeURIComponent(logNo ?? "")}`;

  let html: string;
  try {
    const res = await fetch(url, {
      headers: {"User-Agent": UA, Accept: "text/html"},
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    /*
     * ⚠️ 404 는 삭제·비공개·애초에 없음·남의 글을 구분하지 못한다. 넷 다 같은
     * 404 + 113바이트다. 화면 문구에서 "삭제됐다" 로 단정하지 않는다.
     */
    if (res.status === 404) return {status: "deleted", postId: ref};
    if (res.status === 429) return {status: "unavailable", reason: "rate limited (429)"};
    if (!res.ok) return {status: "unavailable", reason: `HTTP ${res.status}`};
    html = await res.text();
  } catch (err) {
    return {status: "unavailable", reason: `network error: ${(err as Error).message}`};
  }

  return parseNaverPost(html, ref, fetchedAt);
}

export async function observeNaverPost(ref: string, retries = 3): Promise<ObserveResult> {
  return retryObserve(() => fetchOnce(ref), retries);
}

export const naverAdapter: ObserveAdapter = {
  platform: "naver",
  onchain: "NaverBlog",
  sourceKind: SourceKind.WEB_PREVIEW,
  /*
   * 소개글에 코드를 넣는다. 게시물로 하면 인증만을 위해 글을 하나 올려야 하고,
   * 그 글을 비공개로 돌리면 우리가 못 읽는다.
   */
  ownership: "bio_code",
  hosts: HOSTS,
  parseRef: parseNaverRef,
  parseHandle: parseNaverHandle,
  observePost: (ref) => observeNaverPost(ref),
  observeProfile: (handle) => observeNaverBlogProfile(handle),
};
