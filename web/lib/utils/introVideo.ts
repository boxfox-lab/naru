/**
 * 소개 영상 설정 — 시점별로 한 편씩.
 *
 * 여기에 한 편이라도 있으면 헤더에 `소개 영상` 링크가 생기고 `/intro-video`가
 * 열린다. 비어 있으면 링크도 페이지도 없다 — 방문자가 빈 화면을 마주칠 일이 없다.
 *
 *   YouTube  → {kind: "youtube", id: "영상ID"}     (주소의 v= 뒤 11자)
 *   Vimeo    → {kind: "vimeo", id: "숫자ID"}
 *   직접 호스팅 → {kind: "file", src: "/intro.mp4"}  (web/public/ 에 파일)
 *
 * ⚠️ 저장소에 mp4를 넣으면 Jenkins가 매 빌드마다 그만큼 더 클론한다. 지금 둘 합쳐
 * 6.1MB 다. 한 편 더 붙일 때는 YouTube 로 올리는 쪽을 먼저 본다.
 */
export type IntroVideo =
  | {kind: "youtube"; id: string}
  | {kind: "vimeo"; id: string}
  | {kind: "file"; src: string};

/** 누구 눈으로 보는 영상인가. 사전 키(`who`·`tabs`·`chapters`)와 같은 값을 쓴다 */
export type DemoView = "brand" | "creator";

export interface DemoFilm {
  view: DemoView;
  video: IntroVideo;
  /** 첫 프레임. 재생 전에 검은 사각형 대신 이걸 깐다 */
  poster: string;
}

/**
 * 순서가 곧 화면의 탭 순서다.
 *
 * 크리에이터 편을 앞에 둔다 — 참여부터 대금이 지갑에 들어오는 데까지 한 번에
 * 이어지는 건 이쪽뿐이라, 처음 보는 사람에게 보여줄 것이 여기 다 있다.
 */
export const DEMO_FILMS: DemoFilm[] = [
  {
    view: "creator",
    video: {kind: "file", src: "/demo-creator.mp4"},
    poster: "/demo-creator-poster.jpg",
  },
  {
    view: "brand",
    video: {kind: "file", src: "/intro.mp4"},
    poster: "/intro-poster.jpg",
  },
];

/** 임베드 주소. 직접 호스팅이면 null (video 태그로 그린다) */
export function embedUrl(v: IntroVideo): string | null {
  if (v.kind === "youtube") return `https://www.youtube.com/embed/${v.id}`;
  if (v.kind === "vimeo") return `https://player.vimeo.com/video/${v.id}`;
  return null;
}
