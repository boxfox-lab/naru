import "@/styles/globals.css";
import type {AppProps} from "next/app";
import Head from "next/head";
import {useRouter} from "next/router";
import LocaleBanner from "@/components/LocaleBanner";
import WalletSheet from "@/components/WalletSheet";
import {AppProvider} from "@/lib/core/store";
import {dictOf, localePath, LOCALES, useLocale, useT} from "@/lib/i18n";

/**
 * `hreflang` 은 두 판이 같은 문서라는 걸 검색엔진에 알린다.
 * 없으면 한국어판과 영어판이 서로 중복 문서로 잡힌다.
 *
 * 기본값은 `narupay.com` 이다. 바깥에 내보내는 주소(바이오·트윗·디렉터리 등록)가
 * 전부 이쪽이라, 정규 주소가 배포 호스트를 가리키면 링크마다 문서가 갈라진다.
 */
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://narupay.com";

/**
 * 링크 미리보기 이미지. 절대 주소여야 한다 — 크롤러는 상대 경로를 못 푼다.
 *
 * 기와담 사진(`Korean roof tile art`, Wikimedia Commons · **CC0**)에 딥그린 듀오톤을
 * 씌운 것이다. 저작자 표시 의무가 없는 것만 골랐다 — 배경 사진에 크레딧을 달 자리가 없다.
 *
 * PNG 가 아니라 JPEG 인 이유: 사진이라 PNG 로는 색을 24개까지 줄여도 690KB 아래로
 * 안 내려간다. 같은 그림이 JPEG 로는 150KB 다.
 */
const OG_IMAGE = `${SITE}/og.jpg`;

function Meta() {
  const t = useT();
  const locale = useLocale();
  const {asPath} = useRouter();
  /* 쿼리·해시를 뺀 경로만 정규 주소로 쓴다 — `?ref=…` 마다 다른 문서가 되면 안 된다 */
  const path = asPath.split(/[?#]/)[0];
  const url = `${SITE}${localePath(locale, path)}`;

  /*
   * 미리보기 카드는 언제나 영어다.
   *
   * `<title>`·`description` 은 화면과 검색엔진용이라 보는 사람의 언어를 따른다.
   * 반면 og/twitter 태그가 실제로 읽히는 곳은 X·텔레그램·디스코드이고, 우리가
   * 링크를 뿌리는 상대는 거기서 영어를 쓴다. 한국어 화면(`/ko/…`)을 공유해도
   * 카드가 한국어로 뜨면 그쪽에서는 읽히지 않는다.
   */
  const og = dictOf("en").common.meta;

  return (
    <Head>
      <title>{t.common.meta.title}</title>
      <meta name="description" content={t.common.meta.description} />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta property="og:title" content={og.title} />
      {/* 파트너 페이지가 같은 key 로 덮는다(`shareDescription`). `property` 는 next/head 가 key 없이는 중복을 안 거른다 */}
      <meta key="og:description" property="og:description" content={og.description} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="NARU" />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={OG_IMAGE} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={og.title} />
      {/* 카드 문구가 영어라 `og:locale` 도 영어로 선언한다 — 화면 언어와 다를 수 있다 */}
      <meta property="og:locale" content="en_US" />
      <meta property="og:locale:alternate" content="ko_KR" />
      {/*
        `summary_large_image` 가 없으면 X 가 작은 정사각 카드로 떨어뜨린다.
        이미지를 넣어도 썸네일이 안 커 보이는 원인이 대개 이 줄이다.
      */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:site" content="@narupay_com" />
      <meta name="twitter:title" content={og.title} />
      <meta key="twitter:description" name="twitter:description" content={og.description} />
      <meta name="twitter:image" content={OG_IMAGE} />
      <meta name="twitter:image:alt" content={og.title} />
      <link rel="canonical" href={url} />
      {LOCALES.map((loc) => (
        /*
         * `hreflang` 을 소문자로 직접 준다.
         *
         * `hrefLang` 으로 쓰면 `next/head` 가 그 대소문자를 그대로 흘려서
         * `hrefLang="ko"` 가 찍힌다. HTML 속성 이름은 `hreflang` 이고,
         * 크롤러는 그것만 읽는다 — 대소문자가 어긋나면 있으나 마나다.
         */
        <link key={loc} rel="alternate" {...{hreflang: loc}} href={`${SITE}${localePath(loc, path)}`} />
      ))}
      {/*
        아이콘 — 딥 포레스트 바탕에 라임 `N` (`--color-fg` · `--color-lime`).
        `.ico` 안에 16~256 여섯 크기가 들어 있어 탭·북마크·바로가기가 각자 고른다.
        `?v=2` 는 캐시 때문이다 — 파비콘은 브라우저가 오래 붙들고 있어서, 파일만
        갈면 예전 아이콘이 계속 뜬다. 아이콘을 다시 만들 때 숫자를 올린다.
      */}
      <link rel="icon" href="/favicon.ico?v=3" sizes="any" />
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
      {/* 지갑 고르기 — 지갑이 필요한 버튼이 `ensureWalletProvider()` 로 연다 */}
      <WalletSheet />
    </AppProvider>
  );
}
