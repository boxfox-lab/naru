import React, {createContext, useCallback, useContext, useEffect, useMemo, useReducer} from "react";
import type {AuthMethod} from "../auth";
import {checkBrief} from "./brief";
import {fetchChainCampaigns} from "@/remotes";
import {eligibilityChecks} from "./eligibility";
import {initialState} from "./initialState";
import {type Dict, useT} from "@/lib/i18n";
import type {
  AppState,
  BrandAccount,
  Campaign,
  Influencer,
  PostObservation,
  Submission,
  Term,
} from "./types";

export {checkBrief};

/* ─────────────────────────────── 리듀서 ─────────────────────────────── */

export type Action =
  | {type: "SIGNUP"; email: string; brandName: string; method: AuthMethod; address?: string}
  | {type: "LINK_WALLET"; address: string}
  | {type: "UPDATE_BRAND"; patch: Partial<BrandAccount>}
  | {type: "SIGN_OUT"}
  | {type: "SET_DRAFT"; draft: Campaign}
  | {type: "CLEAR_DRAFT"}
  | {type: "CREATE_CAMPAIGN"; campaign: Campaign}
  | {type: "UPDATE_CAMPAIGN"; id: string; patch: Partial<Campaign>}
  | {type: "FUND"; id: string; txHash?: string; onchainId?: number}
  | {type: "SET_CHAIN_CAMPAIGNS"; campaigns: Campaign[]}
  /** 지갑 로그인. 주소가 신원이다 — 없는 주소면 프로필을 새로 만든다 */
  | {type: "LOGIN_WALLET"; id: string; address: string}
  | {type: "JOIN"; campaignId: string}
  | {type: "SUBMIT_DRAFT"; campaignId: string; body: string}
  | {type: "APPROVE_DRAFT"; submissionId: string}
  | {type: "REJECT_DRAFT"; submissionId: string; reason: string}
  | {type: "SUBMIT_POST"; campaignId: string; url: string; observation?: PostObservation; payTx?: string}
  | {type: "LINK_X"; handle: string; followers?: number | null}
  | {type: "SET_CREATOR_ADDRESS"; address: string}
  | {type: "PAY"; campaignId: string; termId: string; units: number; influencerId: string}
  | {type: "HYDRATE"; state: AppState}
  | {type: "RESET"};

function patchCampaign(state: AppState, id: string, patch: Partial<Campaign>): AppState {
  return {...state, campaigns: state.campaigns.map((c) => (c.id === id ? {...c, ...patch} : c))};
}

/**
 * 한 항목에서 한 사람에게 지급한다.
 *
 * 광고주가 누르는 `PAY`와, 게시물이 확인돼 자동으로 나가는 정산이 같은 함수를 쓴다.
 * 두 벌로 두면 상한·잔액 계산이 갈라져서 한쪽에서만 초과 지급이 난다.
 */
function payTerm(
  state: AppState,
  campaignId: string,
  termId: string,
  who: string,
  wantUnits: number,
): AppState {
  const campaign = state.campaigns.find((c) => c.id === campaignId);
  const term = campaign?.terms.find((t) => t.id === termId);
  if (!campaign || !term) return state;

  const paidUnits = term.unitPrice > 0 ? Math.round(term.spent / term.unitPrice) : 0;

  /* 1인당 상한도 같이 본다. 이게 없으면 게시 1건짜리를 같은 사람에게 여러 번 줄 수 있다 */
  const minePaid = state.payouts
    .filter((p) => p.campaignId === campaign.id && p.influencerId === who && p.termId === term.id)
    .reduce((s, p) => s + p.units, 0);

  const units = Math.min(
    wantUnits,
    Math.max(0, term.maxUnits - paidUnits),
    Math.max(0, term.perPerson - minePaid),
  );
  const amount = Math.min(units * term.unitPrice, Math.max(0, term.budget - term.spent));
  if (amount <= 0) return state;

  return {
    ...patchCampaign(state, campaign.id, {
      released: campaign.released + amount,
      terms: campaign.terms.map((t) => (t.id === term.id ? {...t, spent: t.spent + amount} : t)),
    }),
    balances: {...state.balances, [who]: (state.balances[who] ?? 0) + amount},
    payouts: [
      ...state.payouts,
      {
        id: `pay_${campaign.id}_${term.id}_${who}_${state.payouts.length + 1}`,
        campaignId: campaign.id,
        influencerId: who,
        termId: term.id,
        termLabel: term.label,
        units,
        amount,
        at: Date.now(),
      },
    ],
    influencers: state.influencers.map((i) =>
      i.id === who ? {...i, temp: Math.min(99, +(i.temp + 1.3).toFixed(1))} : i,
    ),
  };
}

