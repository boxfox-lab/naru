import React, {createContext, useCallback, useContext, useEffect, useMemo, useReducer} from "react";
import {HERO_INFLUENCER_ID, initialState, seededState} from "./seed";
import type {AppState, BrandAccount, Campaign, RuleCheck, Submission} from "./types";

/* ─────────────────────────── 브리프 검사기 ───────────────────────────
 * 프로덕션에서는 어테스터가 판정한다. 여기서는 같은 규칙을 클라이언트에서
 * 흉내 내어, 본문을 고치면 체크가 즉시 바뀌는 걸 보여준다.
 * ─────────────────────────────────────────────────────────────────── */

const COMPETITORS = ["설화수", "이니스프리", "라네즈", "sulwhasoo", "innisfree", "laneige"];
const MEDICAL = ["치료", "완치", "의학적", "cure", "heals"];

export function checkBrief(body: string, campaign: Campaign): RuleCheck[] {
  const lower = body.toLowerCase();
  const head = body.split("\n").slice(0, 3).join("\n").toLowerCase();
  const code = campaign.discountCode.toLowerCase();

  return campaign.rules.map((rule): RuleCheck => {
    const base = {ruleId: rule.id, text: rule.text};
    switch (rule.id) {
      case "r1":
        return {...base, state: /비건|vegan/i.test(body) ? "pass" : "fail"};
      case "r2": {
        if (!code) return {...base, state: "later", note: "할인코드 미설정"};
        if (head.includes(code)) return {...base, state: "pass"};
        return {
          ...base,
          state: "fail",
          note: lower.includes(code) ? "코드가 첫 3줄 밖에 있습니다" : undefined,
        };
      }
      case "r3":
        return {...base, state: /#ad\b|#paidpartnership|#광고/i.test(body) ? "pass" : "fail"};
      case "r4": {
        const hit = COMPETITORS.find((c) => lower.includes(c.toLowerCase()));
        return {...base, state: hit ? "fail" : "pass", note: hit ? `"${hit}" 발견` : undefined};
      }
      case "r5": {
        const hit = MEDICAL.find((c) => lower.includes(c.toLowerCase()));
        return {...base, state: hit ? "fail" : "pass", note: hit ? `"${hit}" 발견` : undefined};
      }
      case "r6":
        return {...base, state: "later", note: "게시물 확인 시 판정"};
      case "r7":
        return {...base, state: "later", note: "게시 30일 후 판정"};
      default:
        return {...base, state: "later"};
    }
  });
}

/* ─────────────────────────────── 리듀서 ─────────────────────────────── */

type Action =
  | {type: "SIGNUP"; email: string; brandName: string}
  | {type: "UPDATE_BRAND"; patch: Partial<BrandAccount>}
  | {type: "SIGN_OUT"}
  | {type: "CREATE_CAMPAIGN"; campaign: Campaign}
  | {type: "UPDATE_CAMPAIGN"; id: string; patch: Partial<Campaign>}
  | {type: "FUND"; id: string; txHash?: string}
  | {type: "LOGIN"; email: string}
  | {type: "JOIN"; campaignId: string}
  | {type: "SUBMIT_DRAFT"; campaignId: string; body: string}
  | {type: "APPROVE_DRAFT"; submissionId: string}
  | {type: "REJECT_DRAFT"; submissionId: string; reason: string}
  | {type: "SUBMIT_POST"; url: string}
  | {type: "PAY"; campaignId: string; termId: string; units: number}
  | {type: "ADD_CONVERSIONS"; campaignId: string; count: number}
  | {type: "HYDRATE"; state: AppState}
  | {type: "SEED"}
  | {type: "RESET"};

function patchCampaign(state: AppState, id: string, patch: Partial<Campaign>): AppState {
  return {...state, campaigns: state.campaigns.map((c) => (c.id === id ? {...c, ...patch} : c))};
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "HYDRATE":
      return action.state;
    case "RESET":
      return initialState();
    case "SEED":
      return seededState();

    case "SIGNUP":
      return {
        ...state,
        brand: {
          email: action.email,
          brandName: action.brandName,
          category: "뷰티",
          country: "대한민국",
          website: "",
          storeConnected: false,
          storeDomain: "",
          payoutReady: false,
          onboarded: false,
        },
      };

    case "UPDATE_BRAND":
      return state.brand ? {...state, brand: {...state.brand, ...action.patch}} : state;

    case "SIGN_OUT":
      return initialState();

    case "CREATE_CAMPAIGN":
      return {...state, campaigns: [...state.campaigns, action.campaign]};

    case "UPDATE_CAMPAIGN":
      return patchCampaign(state, action.id, action.patch);

    case "FUND": {
      const campaign = state.campaigns.find((c) => c.id === action.id);
      if (!campaign) return state;
      const funded = campaign.terms.reduce((sum, t) => sum + t.budget, 0);
      return patchCampaign(state, action.id, {funded, status: "active", txHash: action.txHash});
    }

    case "LOGIN":
      return {...state, session: HERO_INFLUENCER_ID, sessionEmail: action.email};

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

    case "SUBMIT_POST":
      return {
        ...state,
        submissions: state.submissions.map((s) =>
          s.influencerId === state.session && s.status === "draft_approved"
            ? {...s, status: "posted", postUrl: action.url}
            : s,
        ),
      };

    case "PAY": {
      const campaign = state.campaigns.find((c) => c.id === action.campaignId);
      const term = campaign?.terms.find((t) => t.id === action.termId);
      if (!campaign || !term || !state.session) return state;

      const paidUnits = term.unitPrice > 0 ? Math.round(term.spent / term.unitPrice) : 0;
      const units = Math.min(action.units, Math.max(0, term.maxUnits - paidUnits));
      const amount = Math.min(units * term.unitPrice, Math.max(0, term.budget - term.spent));
      if (amount <= 0) return state;

      const who = state.session;
      return {
        ...patchCampaign(state, campaign.id, {
          released: campaign.released + amount,
          terms: campaign.terms.map((t) => (t.id === term.id ? {...t, spent: t.spent + amount} : t)),
        }),
        balances: {...state.balances, [who]: (state.balances[who] ?? 0) + amount},
        payouts: [
          ...state.payouts,
          {
            id: `pay_${state.payouts.length + 1}`,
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

    case "ADD_CONVERSIONS":
      return {
        ...state,
        conversions: {
          ...state.conversions,
          [action.campaignId]: (state.conversions[action.campaignId] ?? 0) + action.count,
        },
      };

    default:
      return state;
  }
}

/* ─────────────────────────────── 컨텍스트 ─────────────────────────────── */

const STORAGE_KEY = "naru.app.v2";

interface Ctx {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  ready: boolean;
  campaignById: (id: string) => Campaign | undefined;
}

const AppContext = createContext<Ctx | null>(null);

export function AppProvider({children}: {children: React.ReactNode}) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const [ready, setReady] = React.useState(false);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) dispatch({type: "HYDRATE", state: JSON.parse(raw) as AppState});
    } catch {
      /* 저장된 상태가 깨졌으면 처음부터 시작한다 */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* 무시 */
    }
  }, [state, ready]);

  const campaignById = useCallback(
    (id: string) => state.campaigns.find((c) => c.id === id),
    [state.campaigns],
  );

  const value = useMemo<Ctx>(() => ({state, dispatch, ready, campaignById}), [state, ready, campaignById]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

/** 인플루언서 관점 파생값 */
export function useInfluencerView(campaignId?: string) {
  const {state} = useApp();
  const campaign = campaignId
    ? state.campaigns.find((c) => c.id === campaignId)
    : state.campaigns.find((c) => c.status === "active");
  const me = state.influencers.find((i) => i.id === state.session) ?? null;

  const eligibility = useMemo(() => {
    if (!me || !campaign) return {ok: false, checks: []};
    const el = campaign.eligibility;
    const checks = [
      {label: "평판 온도", ok: me.temp >= el.minTemp, value: `${me.temp.toFixed(1)}° / ${el.minTemp}° 이상`},
      {
        label: "팔로워",
        ok: me.followers >= el.minFollowers,
        value: `${me.followers.toLocaleString()} / ${el.minFollowers.toLocaleString()} 이상`,
      },
      {label: "분야", ok: me.categories.includes(el.category), value: me.categories.join(" · ")},
    ];
    return {ok: checks.every((c) => c.ok), checks};
  }, [me, campaign]);

  return {
    campaign,
    me,
    eligibility,
    balance: state.session ? (state.balances[state.session] ?? 0) : 0,
    joined: state.participations.some(
      (p) => p.influencerId === state.session && p.campaignId === campaign?.id,
    ),
    submission:
      state.submissions.find(
        (s) => s.influencerId === state.session && s.campaignId === campaign?.id,
      ) ?? null,
  };
}

export function won(n: number) {
  return `₩${Math.round(n).toLocaleString("ko-KR")}`;
}

/** 인플루언서에게는 현지 통화를 병기한다 */
const BRL_PER_KRW = 1 / 184.6;
export function brl(n: number) {
  return `R$ ${(n * BRL_PER_KRW).toLocaleString("pt-BR", {maximumFractionDigits: 0})}`;
}
