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
   * `localeDetection` 을 끈 이유: 켜 두면 브라우저 언어가 한국어가 아닌 사람이
   * `naru.compounding.co.kr` 을 열자마자 `/en` 으로 튕긴다. 덱·QR로 뿌린 주소가
   * 그대로 열리지 않으면 시연 중에 설명할 게 하나 늘어난다.
   * 언어는 헤더의 전환기로 고르고, 고른 값은 `NEXT_LOCALE` 쿠키에 남는다.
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
       * `demo` 라는 이름을 걷어냈다 (실제로 동작하는 제품이다). 그런데 `/demo` 는
       * 덱·QR·외부 문서에 이미 나가 있을 수 있어서 주소만 갈면 그게 다 깨진다.
       * 308이 아니라 307로 보낸다 — 영구로 캐시되면 나중에 되돌릴 수 없다.
       */
      {source: "/demo", destination: "/tour", permanent: false},
      {source: "/demo-video", destination: "/intro-video", permanent: false},
    ];
  },
};

module.exports = nextConfig;