/**
 * 화면 없이 검증할 수 있도록 내보낸다.
 * 시연 흐름(승인 → 게시 → 지급)이 UI를 거치지 않고도 그대로 재현돼야 한다.
 */
export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    /* draft·lastCreatedId는 나중에 생긴 필드다. 그전에 저장된 상태에는 없어서 채워 준다 */
    case "HYDRATE":
      return {
        ...action.state,
        draft: action.state.draft ?? null,
        lastCreatedId: action.state.lastCreatedId ?? null,
      };
    /*
     * 이 브라우저의 것을 비운다. 체인에서 읽은 캠페인은 남긴다 — 그건 우리가 넣은
     * 데이터가 아니라 컨트랙트에 있는 사실이라, 지워도 30초 뒤에 다시 들어온다.
     * 지우면 그 사이 목록만 비어 보인다.
     */
    case "RESET":
      return {...initialState(), campaigns: state.campaigns.filter((c) => c.fromChain)};

    case "SIGNUP":
      return {
        ...state,
        brand: {
          email: action.email,
          brandName: action.brandName,
          authMethod: action.method,
          address: action.address,
          /* 분야는 온체인 대조에 쓰이는 값이라 번역하지 않는다 (`CATEGORIES`) */
          category: "뷰티",
          country: "",
          website: "",
          storeConnected: false,
          storeDomain: "",
          payoutReady: false,
          onboarded: false,
        },
      };

    /* 이메일로 가입한 광고주가 예치 화면에서 지갑을 연결한다 */
    case "LINK_WALLET":
      return state.brand ? {...state, brand: {...state.brand, address: action.address}} : state;

    case "UPDATE_BRAND":
      return state.brand ? {...state, brand: {...state.brand, ...action.patch}} : state;

    case "SIGN_OUT":
      return initialState();

    case "SET_DRAFT":
      return {...state, draft: action.draft};

    case "CLEAR_DRAFT":
      return {...state, draft: null};

    /*
     * 위저드를 끝내면 캠페인이 된다. 아직 예치 전이라 상태는 `funding`이고,
     * 목록에 "예치 대기"로 선다. 여기서 저장되므로 예치 화면에서 뒤로 오든
     * 새로고침하든 남아 있다.
     */
    case "CREATE_CAMPAIGN":
      return {
        ...state,
        campaigns: [...state.campaigns, action.campaign],
        lastCreatedId: action.campaign.id,
      };

    case "UPDATE_CAMPAIGN":
      return patchCampaign(state, action.id, action.patch);

    case "FUND": {
      const campaign = state.campaigns.find((c) => c.id === action.id);
      if (!campaign) return state;
      const funded = campaign.terms.reduce((sum, t) => sum + t.budget, 0);
      return patchCampaign(state, action.id, {
        funded,
        status: "active",
        txHash: action.txHash,
        onchainId: action.onchainId,
      });
    }

    /*
     * 체인에서 읽은 캠페인을 목록에 얹는다.
     *
     * 크리에이터가 다른 브라우저에서도 캠페인을 볼 수 있어야 하고, 그 근거는
     * 컨트랙트여야 한다. 그래서 로컬 시드와 나란히 두고 매번 새로 갈아 끼운다.
     *
     * 이 브라우저가 이미 아는 캠페인(광고주가 여기서 만든 것)은 로컬 쪽을 남긴다.
     * 참여·제출·지급 내역이 로컬 id에 매달려 있어서, 체인 쪽으로 갈아 끼우면
     * 광고주 화면에서 그 이력이 통째로 사라진다.
     */
    case "SET_CHAIN_CAMPAIGNS": {
      const byOnchainId = new Map(
        action.campaigns.filter((c) => c.onchainId !== undefined).map((c) => [c.onchainId, c]),
      );
      const local = state.campaigns
        .filter((c) => !c.fromChain)
        .map((c) => {
          /*
           * 이 브라우저가 만든 캠페인이면 로컬 쪽을 남기되, 체인이 아는 사실은
           * 옮겨 적는다. 제목을 아직 공개하지 않았다는 건 로컬에서 알 수 없다 —
           * 광고주 화면이 다시 공개할 수 있게 이 값이 필요하다.
           */
          const onChain = c.onchainId !== undefined ? byOnchainId.get(c.onchainId) : undefined;
          return onChain ? {...c, metaMissing: onChain.metaMissing} : c;
        });
      const knownLocally = new Set(
        local.filter((c) => c.onchainId !== undefined).map((c) => c.onchainId),
      );
      const incoming = action.campaigns.filter(
        (c) => c.onchainId === undefined || !knownLocally.has(c.onchainId),
      );
      return {...state, campaigns: [...local, ...incoming]};
    }

    /*
     * 지갑 로그인.
     *
     * 앱 안의 크리에이터 id 는 주소에서 결정적으로 만든다(서버와 같은 규칙). 같은
     * 지갑으로 다시 오면 같은 id 라 참여·정산 이력이 이어진다. 처음 오는 지갑이면
     * 프로필을 만든다 — 표본 인플루언서를 빌려 쓰면 남의 이력이 내 것으로 보인다.
     */
    case "LOGIN_WALLET": {
      const exists = state.influencers.some((i) => i.id === action.id);
      const influencers = exists
        ? state.influencers.map((i) =>
            i.id === action.id ? {...i, address: action.address} : i,
          )
        : [
            ...state.influencers,
            {
              id: action.id,
              handle: `@${action.address.slice(2, 8)}`,
              name: action.address.slice(2, 6).toUpperCase(),
              country: "",
              countryFlag: "🌐",
              city: "",
              /* 팔로워·온도는 지어내지 않는다. 인증하면 서버가 읽어 채운다 */
              followers: 0,
              temp: 36.5,
              categories: [],
              completed: 0,
              retentionRate: 100,
              hue: parseInt(action.address.slice(2, 6), 16) % 360,
              email: "",
              address: action.address,
            },
          ];
      return {...state, influencers, session: action.id, sessionEmail: null};
    }

    case "JOIN": {
      if (!state.session) return state;
      const dup = state.participations.some(
        (p) => p.influencerId === state.session && p.campaignId === action.campaignId,
      );
      if (dup) return state;
      return {
        ...state,
        participations: [
          ...state.participations,
          {campaignId: action.campaignId, influencerId: state.session, joinedAt: Date.now()},
        ],
      };
    }

    case "SUBMIT_DRAFT": {
      const campaign = state.campaigns.find((c) => c.id === action.campaignId);
      if (!state.session || !campaign) return state;
      const submission: Submission = {
        id: `sub_${state.submissions.length + 1}`,
        campaignId: campaign.id,
        influencerId: state.session,
        body: action.body,
        status: "draft_pending",
        checks: checkBrief(action.body, campaign),
      };
      return {
        ...state,
        submissions: [
          ...state.submissions.filter(
            (s) => !(s.influencerId === state.session && s.campaignId === campaign.id),
          ),
          submission,
        ],
      };
    }

    case "APPROVE_DRAFT":
      return {
        ...state,
        submissions: state.submissions.map((s) =>
          s.id === action.submissionId ? {...s, status: "draft_approved", rejectReason: undefined} : s,
        ),
      };

    case "REJECT_DRAFT":
      return {
        ...state,
        submissions: state.submissions.map((s) =>
          s.id === action.submissionId ? {...s, status: "draft_rejected", rejectReason: action.reason} : s,
        ),
      };

    /**
     * 게시물 주소를 넣는다.
     * 캠페인을 명시적으로 받는다 — 예전엔 세션과 상태만 보고 골라서, 승인받은
     * 캠페인이 둘이면 엉뚱한 쪽에 주소가 붙었다.
     *
     * 관측 결과(`observation`)를 같이 받는다. 서버가 게시물을 실제로 읽고 규칙을
     * 다시 돌린 결과다. 통과했으면 **여기서 바로 정산한다** — 광고주가 눌러 주기를
     * 기다리지 않는다. 그게 이 제품이 파는 것이다.
     * 관측이 안 됐으면(`observation` 없음) 예전처럼 광고주 확인을 기다린다.
     */
    /**
     * 게시물 주소를 접수한다.
     *
     * 검수를 거는 광고는 통과한 초안(`draft_approved`)이 있어야 한다 — 승인받은 내용과
     * 다른 걸 올리고 받아가는 걸 막는다.
     *
     * ⚠️ **검수를 안 거는 광고는 초안이 아예 없다.** 그때도 `draft_approved` 를 찾으면
     * 아무 일도 일어나지 않는다(`return state`) — 버튼을 눌러도 반응이 없는 화면이 된다.
     * 그 자리에서 접수 기록을 만든다. 검수를 거는지는 컨트랙트의
     * `requirePreApproval` 이 정한다 (`myCampaign` 의 `needsReview` 와 같은 기준).
     */
    case "SUBMIT_POST": {
      if (!state.session) return state;
      const campaign = state.campaigns.find((c) => c.id === action.campaignId);
      const postTerm = campaign?.terms.find((t) => t.kind === "post");
      const needsReview = postTerm?.requirePreApproval ?? false;

      const mine = state.submissions.find(
        (s) =>
          s.campaignId === action.campaignId &&
          s.influencerId === state.session &&
          s.status === "draft_approved",
      );
      if (!mine && needsReview) return state;

      const patch = {
        status: "posted" as const,
        postUrl: action.url,
        postedAt: Date.now(),
        observation: action.observation,
        payTx: action.payTx,
      };

      const posted: AppState = mine
        ? {
            ...state,
            submissions: state.submissions.map((s) => (s.id === mine.id ? {...s, ...patch} : s)),
          }
        : {
            ...state,
            submissions: [
              ...state.submissions,
              {
                id: `sub_${state.submissions.length + 1}`,
                campaignId: action.campaignId,
                influencerId: state.session,
                /* 검수를 안 거니 초안 본문이 없다. 게시본이 곧 그 내용이다 */
                body: action.observation?.text ?? "",
                /* 판정은 서버가 게시본으로 이미 했다. 화면 기록도 게시본으로 남긴다 */
                checks: campaign ? checkBrief(action.observation?.text ?? "", campaign) : [],
                ...patch,
              },
            ],
          };

      if (!action.observation?.verified) return posted;
      if (!postTerm) return posted;

      return payTerm(posted, action.campaignId, postTerm.id, state.session, 1);
    }

    /**
     * X 계정을 연결한다.
     *
     * 우리가 준 코드를 그 계정으로 올린 걸 읽어서 확인한 뒤에만 온다 (`/me/profile`).
     * 이 값이 있어야 게시물 제출에서 작성자를 대조할 수 있다.
     */
    /**
     * X 계정 확인 결과를 프로필에 적는다.
     *
     * ⚠️ **팔로워를 같이 적어야 한다.** 참여 자격 판정(`eligibilityChecks`)은 프로필의
     * `followers`를 본다. 지갑 로그인으로 만든 프로필은 0으로 시작하는데, 서버가 읽은
     * 값을 여기 넣지 않으면 0으로 남아서 `팔로워 1,000명 이상` 캠페인이 조건 미달로
     * 잠긴다 — 조건을 채운 사람에게 "참여할 수 있는 광고가 없다"고 보였던 원인이다.
     *
     * 값은 서버가 X에서 직접 읽은 것이다. 크리에이터가 적어 보내는 경로는 없다.
     */
    case "LINK_X":
      return {
        ...state,
        influencers: state.influencers.map((i) =>
          i.id === state.session
            ? {
                ...i,
                xHandle: action.handle.replace(/^@/, ""),
                xVerifiedAt: Date.now(),
                ...(typeof action.followers === "number" ? {followers: action.followers} : {}),
              }
            : i,
        ),
      };

    /** 대금을 받을 주소. 크리에이터가 연결한 실제 지갑이다 (lib/creatorSession.ts) */
    case "SET_CREATOR_ADDRESS":
      return {
        ...state,
        influencers: state.influencers.map((i) =>
          i.id === state.session ? {...i, address: action.address} : i,
        ),
      };

    /**
     * 성과가 확인되어 지급한다.
     * 받는 사람을 명시적으로 받는다 — 예전엔 `state.session`(폰에 로그인한 사람)에게
     * 넣어서, 폰이 로그아웃 상태면 광고주가 승인을 눌러도 조용히 아무 일도 없었다.
     */
    case "PAY":
      return payTerm(state, action.campaignId, action.termId, action.influencerId, action.units);

    default:
      return state;
  }
}

