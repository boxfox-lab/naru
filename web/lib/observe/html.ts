/**
 * HTML 에서 본문을 꺼내는 도구.
 *
 * X 는 응답이 JSON 이라 `JSON.parse` 가 이스케이프를 이미 풀어 준다. 텔레그램·
 * 네이버·TikTok 은 HTML 을 받아서 우리가 직접 풀어야 한다 — 그리고 이 자리에서
 * 틀리면 규칙 판정이 **조용히** 어긋난다. 링크 하나가 `&amp;` 로 남으면 링크
 * 규칙이 실패하고, 크리에이터는 왜 떨어졌는지 알 수 없다.
 */

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/**
 * 숫자 참조 하나를 글자로. 쓸 수 없는 값이면 null.
 *
 * ⚠️ **`Number.isFinite` 로는 못 막는다.** `String.fromCodePoint` 는 0x10FFFF 를
 * 넘는 값에 `RangeError` 를 던진다 (`&#x110000;` · `&#1114112;`). 그리고 이 함수를
 * 부르는 파싱기는 fetch 의 try 바깥에 있어서(`tiktok.ts` 의 `parseTikTokDetail`),
 * 던지면 `ObserveResult` 대신 예외가 API 핸들러까지 올라가 500 이 나간다. 화면은
 * 그 500 을 `unreachable` 로 읽어 "서버에 못 닿았어요" 를 띄우므로, 캡션에 그
 * 글자를 적은 게시물 하나가 자동 지급 경로에서 통째로 빠진다. TikTok 캡션은
 * HTML 이스케이프를 거치지 않은 JSON 문자열이라 이 값이 그대로 들어온다.
 *
 * 서로게이트 자리(D800–DFFF)도 안 만든다. 짝 없는 서로게이트는 UTF-8 로 눕힐 때
 * U+FFFD 로 바뀌는데, 본문은 `snapshotHash` 로 해시돼 제3자가 재대조하는 값이다 —
 * 인코딩을 거치는 순서에 따라 해시가 갈리면 그 대조가 성립하지 않는다.
 *
 * 못 쓰는 값은 원문(`&#…;`)을 그대로 둔다. 이름을 모르는 엔티티와 같은 처리다.
 */
function codePoint(code: number): string | null {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return null;
  if (code >= 0xd800 && code <= 0xdfff) return null;
  return String.fromCodePoint(code);
}

/** `&amp;` · `&#036;` · `&#x24;` · `&nbsp;` 를 되돌린다 */
export function decodeEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      return codePoint(Number.parseInt(body.slice(2), 16)) ?? whole;
    }
    if (body.startsWith("#")) {
      return codePoint(Number.parseInt(body.slice(1), 10)) ?? whole;
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

/**
 * 여는 태그의 속성 하나를 꺼낸다. 없으면 null.
 * `<a href="…" …>` 처럼 따옴표가 `"` 든 `'` 든 받는다.
 */
export function attr(openTag: string, name: string): string | null {
  const m = openTag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return m ? (m[2] ?? m[3] ?? null) : null;
}

/** 문서 전체에서 첫 번째로 나오는 속성 값 */
export function firstAttr(html: string, tagPattern: RegExp, name: string): string | null {
  const m = html.match(tagPattern);
  return m ? attr(m[0], name) : null;
}

/** `<meta property="og:description" content="…">` 같은 것 */
export function metaContent(html: string, property: string): string | null {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)\\s*=\\s*["']${property}["'][^>]*>`,
    "i",
  );
  const m = html.match(re);
  if (!m) return null;
  const value = attr(m[0], "content");
  return value === null ? null : decodeEntities(value);
}

/**
 * `<div class="…">` 로 시작하는 블록의 안쪽을 통째로 꺼낸다 — **중첩을 센다.**
 *
 * ⚠️ 첫 `</div>` 에서 끊으면 안 된다. 텔레그램 본문 안에는 링크 프리뷰 블록이
 * 중첩돼 있어서, 잘못 끊으면 프리뷰 설명과 "Please open Telegram to view this post"
 * 가 본문에 섞여 들어온다 — 그러면 금칙어 규칙이 우리가 넣지도 않은 문자열에
 * 걸린다.
 */
