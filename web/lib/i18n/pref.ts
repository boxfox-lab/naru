import {isLocale, type Locale} from "./index";

/**
 * 방문자가 고른 언어를 기억하는 곳.
 *
 * `localeDetection` 은 꺼 둔 채다 (`next.config.js`). 서버가 `Accept-Language` 로
 * 판을 갈아 주면 덱·QR로 뿌린 주소가 그대로 안 열리고, Googlebot 은 헤더 없이
 * 미국에서 긁어 가므로 `/en` 으로 튕겨 canonical·hreflang 과 어긋난다.
 * 그래서 감지는 **브라우저에서만** 하고, 여기 남은 값은 Next 가 아니라 우리가 읽는다.
 *
 * 세션 스토리지가 아니라 쿠키인 이유: 재방문에도 남아야 한다. 오늘 "닫기"를 누른
 * 사람에게 내일 같은 배너를 다시 띄우면 그건 묻는 게 아니라 조르는 것이다.
 */

const COOKIE = "NEXT_LOCALE";
/** 1년. 브라우저를 닫으면 사라지는 세션 쿠키로 두면 재방문 때 또 뜬다 */
const MAX_AGE = 60 * 60 * 24 * 365;

/** 고른 적이 있으면 그 언어, 없으면 null */
export function readLocalePref(): Locale | null {
  if (typeof document === "undefined") return null;
  const hit = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  return isLocale(hit) ? hit : null;
}

/** 언어를 고른 순간(전환기·배너·배너 닫기)에 남긴다 */
export function writeLocalePref(locale: Locale): void {
  if (typeof document === "undefined") return;
  /* SameSite=Lax — 외부에서 들어오는 평범한 이동에는 실려야 한다 */
  document.cookie = `${COOKIE}=${locale}; path=/; max-age=${MAX_AGE}; SameSite=Lax`;
}

/**
 * 브라우저가 원하는 언어.
 *
 * 한국어 태그(`ko`·`ko-KR`)면 한국어, 나머지는 전부 영어로 본다 —
 * 우리가 가진 판이 둘뿐이라 일본어 사용자에게 한국어를 들이미는 것보다 낫다.
 */
export function browserLocale(): Locale | null {
  if (typeof navigator === "undefined") return null;
  const tag = navigator.languages?.[0] ?? navigator.language;
  if (!tag) return null;
  return tag.toLowerCase().startsWith("ko") ? "ko" : "en";
}