/* ─────────────────────────────── 컨텍스트 ─────────────────────────────── */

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

/* ─────────────────────── 크리에이터 관점 파생값 ───────────────────────
 * 광고주 화면과 같은 데이터를 쓰지만 세는 단위가 다르다.
 * 광고주는 "이 캠페인에서 얼마가 나갔나"를 보고, 크리에이터는
 * "내가 얼마를 받았고 얼마를 더 받을 수 있나"를 본다. 두 숫자는 달라야 맞다.
 * ──────────────────────────────────────────────────────────────────── */

/** 내 차례인지, 기다리는 중인지 */
export type MyStage =
  | "open" // 아직 참여 안 함
  | "joined" // 참여만 함 — 초안을 올릴 차례
  | "review" // 검수 요청함 — 광고주 차례
  | "rejected" // 되돌아옴 — 고칠 차례
  | "approved" // 통과함 — 게시할 차례
  | "ready" // 검수를 안 거는 광고 — 참여했으면 바로 올릴 차례
  | "posted" // 올림 — 확인 대기
  | "earning" // 게시분 받음, 성과가 계속 쌓이는 중
  | "done"; // 끝난 광고

/**
 * 단계마다 지금 내가 눌러야 할 것이 있는가.
 *
 * 라벨과 할 일 문장은 사전에 있다 (`t.me.stage`). 여기 남은 건 **있고 없고**뿐이다 —
 * `myTurn` 은 문장이 아니라 이 표로 정해져야 언어를 바꿔도 흐름이 안 바뀐다.
 */