export function blockByClass(html: string, className: string, tag = "div"): string | null {
  const open = new RegExp(`<${tag}\\b[^>]*\\bclass\\s*=\\s*["'][^"']*\\b${className}\\b[^"']*["'][^>]*>`, "i");
  const found = html.match(open);
  if (!found || found.index === undefined) return null;

  const start = found.index + found[0].length;
  const step = new RegExp(`<${tag}\\b[^>]*>|</${tag}\\s*>`, "gi");
  step.lastIndex = start;

  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = step.exec(html))) {
    /* 자기 자신을 닫는 태그는 깊이에 영향이 없다 (`<div … />`) */
    if (m[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) return html.slice(start, m.index);
    } else if (!m[0].endsWith("/>")) {
      depth += 1;
    }
  }
  /* 안 닫혔다. 통째로 버린다 — 반쯤 읽은 본문으로 규칙을 판정하지 않는다 */
  return null;
}

export interface RichText {
  /** 게시된 그대로. 앵커는 화면에 보이는 글자로 남는다 */
  text: string;
  /** 앵커를 원본 URL 로 바꾼 본문. 규칙 판정이 이걸 쓴다 */
  restored: string;
}

/** 갈 곳이 없는 스킴. 브라우저는 이걸 주소로 열지 않는다 */
const PSEUDO_SCHEME = /^(?:javascript|data|vbscript|about|blob):/i;

/** 펼칠 값이 되는 주소. 축약 링크는 언제나 이 모양이다 */
const ABSOLUTE_HTTP = /^https?:\/\//i;

/**
 * 이 `href` 가 **갈 곳을 가리키는가.** 아니면 null.
 *
 * ⚠️ **`href` 가 있다는 것과 링크라는 것은 다르다.** 네이버 SmartEditor 는 본문의
 * 모든 이미지를 `<a href="#" class="se-module-image-link">…</a>` 로 감싼다 —
 * 실측 고정본(`test/fixtures/naver/real-post.html`) 하나에 19개가 들어 있다.
 * 이걸 링크로 세면 `restored` 가 양방향으로 망가진다:
 *
 *   · 본문 앞의 이미지가 `#` 한 글자가 되어 첫 문단을 아래로 민다. `checkBrief` 의
 *     `head` 는 `restored` 의 첫 3줄이라, 할인코드를 글 첫 줄에 적은 크리에이터도
 *     `code_in_head` 가 fail 이 되고 `/api/payout` 이 `rules_failed` 로 지급을
 *     거절한다 (안내는 `outsideHead` — "첫 3줄 밖에 있다" 고 잘못 말한다).
 *   · 반대로 문단 안 인라인 이미지 뒤에 `광고…` 로 시작하는 글이 오면 `#광고` 가
 *     만들어져서, 표기를 안 한 글이 `ad_disclosure` 를 통과한다.
 *
 * 커머스 목표의 기본 매체가 네이버 블로그라 이건 기본 경로다.
 *
 * 앞뒤 공백·제어문자를 떼고 탭·개행을 지운 뒤 본다 — 주소 표준(WHATWG URL)이
 * 그렇게 읽고 브라우저도 그렇게 연다. `java&#9;script:` 를 스킴으로 알아보려면
 * 같은 순서를 거쳐야 한다. **가운데 공백은 건드리지 않는다** — 그건 브라우저도
 * 안 지우고, 지우면 우리가 본문에 없던 주소를 만들어 넣게 된다.
 */
function destination(rawHref: string): string | null {
  const href = decodeEntities(rawHref)
    .replace(/[\t\n\r]/g, "")
    .replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "");
  if (!href) return null;
  /* 같은 문서 안의 자리표시다. 갈 곳이 아니다 */
  if (href.startsWith("#")) return null;
  if (PSEUDO_SCHEME.test(href)) return null;
  /*
   * ⚠️ **상대 주소는 링크로 세지 않는다.** `restored` 가 있는 이유는 축약된 링크를
   * 원래 주소로 펼치기 위해서고, 축약 링크는 언제나 스킴이 붙은 절대 주소다.
   *
   * 텔레그램 위젯은 본문의 해시태그를 전부 `<a href="?q=%23광고">#광고</a>` 로
   * 감싼다 (t.me 실측). 이걸 링크로 세면 앵커 자리가 `?q=%23%EA%B4%91%EA%B3%A0` 가
   * 되어 `#광고` 가 `restored` 에서 사라지고, `checkBrief` 는 `restored` 로 판정하므로
   * **광고 표기를 제대로 한 글이 `ad_disclosure` 에서 떨어진다.** `ad_disclosure` 는
   * 커머스·Web3 양쪽 기본 규칙이라 텔레그램 캠페인 전부가 이 경로였다 — 올바로 쓴
   * 글에 영영 돈이 안 나갔다.
   *
   * 반대 방향도 같은 뿌리다. 금칙어를 앵커로 감싸면 보이는 글자가 `restored` 에서
   * 빠져 `no_competitor_brand` 를 그냥 통과한다. 상대 주소 쪽은 이걸로 닫힌다.
   */
  if (!ABSOLUTE_HTTP.test(href)) return null;
  return href;
}

