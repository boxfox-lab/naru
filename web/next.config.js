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
   * 정적 생성 한도. 기본 60초로는 랜딩이 못 만들어진다 (2026-09-30).
   *
   * 랜딩(`/`·`/influencer`)은 `getStaticProps` 에서 체인을 읽는다. GIWA RPC 가
   * 쿼터에 막히면 재시도로 몇 초씩 쉬어서(`lib/chain/rpc.ts`) 한 장에 1분을 넘길 수
   * 있고, 그러면 `next build` 가 그 페이지를 세 번 재시도한 뒤 **빌드를 실패시킨다** —
   * 코드 문제가 없는데 배포가 안 붙는다.
   *
   * 빌드는 Jenkins 가 돌리는 것이고 사람이 기다리는 화면이 아니다. 넉넉히 준다.
   */
  staticPageGenerationTimeout: 180,
  /**
   * `node:` 스킴 빌트인을 서버 번들에서 외부화한다.
   *
   * dev 에서 `instrumentation.ts → joinCredit → discord` 가 `node:crypto` 를 끌어오면
   * webpack 이 "Reading from node:crypto is not handled (Unhandled scheme)" 로 **전역 500**
   * 을 냈다 — 모든 요청이 instrumentation 을 거치므로 어떤 페이지도 로컬에서 안 떴다 (알려진 함정).
   * 서버 런타임엔 node 빌트인이 그대로 있으니 번들하지 말고 외부화하면 된다. 서버 빌드에만
   * 걸고 런타임 동작은 바꾸지 않는다 — node 가 `node:crypto` 를 그대로 require 한다.
   */
  webpack: (config, {isServer}) => {
    if (isServer) {
      const prev = config.externals || [];
      config.externals = [
        ...(Array.isArray(prev) ? prev : [prev]),
        ({request}, cb) => (request && request.startsWith("node:") ? cb(null, `commonjs ${request}`) : cb()),
      ];
    }
    return config;
  },
  /**
   * 영어가 기본이고 한국어는 `/ko/…` 에 붙는다 (2026-08-28 뒤집었다).
   *
   * 처음 오는 사람이 어디서 오는지가 바뀌었다 — X·GASOK·GIWA 생태계 디렉터리에서
   * 넘어오고, 그 문맥은 전부 영어다. 그 사람들에게 `/` 가 한국어면 읽을 수 없는
   * 화면이 첫 화면이 된다. 한국어를 버린 게 아니라 접두사가 옮겨간 것뿐이다.
   *
   * ⚠️ `lib/i18n` 의 `DEFAULT_LOCALE` 과 **같은 값이어야 한다.** 여기는 CommonJS 라
   * 그 모듈을 못 들여온다 — 한쪽만 고치면 canonical 이 실제 경로와 어긋난다.
   *
   * `localeDetection` 은 여전히 꺼 둔다. 이유는 뒤집기 전과 같다.
   *   1. 켜 두면 브라우저 언어를 보고 서버가 판을 갈아 `/ko` 로 튕긴다. 덱·QR로
   *      뿌린 주소가 그대로 열리지 않으면 시연 중에 설명할 게 하나 늘어난다.
   *   2. Googlebot 은 `Accept-Language` 없이 긁어 간다. 그 판정으로 다른 판에
   *      떨궈지면 `_app.tsx` 가 붙인 canonical·hreflang 과 어긋난다.
   *
   * 그래서 **감지는 브라우저에서만** 한다 — `components/LocaleBanner.tsx` 가
   * `navigator.language` 를 보고 배너만 띄우고, 옮기는 건 누를 때뿐이다.
   * 고른 값은 `NEXT_LOCALE` 쿠키에 남는데(`lib/i18n/pref.ts`), 읽는 쪽은 Next 가
   * 아니라 그 배너다 — 여기가 꺼져 있는 한 서버 렌더는 이 쿠키에 반응하지 않는다.
   */
  i18n: {
    locales: ["ko", "en"],
    defaultLocale: "en",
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
      // 2026-12-01: GASOK Phase 4 최종 평가 폼에 피치 영상 링크로 `narupay.com/demo` 를 냈다 — 최종 피치(v7, YouTube 일부 공개)로 보낸다
      {source: "/demo", destination: "https://youtu.be/nf0YXBv_flE", permanent: false},
      {source: "/tour", destination: "/start", permanent: false},
      {source: "/demo-video", destination: "/intro-video", permanent: false},
      /*
       * 화면은 narupay.com 하나로 모은다 (2026-10-22). 텔레그램 로그인 위젯은 봇 하나에 도메인 하나라
       * (BotFather `/setdomain` = narupay.com) www · 배포 호스트로 열면 "Bot domain invalid" 로 연결이 막힌다.
       * `/api` 는 옮기지 않는다 — 콜백 · 배포 점검이 호스트를 그대로 부른다. 307 이다 (영구 캐시되면 못 되돌린다)
       */
      /* `locale: false` 라 경로에 언어가 붙어 온다 — 기본 언어(en)는 접두사 없이, ko 는 그대로 */
      ...["www.narupay.com", "naru.compounding.co.kr"].flatMap((host) =>
        [
          {source: "/en", destination: "https://narupay.com/"},
          {source: "/en/:path((?!api/|_next/).*)", destination: "https://narupay.com/:path"},
          {source: "/ko", destination: "https://narupay.com/ko"},
          {source: "/ko/:path((?!api/|_next/).*)", destination: "https://narupay.com/ko/:path"},
        ].map((r) => ({...r, has: [{type: "host", value: host}], permanent: false, locale: false})),
      ),
    ];
  },
};

module.exports = nextConfig;