const HAS_TODO: Record<MyStage, boolean> = {
  open: true,
  joined: true,
  review: false,
  rejected: true,
  approved: true,
  ready: true,
  posted: false,
  earning: false,
  done: false,
};

export interface MyTermStat {
  term: Term;
  /** 내가 확인받은 건수 */
  myUnits: number;
  /** 내가 받은 금액 */
  myAmount: number;
  /** 1인 1건짜리 항목 — 조건만 채우면 이 금액은 내 몫이다 */
  fixed: boolean;
  /** 내가 더 받을 수 있는 건수. 1인 상한과 캠페인 잔량 중 작은 쪽 */
  leftUnits: number;
  /** 유지 항목일 때 경과일 / 필요일 */
  retention: {passed: number; needed: number} | null;
}

export interface MyCampaign {
  campaign: Campaign;
  joined: boolean;
  submission: Submission | null;
  stage: MyStage;
  stageLabel: string;
  todo: string | null;
  myTurn: boolean;
  /**
   * 광고주 초안 검수를 거는가. 컨트랙트의 `requirePreApproval` 이 정한다 —
   * 화면이 임의로 관문을 만들지 않게 이 값을 그대로 쓴다.
   */
  hasReview: boolean;
  /** 이 광고에서 받은 총액 */
  earned: number;
  /** 아직 안 받았지만 조건만 채우면 받는 확정분 */
  guaranteed: number;
  /** 성과에 따라 나갈 수 있는, 아직 안 나간 예산. 여럿이 나눠 갖는다 */
  pool: number;
  terms: MyTermStat[];
  eligibility: {ok: boolean; checks: {label: string; ok: boolean; value: string}[]};
  daysLeft: number;
  /** 함께 참여 중인 사람 수 */
  peers: number;
}

