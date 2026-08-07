/**
 * 앱 상태 모듈의 입구.
 *
 * 안은 셋으로 나뉘어 있고 바뀌는 이유가 각각 다르다:
 *
 *   `reducer.ts`     상태 전이. React 도 저장소도 모른다 — 화면 없이 태울 수 있다
 *   `provider.tsx`   들고 있는 자리. 저장 · 체인 폴링 · 탭 간 동기화
 *   `selectors.ts`   파생값. 같은 상태를 광고주 눈과 크리에이터 눈으로 본 것
 *
 * 부르는 쪽은 여기 하나만 알면 된다. 셋으로 가른 건 996줄짜리 한 파일에서
 * 지급 규칙과 저장 키 버전이 같이 살고 있었기 때문이지, 부르는 쪽이 세 군데를
 * 구분해야 해서가 아니다.
 */

export {checkBrief} from "./brief";

export {reducer} from "./reducer";
export type {Action} from "./reducer";

export {AppProvider, useApp} from "./provider";

export {
  convKey,
  hasSampleData,
  isMine,
  isTourSession,
  myCampaigns,
  useCampaignView,
  useMe,
  useMyCampaign,
  useMyCampaigns,
} from "./selectors";
export type {
  MyCampaign,
  MyStage,
  MyTermStat,
  ParticipantRow,
  ParticipantStage,
  TermStat,
} from "./selectors";

/* 정의는 `tokens.ts` 에 있다. 토큰 표기 함수들과 한 곳에 두어야 갈라지지 않는다 */
export {won} from "./tokens";
