import {Html, Head, Main, NextScript, type DocumentProps} from "next/document";

/**
 * `lang` 은 `__NEXT_DATA__` 에서 꺼낸다.
 *
 * `useRouter` 는 여기서 못 쓴다 — Document 는 라우터 밖에서 한 번만 그려진다.
 * 고정으로 `ko` 를 박아 두면 영어 화면도 한국어라고 선언하게 되고,
 * 스크린리더가 영어 문장을 한국어 발음으로 읽는다.
 *
 * `translate="no"` — 크롬 자동 번역이 글자 노드를 바꿔치기하면 React 가 화면을 고치다 멈춰 버튼이 안 먹는다
 * (2026-11-24 커뮤니티 제보). 화면은 이미 한국어 · 영어를 다 낸다.
 */
export default function Document(props: DocumentProps) {
  const lang = props.__NEXT_DATA__?.locale ?? "ko";

  return (
    <Html lang={lang} translate="no">
      <Head>
        <meta name="google" content="notranslate" />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <meta name="theme-color" content="#ffffff" />
      </Head>
      <body className="antialiased">
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