function myCampaign(state: AppState, campaign: Campaign, meId: string, t: Dict): MyCampaign {
  const joined = state.participations.some(
    (p) => p.influencerId === meId && p.campaignId === campaign.id,
  );
  const submission =
    state.submissions.find((s) => s.influencerId === meId && s.campaignId === campaign.id) ?? null;
  const mine = state.payouts.filter((p) => p.influencerId === meId && p.campaignId === campaign.id);

  const terms: MyTermStat[] = campaign.terms.map((term) => {
    const rows = mine.filter((p) => p.termId === term.id);
    const myUnits = rows.reduce((s, p) => s + p.units, 0);
    const campaignLeft =
      term.unitPrice > 0 ? Math.max(0, Math.floor((term.budget - term.spent) / term.unitPrice)) : 0;

    /**
     * 유지 게이지는 1인 1건짜리에만 붙인다.
     * `retentionDays`는 신규 지갑 유입(7일)·예치금 유치(14일)처럼 여럿이 나눠 갖는
     * 항목에도 붙어 있어서, 그것만 보고 그리면 "게시하고 7일 두면 지급"이 되어버린다.
     */
    const fixed = term.perPerson === 1;
    const passed =
      fixed && term.retentionDays > 0 && submission?.postedAt
        ? Math.floor((Date.now() - submission.postedAt) / 86_400_000)
        : 0;

    return {
      term,
      myUnits,
      myAmount: rows.reduce((s, p) => s + p.amount, 0),
      fixed,
      leftUnits: Math.min(Math.max(0, term.perPerson - myUnits), campaignLeft),
      retention: fixed && term.retentionDays > 0 ? {passed, needed: term.retentionDays} : null,
    };
  });

  const postTerm = terms.find((t) => t.term.kind === "post");
  /*
   * 이 광고가 초안 검수를 거는가.
   *
   * ⚠️ **컨트랙트가 정한다.** `requirePreApproval` 이 켜진 항목만 승인 어테스테이션이
   * 없으면 `pay()` 가 막힌다 — 안 켜진 광고에서 광고주 승인을 기다리게 하면, 컨트랙트가
   * 요구하지 않는 관문을 앱이 새로 만드는 것이 된다. 우리가 없앴다고 말하는 그 관문이다.
   */
  const needsReview = postTerm?.term.requirePreApproval ?? false;
  const stage: MyStage = !joined
    ? "open"
    : campaign.status === "closed"
      ? "done"
      : !submission
        ? needsReview
          ? "joined"
          : "ready"
        : submission.status === "draft_pending"
          ? "review"
          : submission.status === "draft_rejected"
            ? "rejected"
            : submission.status === "draft_approved"
              ? "approved"
              : postTerm && postTerm.myUnits > 0
                ? "earning"
                : "posted";

  const hasTodo = HAS_TODO[stage];
  const el = campaign.eligibility;
  const me = state.influencers.find((i) => i.id === meId);
  /* 안 걸어 둔 조건은 검사하지 않는다 (eligibility.ts) */
  const checks = me ? eligibilityChecks(t, me, el) : [];

  const elapsed = Math.floor((Date.now() - campaign.createdAt) / 86_400_000);

  return {
    campaign,
    joined,
    submission,
    stage,
    stageLabel: t.me.shared.stage[stage].label,
    todo: hasTodo ? t.me.shared.stage[stage].todo : null,
    myTurn: hasTodo && joined,
    hasReview: needsReview,
    earned: mine.reduce((s, p) => s + p.amount, 0),
    /* 확정분은 1인 1건짜리 중 아직 안 받은 것만. 공유 항목은 남을지 알 수 없다 */
    guaranteed: terms
      .filter((t) => t.fixed && t.myUnits === 0 && t.leftUnits > 0)
      .reduce((s, t) => s + t.term.unitPrice, 0),
    pool: terms
      .filter((t) => !t.fixed)
      .reduce((s, t) => s + Math.max(0, t.term.budget - t.term.spent), 0),
    terms,
    eligibility: {ok: checks.every((c) => c.ok), checks},
    daysLeft: Math.max(0, campaign.deadlineDays - elapsed),
    peers: state.participations.filter((p) => p.campaignId === campaign.id).length,
  };
}

