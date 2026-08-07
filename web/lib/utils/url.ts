/**
 * 광고주가 적은 주소를 링크로 써도 되는지 본다.
 *
 * ⚠️ 이 값은 온체인 메타에서 온다. 메타는 **광고주 지갑이 직접 발급**하고 우리는
 * `attester == brand`만 대조하므로, 본문은 우리가 검사한 적 없는 문자열이다.
 * 그대로 `href`에 넣으면 `javascript:`·`data:`를 적어 둘 수 있고, 크리에이터가
 * 링크를 누르는 순간 광고주가 우리 페이지에서 코드를 돌린다.
 *
 * 통과한 것만 돌려주고 나머지는 null이다 — 부르는 쪽이 아예 링크를 그리지 않는다.
 */
export function safeHttpUrl(raw: string | undefined | null): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;

  /*
   * 스킴을 빼고 적는 사람이 많다(`naru.co.kr`). 없을 때만 https를 붙인다.
   *
   * `://`까지 있어야 스킴으로 본다. `:`만 보면 `naru.co.kr:8080`이 스킴으로 잡히고,
   * 반대로 `javascript:alert(1)`은 https가 안 붙어서 그냥 통과할 뻔한다.
   */
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    /* 붙여도 http/https가 아닐 수 있다 — 처음부터 `ftp://`로 적은 경우 */
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    /* 점이 없으면 호스트가 아니다. `https://javascript`처럼 승격된 쓰레기를 걸러낸다 */
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    /* 포트 자리에 아무거나 들어온 경우도 여기로 온다 (`https://data:text/html,…`) */
    return null;
  }
}

/** 화면에 적을 짧은 주소. `https://`와 끝 슬래시를 떼서 도메인만 남긴다 */
export function urlLabel(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/**
 * 로그인 뒤 돌아갈 경로 (`?next=`).
 *
 * **우리 사이트 안의 경로만 통과시킨다.** 그냥 흘리면 `?next=https://…` 로
 * 로그인 직후 남의 사이트로 튕겨 보낼 수 있다 (열린 리다이렉트). 프로토콜이
 * 붙었거나 `//` 로 시작하면 바깥이다.
 */
export function safeNext(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const path = raw.trim();
  if (!path.startsWith("/")) return null;
  /* `//evil.com` 은 프로토콜 상대 주소라 바깥으로 나간다 */
  if (path.startsWith("//")) return null;
  /* 역슬래시를 슬래시로 읽는 브라우저가 있다 (`/\evil.com`) */
  if (path.includes("\\")) return null;
  return path;
}
