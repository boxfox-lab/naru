/**
 * 소개 영상 한 곳 설정.
 *
 * 여기만 채우면 헤더에 `소개 영상` 링크가 생기고 `/demo-video`가 열린다.
 * 비어 있으면 링크도 페이지도 없다 — 방문자가 빈 화면을 마주칠 일이 없다.
 *
 *   YouTube  → {kind: "youtube", id: "영상ID"}     (주소의 v= 뒤 11자)
 *   Vimeo    → {kind: "vimeo", id: "숫자ID"}
 *   직접 호스팅 → {kind: "file", src: "/intro.mp4"}  (web/public/ 에 파일)
 *
 * 저장소에 mp4를 넣으면 Jenkins가 매 빌드마다 그만큼 더 클론한다. 되도록 YouTube.
 * 지금은 `public/intro.mp4` 4.3MB 를 직접 들고 있다 — 더 길어지면 옮긴다.
 */
export type IntroVideo =
  | {kind: "youtube"; id: string}
  | {kind: "vimeo"; id: string}
  | {kind: "file"; src: string};

export const INTRO_VIDEO: IntroVideo | null = {kind: "file", src: "/intro.mp4"};

/** 첫 프레임. 재생 전에 검은 사각형 대신 이걸 깐다 */
export const INTRO_POSTER = "/intro-poster.jpg";

/** 임베드 주소. 직접 호스팅이면 null (video 태그로 그린다) */
export function embedUrl(v: IntroVideo): string | null {
  if (v.kind === "youtube") return `https://www.youtube.com/embed/${v.id}`;
  if (v.kind === "vimeo") return `https://player.vimeo.com/video/${v.id}`;
  return null;
}
