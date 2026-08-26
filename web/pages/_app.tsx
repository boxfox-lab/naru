import "@/styles/globals.css";
import type {AppProps} from "next/app";
import Head from "next/head";
import {useRouter} from "next/router";
import LocaleBanner from "@/components/LocaleBanner";
import {AppProvider} from "@/lib/core/store";
import {LOCALES, useT} from "@/lib/i18n";

/**
 * `hreflang` 은 두 판이 같은 문서라는 걸 검색엔진에 알린다.
 * 없으면 한국어판과 영어판이 서로 중복 문서로 잡힌다.
 */
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://naru.compounding.co.kr";

function Meta() {
  const t = useT();
  const {asPath, locale} = useRouter();
  /* 쿼리·해시를 뺀 경로만 정규 주소로 쓴다 — `?ref=…` 마다 다른 문서가 되면 안 된다 */
  const path = asPath.split(/[?#]/)[0];

  return (
    <Head>
      <title>{t.common.meta.title}</title>
      <meta name="description" content={t.common.meta.description} />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta property="og:title" content={t.common.meta.title} />
      <meta property="og:description" content={t.common.meta.description} />
      <meta property="og:type" content="website" />
      <meta property="og:locale" content={locale === "en" ? "en_US" : "ko_KR"} />
      <link rel="canonical" href={`${SITE}${locale === "ko" ? "" : `/${locale}`}${path === "/" ? "" : path}`} />
      {LOCALES.map((loc) => (
        /*
         * `hreflang` 을 소문자로 직접 준다.
         *
         * `hrefLang` 으로 쓰면 `next/head` 가 그 대소문자를 그대로 흘려서
         * `hrefLang="ko"` 가 찍힌다. HTML 속성 이름은 `hreflang` 이고,
         * 크롤러는 그것만 읽는다 — 대소문자가 어긋나면 있으나 마나다.
         */
        <link
          key={loc}
          rel="alternate"
          {...{hreflang: loc}}
          href={`${SITE}${loc === "ko" ? "" : `/${loc}`}${path === "/" ? "" : path}`}
        />
      ))}
      {/*
        아이콘 — 딥 포레스트 바탕에 라임 `N` (`--color-fg` · `--color-lime`).
        `.ico` 안에 16~256 여섯 크기가 들어 있어 탭·북마크·바로가기가 각자 고른다.
        `?v=2` 는 캐시 때문이다 — 파비콘은 브라우저가 오래 붙들고 있어서, 파일만
        갈면 예전 아이콘이 계속 뜬다. 아이콘을 다시 만들 때 숫자를 올린다.
      */}
      <link rel="icon" href="/favicon.ico?v=2" sizes="any" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    </Head>
  );
}

export default function App({Component, pageProps}: AppProps) {
  return (
    <AppProvider>
      <Meta />
      <Component {...pageProps} />
      {/* 브라우저 언어가 화면과 다를 때만 뜬다. 옮기지는 않고 권하기만 한다 */}
      <LocaleBanner />
    </AppProvider>
  );
}
