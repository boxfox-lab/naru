import {Html, Head, Main, NextScript, type DocumentProps} from "next/document";

/**
 * `lang` 은 `__NEXT_DATA__` 에서 꺼낸다.
 *
 * `useRouter` 는 여기서 못 쓴다 — Document 는 라우터 밖에서 한 번만 그려진다.
 * 고정으로 `ko` 를 박아 두면 영어 화면도 한국어라고 선언하게 되고,
 * 스크린리더가 영어 문장을 한국어 발음으로 읽는다.
 */
export default function Document(props: DocumentProps) {
  const lang = props.__NEXT_DATA__?.locale ?? "ko";

  return (
    <Html lang={lang}>
      <Head>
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