/** 로그인한 크리에이터 */
export function useMe() {
  const {state} = useApp();
  return {
    me: state.influencers.find((i) => i.id === state.session) ?? null,
    balance: state.session ? (state.balances[state.session] ?? 0) : 0,
  };
}

/**
 * 둘러보기용 표본 데이터가 깔려 있는가.
 *
 * `state.campaigns.length`를 보면 안 된다. 체인에서 읽어 온 캠페인이 먼저 들어오면
 * 목록이 비어 있지 않아서 시드를 건너뛰고, 둘러보기가 캠페인 한 건짜리로 열린다.
 */
export function hasSampleData(state: AppState): boolean {
  return state.campaigns.some((c) => !c.fromChain);
}

/**
 * 지금 들어와 있는 게 둘러보기 표본인가 (2026-08-05).
 *
 * 둘러보기는 표본 계정으로 로그인한 뒤 그 상태를 localStorage 에 남긴다. 그래서
 * 한 번 둘러본 브라우저는 다음에 와도 이미 로그인돼 있고, 그게 진짜 로그인과
 * 생김새가 같았다 — 시작하기를 눌러도 지갑을 묻지 않고 남의 이력이 깔린 화면으로
 * 통과했다. 표시할 수 있어야 그 상태를 벗어날 수 있다.
 *
 * 저장한 표식이 아니라 계정에서 읽는다. 표식을 새로 넣으면 이미 저장된 판에는
 * 없어서 도장(`SEED_STAMP`)을 올려야 하고, 그러면 지갑으로 들어온 사람까지 로그아웃된다.
 * 지갑으로 들어온 계정에는 반드시 주소가 붙는다는 게 실제 구분이다.
 */
