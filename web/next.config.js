/**
 * @type {import('next').NextConfig}
 *
 * `distDir`을 환경변수로 뺐다. dev 서버가 도는 중에 프로덕션 빌드를 돌리면
 * 같은 `.next`를 덮어써서 dev 쪽이 500을 낸다. 검증용 빌드는 이렇게 돌린다:
 *
 *   NEXT_DIST_DIR=.next-prod npx next build
 *   NEXT_DIST_DIR=.next-prod npx next start -p 3001
 */
/**
 * 짧은 주소로 피그마 덱을 연다. 심사·미팅에서 부르기 쉬운 주소가 필요하다.
 * 덱 파일 키가 바뀔 수 있으니 308(영구)이 아니라 307로 보낸다 —
 * 영구로 보내면 브라우저가 캐시해서 나중에 주소를 고쳐도 안 따라온다.
 */
const DECKS = {
  "/team": "rXDGmVfJsHowmsIf33ql8T",
  "/deack": "ruf7ecaazc1WdYv3iJ7PdK",
  "/tech-docs": "6bDW3bg9ZKRt7rrAOzzWM2",
};

const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  /**
   * 한국어가 기본이고 영어는 `/en/…` 에 붙는다.
   *
   * `localeDetection` 을 끈 이유는 둘이다.
   *   1. 켜 두면 브라우저 언어가 한국어가 아닌 사람이 `naru.compounding.co.kr` 을
   *      열자마자 `/en` 으로 튕긴다. 덱·QR로 뿌린 주소가 그대로 열리지 않으면
   *      시연 중에 설명할 게 하나 늘어난다.
   *   2. Googlebot 은 `Accept-Language` 없이 미국에서 긁어 간다. 그 판정으로
   *      `/en` 에 떨궈지면 `_app.tsx` 가 붙인 canonical·hreflang 과 어긋난다.
   *
   * 그래서 **감지는 브라우저에서만** 한다 — `components/LocaleBanner.tsx` 가
   * `navigator.language` 를 보고 배너만 띄우고, 옮기는 건 누를 때뿐이다.
   * 고른 값은 `NEXT_LOCALE` 쿠키에 남는데(`lib/i18n/pref.ts`), 읽는 쪽은 Next 가
   * 아니라 그 배너다 — 여기가 꺼져 있는 한 서버 렌더는 이 쿠키에 반응하지 않는다.
   */
  i18n: {
    locales: ["ko", "en"],
    defaultLocale: "ko",
    localeDetection: false,
  },
  async redirects() {
    return [
      ...Object.entries(DECKS).map(([source, key]) => ({
        source,
        destination: `https://www.figma.com/deck/${key}`,
        permanent: false,
      })),
      /* 오타로 적기 쉬운 주소도 같은 곳으로 */
      {source: "/deck", destination: `https://www.figma.com/deck/${DECKS["/deack"]}`, permanent: false},
      /*
       * 표본 데이터로 걷던 둘러보기(`/tour`)를 지웠다 (2026-08-05) — 화면에 뜨는
       * 값은 체인이나 사용자가 만든 것이어야 한다. 덱·QR에 이미 나간 주소는
       * 살아 있는 화면으로 보낸다. 308이 아니라 307이다 — 영구로 캐시되면 못 되돌린다.
       *
       * `/demo` 는 시작 화면이 아니라 **소개 영상**으로 보낸다 (2026-08-20).
       * 그 주소로 오는 사람은 `데모를 보러` 온 것이지 가입하러 온 것이 아니다.
       * 영상에 양쪽 시점이 다 있어서 이제 그 자리가 실제로 데모다.
       */
      {source: "/demo", destination: "/intro-video", permanent: false},
      {source: "/tour", destination: "/start", permanent: false},
      {source: "/demo-video", destination: "/intro-video", permanent: false},
    ];
  },
};

module.exports = nextConfig;
