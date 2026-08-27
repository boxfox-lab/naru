import type {ReactNode} from "react";

/**
 * 문서 콘텐츠 모델.
 *
 * 문서 본문을 마크다운이 아니라 **데이터**로 둔다. 이유는 둘이다.
 *   1. 화면 문구는 사전에 있다는 규칙(`lib/i18n`)을 문서에도 그대로 적용한다.
 *      `Dict = typeof ko` 라서 **영어판에 빠진 절이 있으면 컴파일이 막는다** —
 *      문서는 한쪽 언어만 갱신되기 가장 쉬운 곳이라 이 강제가 특히 값지다.
 *   2. 렌더러가 하나라 표·주석·상태 배지의 생김새가 문서 전체에서 어긋나지 않는다.
 *
 * ⚠️ `id` 는 **두 언어가 같아야 한다.** 앵커(`/docs#trust`)와 사이드바 활성 표시가
 *    이 값으로 붙는다. 번역하면 영어판에서 링크가 죽는다.
 */

/**
 * 성숙도.
 *
 * ⚠️ `live` 가 없다. 기술 문서에 적힌 것은 **되는 게 기본**이고, 아직 아닌 것만 표시한다.
 *    항목마다 "지금 됨" 을 달면 배지가 페이지를 덮어 정작 중요한 `예정` 이 안 보인다.
 *    타입에서 아예 빼 두면 나중에 다시 들어올 일도 없다.
 */
export type Status = "next" | "planned";

export type Block =
  /** 문단. 강조가 들어가면 ReactNode 로 통째로 만든다 (문장을 조각내지 않는다) */
  | {k: "p"; t: ReactNode}
  /** 절 안의 소제목 */
  | {k: "h"; t: string}
  /** 목록. `ordered` 면 번호를 매긴다 */
  | {k: "list"; items: ReactNode[]; ordered?: boolean}
  /** 표. `head` 가 비면 머리글 없이 그린다 */
  | {k: "table"; head: string[]; rows: ReactNode[][]}
  /** 이름 · 값 두 열. 값 옆에 성숙도 배지를 붙일 수 있다 */
  | {k: "kv"; rows: {k: string; v: ReactNode; status?: Status}[]}
  /** 코드·수식. 등폭으로 그리고 줄바꿈하지 않는다 */
  | {k: "code"; t: string}
  /** 짚고 넘어갈 것. `warn` 은 함정, `info` 는 보충 */
  | {k: "note"; tone?: "warn" | "info"; t: ReactNode}
  /** 순서가 있는 흐름. 번호와 제목이 붙는다 */
  | {k: "steps"; items: {t: string; d: ReactNode}[]}
  /** 온체인 주소. 복사 버튼과 익스플로러 링크가 붙는다 */
  | {k: "addresses"; rows: {label: string; address: string; note?: ReactNode}[]}
  /**
   * 검증 가능한 항목 표.
   *
   * ⚠️ 내용을 여기 적지 않는다. `lib/core/presets.ts` 의 `TERM_PRESETS` 를 그대로 읽는다 —
   *    문서에 목록을 손으로 베껴 두면 제품에 항목이 늘어도 문서는 그대로라, 시간이 지날수록
   *    둘이 어긋난다. 이름·설명·출처는 사전(`t.common.term`)에서 꺼내므로 번역도 따라온다.
   */
  | {k: "terms"}
  /**
   * 그림.
   *
   * 글로는 뜻이 안 서는 곳에만 넣는다 — 고리·분기·동시 진행처럼 **한 줄로 세울 수 없는
   * 관계**가 그렇다. 문장으로 이미 서는 것에 그림을 덧대면 같은 말을 두 번 하는 것이다.
   *
   * ⚠️ 그림 안의 글자는 사전(`t.docs.figures`)에서 꺼낸다. SVG 에 한국어를 박으면 영어판이
   *    한국어로 뜨고, 이미지 파일로 만들면 번역도 색도 따라오지 못한다 — 그래서 에셋이 아니라
   *    컴포넌트다. 배치·순서 같은 **구조**는 사전이 아니라 컴포넌트가 쥔다 (번역할 것이 아니다).
   */
  | {k: "figure"; name: FigureName};

/** 그림 이름. 실제 그림은 `components/docs/Figures.tsx` 에 있다 */
export type FigureName =
  /** 배경 — 보증이 없어서 도는 악순환. 직선이 아니라 고리라 글로 세울 수 없다 */
  | "cycle"
  /** 전체 흐름 — 여섯 단계에 네 주체가 번갈아 나온다. 목록은 "언제"만 주고 "누가"를 못 준다 */
  | "lanes"
  /** 신뢰 구조 — 검증자를 갈아 끼우는 슬롯과, 방식마다 남는 신뢰의 양 */
  | "slot"
  /** 지급 계산 — 검증자 플러그인 유무로 갈리는 분기 */
  | "branch"
  /** 지급 계산 — 수량에서 한 번, 금액에서 한 번. 두 번 상한에 걸린다 */
  | "clamp"
  /** 캠페인 생성 — 구간마다 되는 일이 다르다. 셋을 나란히 놓아야 차이가 보인다 */
  | "timeline";

export interface DocSection {
  /** 앵커. 두 언어가 같아야 한다 */
  id: string;
  /** 사이드바에 뜨는 짧은 이름 */
  nav: string;
  title: string;
  status?: Status;
  /** 제목 바로 아래 한 문단. 절이 무엇을 답하는지 */
  lead?: ReactNode;
  blocks: Block[];
}

export interface DocGroup {
  /** 사이드바 그룹 머리글 */
  label: string;
  sections: DocSection[];
}