export function isTourSession(state: AppState): boolean {
  if (state.session) {
    const me = state.influencers.find((i) => i.id === state.session);
    return !me?.address;
  }
  /* 광고주는 지갑으로만 가입한다 (`/signup`). 지갑이 아닌 계정은 표본뿐이다 */
  if (state.brand) return state.brand.authMethod !== "wallet";
  return false;
}

/**
 * 광고주 콘솔이 보는 "내 캠페인".
 *
 * 기준은 **예치한 지갑**이다 (`brandAddress`). 예전에는 상호 문자열(`brand`)로
 * 골랐는데, 그건 광고주가 직접 적은 이름이라 두 가지가 동시에 깨졌다 —
 * 같은 지갑으로 다시 들어와도 이름을 달리 적으면 자기 캠페인이 안 보였고,
 * 남이 같은 이름을 적으면 그 캠페인이 내 콘솔에 섞였다 (2026-08-07).
 *
 * 아직 예치 전인 초안은 체인에 없어서 주소가 없다. 그건 이 브라우저가 만든
 * 것이므로 그대로 보여준다.
 */
export function isMine(state: AppState, c: Campaign): boolean {
  if (!c.fromChain) return c.brand === state.brand?.brandName;
  const mine = (state.brand?.address ?? "").toLowerCase();
  return !!mine && (c.brandAddress ?? "").toLowerCase() === mine;
}

export function myCampaigns(state: AppState): Campaign[] {
  return state.campaigns.filter((c) => isMine(state, c));
}

/** 내가 참여한 광고 전부 — 진행 중이 먼저, 그중에서도 내 차례가 맨 위 */
export function useMyCampaigns() {
  const {state} = useApp();
  const t = useT();
  return useMemo(() => {
    if (!state.session) return {live: [], done: [], todos: []};
    const id = state.session;

    const rows = state.participations
      .filter((p) => p.influencerId === id)
      .map((p) => state.campaigns.find((c) => c.id === p.campaignId))
      .filter((c): c is Campaign => Boolean(c))
      .map((c) => myCampaign(state, c, id, t));

    const live = rows
      .filter((r) => r.stage !== "done")
      .sort((a, b) => Number(b.myTurn) - Number(a.myTurn) || a.daysLeft - b.daysLeft);

    return {
      live,
      done: rows.filter((r) => r.stage === "done"),
      todos: live.filter((r) => r.myTurn),
    };
  }, [state, t]);
}

/** 광고 한 건을 내 눈으로 본 것 */
export function useMyCampaign(campaignId: string): MyCampaign | null {
  const {state} = useApp();
  const t = useT();
  return useMemo(() => {
    const campaign = state.campaigns.find((c) => c.id === campaignId);
    if (!campaign || !state.session) return null;
    return myCampaign(state, campaign, state.session, t);
  }, [state, campaignId, t]);
}

/* ─────────────────────── 광고주 관점 파생값 ─────────────────────── */

/** 전환 집계 키 — 할인코드가 크리에이터별이라 캠페인 단위로 세면 안 된다 */
export function convKey(campaignId: string, influencerId: string) {
  return `${campaignId}:${influencerId}`;
}

/** 참여자 한 명의 진행 상태. 광고주가 지금 뭘 해야 하는지가 여기서 정해진다 */
export type ParticipantStage =
  | "joined" // 참여만 함
  | "ready" // 검수를 안 거는 광고 — 게시를 기다리는 중 (광고주가 할 일 없음)
  | "review" // 초안 검토 대기 ← 광고주 차례
  | "rejected" // 수정 요청함, 다시 오길 기다리는 중
  | "approved" // 승인했고 게시를 기다리는 중
  | "posted" // 올림 ← 광고주 차례 (확인하고 지급)
  | "paid"; // 게시분 지급 완료

/* 라벨은 사전에 있다 (`t.app.participantStage`) */

export interface ParticipantRow {
  influencer: Influencer;
  submission: Submission | null;
  stage: ParticipantStage;
  stageLabel: string;
  /** 이 캠페인에서 받아간 총액 */
  paid: number;
  /** 발생한 주문 수 */
  conversions: number;
  /** 아직 정산 안 된 주문 수 */
  unsettled: number;
  joinedAt: number;
  /** 광고주가 지금 눌러야 할 것이 있는가 */
  needsAction: boolean;
}

