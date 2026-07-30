import React, {createContext, useContext, useEffect, useMemo, useReducer} from "react";
import {HERO_INFLUENCER_ID, initialState} from "./seed";
import type {Campaign, DemoState, Influencer, RuleCheck, Submission} from "./types";

export const DISCOUNT_CODE = "MULGYEOL15";

/* ─────────────────────────── 브리프 검사기 ───────────────────────────
 * 프로덕션에서는 어테스터가 판정한다. 여기서는 같은 규칙을 클라이언트에서
 * 흉내 내어, 심사위원이 본문을 고치면 체크가 즉시 바뀌는 걸 보여준다.
 * ─────────────────────────────────────────────────────────────────── */

const COMPETITORS = ["설화수", "이니스프리", "라네즈", "sulwhasoo", "innisfree", "laneige"];
const MEDICAL = ["치료", "완치", "의학적", "cure", "treat acne", "heals"];

export function checkBrief(body: string, campaign: Campaign): RuleCheck[] {
  const lower = body.toLowerCase();
  const firstLines = body.split("\n").slice(0, 3).join("\n").toLowerCase();

  return campaign.rules.map((rule): RuleCheck => {
    switch (rule.id) {
      case "r1":
        return {
          ruleId: rule.id,
          text: rule.text,
          state: /비건|vegan/i.test(body) ? "pass" : "fail",
        };
      case "r2":
        return {
          ruleId: rule.id,
          text: rule.text,
          state: firstLines.includes(DISCOUNT_CODE.toLowerCase())
            ? "pass"
            : lower.includes(DISCOUNT_CODE.toLowerCase())
              ? "fail"
              : "fail",
          note: lower.includes(DISCOUNT_CODE.toLowerCase()) && !firstLines.includes(DISCOUNT_CODE.toLowerCase())
            ? "코드는 있으나 첫 3줄 밖에 있음"
            : undefined,
        };
      case "r3":
        return {
          ruleId: rule.id,
          text: rule.text,
          state: /#ad\b|#paidpartnership|#광고/i.test(body) ? "pass" : "fail",
        };
      case "r4": {
        const hit = COMPETITORS.find((c) => lower.includes(c.toLowerCase()));
        return {
          ruleId: rule.id,
          text: rule.text,
          state: hit ? "fail" : "pass",
          note: hit ? `"${hit}" 발견` : undefined,
        };
      }
      case "r5": {
        const hit = MEDICAL.find((c) => lower.includes(c.toLowerCase()));
        return {
          ruleId: rule.id,
          text: rule.text,
          state: hit ? "fail" : "pass",
          note: hit ? `"${hit}" 발견` : undefined,
        };
      }
      case "r6":
        return {ruleId: rule.id, text: rule.text, state: "later", note: "게시물 확인 시 판정"};
      case "r7":
        return {ruleId: rule.id, text: rule.text, state: "later", note: "게시 후 30일 시점 판정"};
      default:
        return {ruleId: rule.id, text: rule.text, state: "later"};
    }
  });
}

export function checksBlocking(checks: RuleCheck[]) {
  return checks.filter((c) => c.state === "fail");
}

/* ─────────────────────────────── 리듀서 ─────────────────────────────── */

type Action =
  | {type: "FUND"; campaign: Campaign; txHash?: string}
  | {type: "LOGIN"; email: string}
  | {type: "LOGOUT"}
  | {type: "JOIN"}
  | {type: "SUBMIT_DRAFT"; body: string}
  | {type: "APPROVE_DRAFT"; submissionId: string}
  | {type: "REJECT_DRAFT"; submissionId: string; reason: string}
  | {type: "SUBMIT_POST"; url: string}
  | {type: "PAY"; termId: string; units: number}
  | {type: "ADD_CONVERSIONS"; count: number}
  | {type: "HYDRATE"; state: DemoState}
  | {type: "RESET"};

function payoutFor(state: DemoState, termId: string, units: number) {
  const term = state.campaign.terms.find((t) => t.id === termId);
  if (!term) return null;
  const remainingUnits = Math.max(0, term.maxUnits - Math.round(term.spent / (term.unitPrice || 1)));
  const cappedUnits = Math.min(units, remainingUnits);
  const byBudget = Math.max(0, term.budget - term.spent);
  const amount = Math.min(cappedUnits * term.unitPrice, byBudget);
  return {term, units: cappedUnits, amount};
}

