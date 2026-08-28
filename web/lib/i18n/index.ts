import {useRouter} from "next/router";
import {ko} from "./ko";
import {en} from "./en";

/**
 * 화면 문구.
 *
 * 사전은 **키가 아니라 객체**다. `t("landing.hero.title")` 처럼 문자열 키를 쓰면
 * 오타가 런타임까지 살아남고, 쓰이지 않게 된 문구를 지울 수도 없다. 여기서는
 * `t.landing.hero.title` 로 읽는다 — 없는 키는 컴파일이 막고, 에디터가 채워 준다.
 *
 * 한국어가 원본이다. `Dict = typeof ko` 라서 **영어에 빠진 키가 있으면 타입 오류**가
 * 난다. 문구를 새로 넣을 때는 항상 ko 를 먼저 고치게 된다.
 *
 * 값에 넣을 수 있는 것:
 *   문자열              `title: "예치"`
 *   함수 (숫자·이름 끼움)  `left: (n: string) => `${n}건 남음``
 *   ReactNode 를 돌려주는 함수 (문장 안에 강조가 들어갈 때)
 *
 * 문장 중간을 잘라 이어 붙이지 않는다 — 한국어와 영어는 어순이 달라서
 * 조각을 이어 붙이면 한쪽이 반드시 깨진다. 강조가 필요하면 함수로 통째로 만든다.
 */

export const LOCALES = ["ko", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export type Dict = typeof ko;

/**
 * 주소에 접두사가 붙지 않는 언어. 즉 `/` 가 무슨 언어인가.
 *
 * ⚠️ `next.config.js` 의 `i18n.defaultLocale` 과 **같은 값이어야 한다.** 저쪽은
 * CommonJS 라 이 모듈을 못 들여온다 — 한쪽만 고치면 정규 주소가 실제 경로와
 * 어긋나고, 그건 화면에 아무 티도 안 난다.
 *
 * 한국어가 원본 사전인 것과는 별개다. 사전의 원본은 여전히 `ko` 이고
 * (`Dict = typeof ko`), 여기서 정하는 건 **처음 온 사람이 보는 언어**다.
 */
export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_NAME: Record<Locale, string> = {ko: "한국어", en: "English"};

const DICT: Record<Locale, Dict> = {ko, en};

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** 언어 접두사를 붙인 경로. 기본 언어에는 접두사가 없다 */
export function localePath(locale: Locale, path: string): string {
  const prefix = locale === DEFAULT_LOCALE ? "" : `/${locale}`;
  return `${prefix}${path === "/" ? "" : path}`;
}

/** 라우터 밖(서버·유틸)에서 사전을 꺼낼 때 */
export function dictOf(locale: string | undefined): Dict {
  return isLocale(locale) ? DICT[locale] : DICT[DEFAULT_LOCALE];
}

export function useLocale(): Locale {
  const {locale} = useRouter();
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
}

/** 화면에서 문구를 읽는 유일한 통로 */
export function useT(): Dict {
  return DICT[useLocale()];
}

/**
 * 숫자·날짜 포맷에 쓸 BCP-47 태그.
 * 천 단위 구분은 둘 다 콤마라 정수에는 차이가 없지만, 날짜·통화는 갈린다.
 */
export const BCP47: Record<Locale, string> = {ko: "ko-KR", en: "en-US"};
