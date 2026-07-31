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
  async redirects() {
    return [
      ...Object.entries(DECKS).map(([source, key]) => ({
        source,
        destination: `https://www.figma.com/deck/${key}`,
        permanent: false,
      })),
      /* 오타로 적기 쉬운 주소도 같은 곳으로 */
      {source: "/deck", destination: `https://www.figma.com/deck/${DECKS["/deack"]}`, permanent: false},
    ];
  },
};

module.exports = nextConfig;