function reducer(state: DemoState, action: Action): DemoState {
  switch (action.type) {
    case "HYDRATE":
      return action.state;

    case "RESET":
      return initialState();

    case "FUND": {
      const funded = action.campaign.terms.reduce((sum, t) => sum + t.budget, 0);
      return {
        ...state,
        step: "funded",
        campaign: {...action.campaign, funded, released: 0, txHash: action.txHash},
      };
    }

    case "LOGIN":
      return {
        ...state,
        step: state.step === "idle" ? "logged_in" : state.step,
        session: HERO_INFLUENCER_ID,
        sessionEmail: action.email,
      };

    case "LOGOUT":
      return {...state, session: null, sessionEmail: null};

    case "JOIN": {
      if (!state.session) return state;
      if (state.participations.some((p) => p.influencerId === state.session)) return state;
      return {
        ...state,
        step: "joined",
        participations: [...state.participations, {influencerId: state.session, joinedAt: Date.now()}],
      };
    }

    case "SUBMIT_DRAFT": {
      if (!state.session) return state;
      const submission: Submission = {
        id: `sub_${state.submissions.length + 1}`,
        influencerId: state.session,
        body: action.body,
        status: "draft_pending",
        checks: checkBrief(action.body, state.campaign),
      };
      return {
        ...state,
        step: "draft_submitted",
        submissions: [...state.submissions.filter((s) => s.influencerId !== state.session), submission],
      };
    }

    case "APPROVE_DRAFT":
      return {
        ...state,
        step: "draft_approved",
        submissions: state.submissions.map((s) =>
          s.id === action.submissionId ? {...s, status: "draft_approved", rejectReason: undefined} : s,
        ),
      };

    case "REJECT_DRAFT":
      return {
        ...state,
        step: "joined",
        submissions: state.submissions.map((s) =>
          s.id === action.submissionId ? {...s, status: "draft_rejected", rejectReason: action.reason} : s,
        ),
      };

    case "SUBMIT_POST":
      return {
        ...state,
        step: "posted",
        submissions: state.submissions.map((s) =>
          s.influencerId === state.session ? {...s, status: "posted", postUrl: action.url} : s,
        ),
      };

    case "PAY": {
      const result = payoutFor(state, action.termId, action.units);
      if (!result || result.amount <= 0 || !state.session) return state;
      const {term, units, amount} = result;
      const influencerId = state.session;
      return {
        ...state,
        step: term.kind === "post" ? "paid_post" : "paid_conversion",
        campaign: {
          ...state.campaign,
          released: state.campaign.released + amount,
          terms: state.campaign.terms.map((t) => (t.id === term.id ? {...t, spent: t.spent + amount} : t)),
        },
        balances: {...state.balances, [influencerId]: (state.balances[influencerId] ?? 0) + amount},
        payouts: [
          ...state.payouts,
          {
            id: `pay_${state.payouts.length + 1}`,
            influencerId,
            termId: term.id,
            termLabel: term.label,
            units,
            amount,
            at: Date.now(),
          },
        ],
        influencers: state.influencers.map((i) =>
          i.id === influencerId ? {...i, temp: Math.min(99, +(i.temp + 1.3).toFixed(1))} : i,
        ),
      };
    }

    case "ADD_CONVERSIONS":
      return {...state, conversions: state.conversions + action.count};

    default:
      return state;
  }
}

/* ─────────────────────────────── 컨텍스트 ─────────────────────────────── */

const STORAGE_KEY = "naru.demo.v1";

interface Ctx {
  state: DemoState;
  dispatch: React.Dispatch<Action>;
  me: Influencer | null;
  myBalance: number;
  mySubmission: Submission | null;
  joined: boolean;
  eligibility: {ok: boolean; checks: {label: string; ok: boolean; value: string}[]};
}

const DemoContext = createContext<Ctx | null>(null);

export function DemoProvider({children}: {children: React.ReactNode}) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) dispatch({type: "HYDRATE", state: JSON.parse(raw) as DemoState});
    } catch {
      /* 저장된 상태가 깨졌으면 시드로 시작한다 */
    }
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* 무시 */
    }
  }, [state]);

  const value = useMemo<Ctx>(() => {
    const me = state.influencers.find((i) => i.id === state.session) ?? null;
    const el = state.campaign.eligibility;
    const checks = me
      ? [
          {
            label: "평판 온도",
            ok: me.temp >= el.minTemp,
            value: `${me.temp.toFixed(1)}° / 최소 ${el.minTemp}°`,
          },
          {
            label: "팔로워",
            ok: me.followers >= el.minFollowers,
            value: `${me.followers.toLocaleString()} / 최소 ${el.minFollowers.toLocaleString()}`,
          },
          {
            label: "카테고리",
            ok: me.categories.includes(el.category),
            value: me.categories.join(" · "),
          },
        ]
      : [];
    return {
      state,
      dispatch,
      me,
      myBalance: state.session ? (state.balances[state.session] ?? 0) : 0,
      mySubmission: state.submissions.find((s) => s.influencerId === state.session) ?? null,
      joined: state.participations.some((p) => p.influencerId === state.session),
      eligibility: {ok: checks.every((c) => c.ok), checks},
    };
  }, [state]);

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error("useDemo must be used inside <DemoProvider>");
  return ctx;
}

export function won(n: number) {
  return `₩${n.toLocaleString("ko-KR")}`;
}

/** 인플루언서에게는 현지 통화를 병기한다 (UX.md §6) */
const BRL_PER_KRW = 1 / 184.6;
export function brl(n: number) {
  return `R$ ${(n * BRL_PER_KRW).toLocaleString("pt-BR", {maximumFractionDigits: 0})}`;
}