export interface TermStat {
  term: Term;
  paidUnits: number;
  remainingUnits: number;
}

export function useCampaignView(campaignId: string) {
  const {state} = useApp();
  const t = useT();

  return useMemo(() => {
    const campaign = state.campaigns.find((c) => c.id === campaignId) ?? null;
    if (!campaign) return null;

    const postTerm = campaign.terms.find((t) => t.kind === "post") ?? null;
    const convTerm = campaign.terms.find((t) => t.kind === "conversion") ?? null;

    const participants: ParticipantRow[] = state.participations
      .filter((p) => p.campaignId === campaign.id)
      .map((p) => {
        const influencer = state.influencers.find((i) => i.id === p.influencerId);
        if (!influencer) return null;

        const submission =
          state.submissions.find(
            (s) => s.campaignId === campaign.id && s.influencerId === p.influencerId,
          ) ?? null;

        const mine = state.payouts.filter(
          (x) => x.campaignId === campaign.id && x.influencerId === p.influencerId,
        );
        const paid = mine.reduce((s, x) => s + x.amount, 0);
        const postPaid = postTerm ? mine.some((x) => x.termId === postTerm.id) : false;

        const conversions = state.conversions[convKey(campaign.id, p.influencerId)] ?? 0;
        const settled = mine
          .filter((x) => convTerm && x.termId === convTerm.id)
          .reduce((s, x) => s + x.units, 0);

        /*
         * 검수를 안 거는 광고는 초안이 없다. 그래도 `참여함` 이라 적으면 광고주가
         * "초안을 기다리는 중" 으로 읽는다 — 기다릴 게 없다는 걸 라벨이 말해야 한다.
         */
        const stage: ParticipantStage = !submission
          ? postTerm?.requirePreApproval
            ? "joined"
            : "ready"
          : submission.status === "draft_pending"
            ? "review"
            : submission.status === "draft_rejected"
              ? "rejected"
              : submission.status === "draft_approved"
                ? "approved"
                : postPaid
                  ? "paid"
                  : "posted";

        return {
          influencer,
          submission,
          stage,
          stageLabel: t.app.shared.participantStage[stage],
          paid,
          conversions,
          unsettled: Math.max(0, conversions - settled),
          joinedAt: p.joinedAt,
          needsAction: stage === "review" || stage === "posted",
        };
      })
      .filter((r): r is ParticipantRow => r !== null)
      .sort((a, b) => Number(b.needsAction) - Number(a.needsAction) || a.joinedAt - b.joinedAt);

    const termStats: TermStat[] = campaign.terms.map((term) => {
      const paidUnits = term.unitPrice > 0 ? Math.round(term.spent / term.unitPrice) : 0;
      return {term, paidUnits, remainingUnits: Math.max(0, term.maxUnits - paidUnits)};
    });

    const budget = campaign.terms.reduce((s, t) => s + t.budget, 0);
    const elapsedDays = Math.floor((Date.now() - campaign.createdAt) / 86_400_000);

    return {
      campaign,
      participants,
      termStats,
      postTerm,
      convTerm,
      budget,
      /** 예치했으나 아직 안 나간 돈 — 미달분은 모집 종료 후 반환된다 */
      remaining: Math.max(0, campaign.funded - campaign.released),
      daysLeft: Math.max(0, campaign.deadlineDays - elapsedDays),
      pendingReview: participants.filter((p) => p.stage === "review").length,
      awaitingPayout: participants.filter((p) => p.stage === "posted").length,
      unsettledConversions: participants.reduce((s, p) => s + p.unsettled, 0),
    };
  }, [state, campaignId, t]);
}

/* 정의는 `tokens.ts` 에 있다. 토큰 표기 함수들과 한 곳에 두어야 갈라지지 않는다 */
export {won} from "./tokens";

/*
 * 현지 통화 병기(`R$ …`)는 지웠다.
 *
 * 환율이 코드에 박힌 고정값이라 갱신되지 않았고, 그 줄이 뜨는 건 표본 프로필
 * (브라질 Ana)뿐이었다 — 지갑으로 만든 실제 계정은 `country`가 비어 있다.
 * 살아 있는 출처 없이 금액을 환산해 보여주는 건 없는 걸 있는 척하는 것이다
 * (UX.md §8.1). 환율 출처가 생기면 그때 다시 붙인다.
 */