/**
 * HTML 조각을 본문 두 벌로 바꾼다.
 *
 * ⚠️ **`text` 와 `restored` 를 나누는 이유.** 인증 코드는 사람이 본문에 적는
 * 값이므로 `text` 에서 찾아야 한다. `restored` 에서 찾으면 남의 글에 걸린 링크가
 * 펼쳐지면서 코드 문자열이 들어올 수 있고, 그러면 그 계정의 주인이 아닌 사람이
 * 통과한다 (`pages/api/session/link.ts`).
 */
export function richText(fragment: string): RichText {
  const withBreaks = fragment
    .replace(/<br\s*\/?>/gi, "\n")
    /* 블록이 끝나면 줄이 바뀐다 — "첫 3줄" 류 규칙이 여기 달려 있다 */
    .replace(/<\/(p|div|li)\s*>/gi, "\n");

  const text = tidy(normalize(strip(withBreaks)));

  /*
   * 앵커를 **그 자리에서** 원본 URL 로 바꾼다.
   *
   * ⚠️ 전에는 완성된 본문에서 표시 글자를 문자열로 찾아 바꿨다(`split().join()`).
   * 그건 앵커가 아닌 자리까지 전부 바꾼다 — 본문 어딘가의 `라네즈` 를 하이퍼링크
   * 하나로 만들면 평문으로 적힌 `라네즈` 까지 URL 이 되어 금칙어 규칙을 빠져나가고,
   * 반대로 평문 `#광고` 가 URL 로 바뀌어 표기 규칙이 통과한 글을 떨어뜨린다.
   * 표시 글자가 `1`·`More` 처럼 짧으면(텔레그램 위젯이 실제로 그런 앵커를 준다)
   * 본문이 통째로 뒤집힌다.
   *
   * 그래서 태그를 걷어내기 전에 앵커 자리에 자리표를 박고, 본문을 다 만든 뒤
   * 그 자리표만 URL 로 되돌린다. 자리표는 NUL 로 감싸서 본문에 우연히 나올 수 없게
   * 하고, 공백·개행이 없어 `tidy` 의 줄 정리에도 영향을 주지 않는다.
   */
  const hrefs: string[] = [];
  /*
   * 자리표에 매번 다른 토큰을 섞는다. 본문이 `&#0;` 로 NUL 을 적어 넣을 수 있어서,
   * 고정된 모양이면 글쓴이가 자리표를 흉내 내 남의 링크를 제 본문에 끼워 넣는다.
   */
  const token = Math.random().toString(36).slice(2);
  const marked = withBreaks.replace(
    /<a\b([^>]*)>([\s\S]*?)<\/a>/gi,
    (_whole, attrs: string, inner: string) => {
      const raw = attr(`<a ${attrs}>`, "href");
      /* 갈 곳이 없는 앵커는 링크가 아니다. 보이는 글자로 둔다 (`destination`) */
      const href = raw === null ? null : destination(raw);
      if (!href) return inner;
      hrefs.push(href);
      return `\u0000${token}:${hrefs.length - 1}\u0000`;
    },
  );

  const restored = tidy(normalize(strip(marked))).replace(
    new RegExp(`\u0000${token}:(\\d+)\u0000`, "g"),
    (whole, index: string) => hrefs[Number(index)] ?? whole,
  );

  return {text, restored};
}

/**
 * 마크업이 남긴 빈칸을 걷어낸다.
 *
 * 블록 태그를 줄바꿈으로 바꾸면 중첩이 깊은 페이지에서 빈 줄이 수백 개 생긴다
 * (네이버 본문 실측: 2,500자짜리 글이 13,000자가 됐다). 그대로 두면 "첫 3줄 안에
 * 노출" 같은 줄 위치 규칙이 통째로 어긋난다 — 첫 세 줄이 전부 빈 줄이 된다.
 */
export function tidy(input: string): string {
  return input
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    /* 문단 사이 빈 줄 하나는 살린다. 그 이상은 마크업이 만든 것이다 */
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function strip(fragment: string): string {
  return decodeEntities(fragment.replace(/<[^>]*>/g, ""));
}

/**
 * 광고주가 초안에 적은 문자열과 맞추려면 눈에 안 보이는 차이를 없애야 한다.
 * `&nbsp;`(U+00A0)를 일반 공백으로 눕히고 NFC 로 모은다.
 */
export function normalize(input: string): string {
  return input.replace(/ /g, " ").replace(/\r\n?/g, "\n").normalize("NFC");
}
