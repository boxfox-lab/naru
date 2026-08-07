import React, {createContext, useCallback, useContext, useEffect, useMemo, useReducer} from "react";
import {fetchChainCampaigns} from "@/remotes";
import {reducer, type Action} from "./reducer";
import {initialState} from "./initialState";
import type {AppState, Campaign} from "./types";

/**
 * 상태를 들고 있는 자리 — 저장·체인 폴링·탭 간 동기화.
 *
 * 상태 전이 자체는 `reducer.ts` 에 있다. 여기 있는 건 전부 부수효과라
 * 바뀌는 이유가 리듀서와 다르다 — 저장 키를 올리는 일과 지급 규칙을 고치는 일이
 * 같은 파일에 있을 이유가 없다.
 */

/**
 * 상태 저장소.
 *
 * localStorage를 쓴다. 크리에이터는 대부분 텔레그램 인앱 브라우저로 들어오는데,
 * sessionStorage면 채팅으로 돌아갔다 오는 것만으로 로그인이 풀린다.
 * 키에 버전을 달아 둔다 — 모델이 바뀌면 예전 상태를 읽다가 화면이 깨진다.
 */
const STORAGE_KEY = "naru.app.v3";

/**
 * 저장된 상태와 같이 넣어 두는 도장.
 *
 * 모델이 바뀌면 이 값을 올린다. 예전 상태를 들고 있던 사람은 그때 한 번
 * 새로 받는다 — 이게 없으면 배포할 때마다 "어제 보이던 광고가 사라졌다"가 된다.
 *
 * ⚠️ **표본을 지운 것만으로는 부족하다** (2026-08-07). 코드에서 시드를 없애도
 * 이미 심어 둔 브라우저에는 `물결 MULGYEOL` 과 `딥오션 세럼` 이 그대로 남아서,
 * 예치한 적 없는 사람에게 예치 3,000,000 원짜리 콘솔이 열렸다. 도장을 올려야
 * 그 저장본이 버려진다.
 */
const SEED_STAMP = "2026-08-07.no-sample";

interface Saved {
  stamp: string;
  state: AppState;
}

interface Ctx {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  ready: boolean;
  /**
   * 체인 목록(`/api/campaigns`)을 한 번이라도 받아 봤는가 (성패 무관).
   *
   * "아직 안 읽었다"와 "읽었는데 없다"를 화면이 구분해야 한다. 이게 없으면
   * 체인 캠페인 주소로 바로 들어온 사람에게 `없는 광고` 가 잠깐 떴다가 사라진다.
   */
  chainLoaded: boolean;
  campaignById: (id: string) => Campaign | undefined;
}

const AppContext = createContext<Ctx | null>(null);

export function AppProvider({children}: {children: React.ReactNode}) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const [ready, setReady] = React.useState(false);
  const [chainLoaded, setChainLoaded] = React.useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const saved = raw ? (JSON.parse(raw) as Saved) : null;
      /* 도장이 다르면 버린다. 반쯤 낡은 상태로 켜지는 게 제일 나쁘다 */
      if (saved?.stamp === SEED_STAMP) dispatch({type: "HYDRATE", state: saved.state});
    } catch {
      /* 저장된 상태가 깨졌으면 처음부터 시작한다 */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      /*
       * 체인에서 읽은 캠페인은 저장하지 않는다.
       * 저장하면 다음에 켤 때 낡은 금액이 먼저 그려지고, 그 사이 지급이 있었다면
       * 컨트랙트와 다른 숫자를 보여 준다. 자금의 출처는 컨트랙트 하나여야 한다.
       */
      const saved: Saved = {
        stamp: SEED_STAMP,
        state: {...state, campaigns: state.campaigns.filter((c) => !c.fromChain)},
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      /* 무시 */
    }
  }, [state, ready]);

  /*
   * 체인에 있는 캠페인을 읽어 온다.
   *
   * 크리에이터 목록의 원본이 여기다 (`/api/campaigns`). 실패하면 로컬 시드만
   * 남는다 — 거짓 캠페인을 만들지 않는다.
   *
   * 창이 보일 때만 다시 읽는다. 시연 중에 탭을 열어 둔 채로 예치하면 옆 창에
   * 새 캠페인이 올라와 있어야 한다.
   */
  useEffect(() => {
    if (!ready) return;
    let alive = true;

    const pull = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const body = await fetchChainCampaigns();
        if (!alive || !Array.isArray(body.campaigns)) return;
        /*
         * ⚠️ **실패는 "없다"가 아니다** (2026-08-07).
         *
         * `/api/campaigns` 는 체인을 못 읽어도 200 에 빈 목록을 담아 보내고,
         * 대신 `error` 를 붙인다. 그걸 안 보고 넣으면 RPC 가 한 번 흔들릴 때마다
         * 목록이 통째로 사라졌다가 30초 뒤에 돌아온다 — 보고 있던 사람에게는
         * 광고가 사라진 것으로 보인다. 못 읽었으면 들고 있던 걸 그대로 둔다.
         */
        if (body.error) return;
        dispatch({
          type: "SET_CHAIN_CAMPAIGNS",
          campaigns: (body.campaigns as Campaign[]).map((c) => ({...c, fromChain: true})),
        });
      } catch {
        /* 못 읽으면 그대로 둔다 */
      } finally {
        /* 실제로 물어본 뒤에만 표시한다 — 창이 숨겨져 건너뛴 건 읽은 게 아니다 */
        if (alive) setChainLoaded(true);
      }
    };

    void pull();
    const timer = window.setInterval(pull, 30_000);
    document.addEventListener("visibilitychange", pull);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", pull);
    };
  }, [ready]);

  /**
   * 다른 창에서 바뀐 상태를 따라간다.
   *
   * 시연은 광고주 콘솔과 크리에이터 화면을 나란히 놓고 한다 (UX.md §3.2).
   * 승인 버튼을 누르는 바로 그 순간 옆 창의 잔액이 올라야 "조건 충족 → 자동 지급"이
   * 한 프레임에서 보인다. 이게 없으면 새로고침해야 반영돼서 인과가 끊긴다.
   *
   * localStorage의 storage 이벤트는 *다른* 탭에서만 발생하므로 자기 자신과 순환하지 않는다.
   */
  useEffect(() => {
    if (!ready) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const saved = JSON.parse(e.newValue) as Saved;
        if (saved?.stamp === SEED_STAMP) dispatch({type: "HYDRATE", state: saved.state});
      } catch {
        /* 다른 창이 깨진 값을 썼으면 무시한다 */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [ready]);

  const campaignById = useCallback(
    (id: string) => state.campaigns.find((c) => c.id === id),
    [state.campaigns],
  );

  const value = useMemo<Ctx>(
    () => ({state, dispatch, ready, chainLoaded, campaignById}),
    [state, ready, chainLoaded, campaignById],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}
