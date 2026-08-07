import {useMemo} from "react";
import {eligibilityChecks, type EligibilityCheck} from "./eligibility";
import {useApp} from "./provider";
import type {AppState, Campaign, Influencer, Submission, Term} from "./types";

/**
 * 파생값 — 같은 상태를 각자의 눈으로 본 것.
 *
 * ⚠️ **문장을 만들지 않는다.** 전에는 여기서 `useT()` 를 불러 단계 라벨과 자격
 * 문구를 붙였다. 그래서 도메인 파생값이 화면 언어를 알아야 했고, 언어를 바꾸면
 * 파생값 자체가 다시 계산됐다. 지금은 코드(`stage` · `EligibilityCheck`)만
 * 돌려주고 화면이 `lib/i18n/format.ts` 로 옮긴다.
 */

/* ─────────────────────── 크리에이터 관점 ───────────────────────
 * 광고주 화면과 같은 데이터를 쓰지만 세는 단위가 다르다.
 * 광고주는 "이 캠페인에서 얼마가 나갔나"를 보고, 크리에이터는
 * "내가 얼마를 받았고 얼마를 더 받을 수 있나"를 본다. 두 숫자는 달라야 맞다.
 * ──────────────────────────────────────────────────────────────── */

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
  /**
   * 지금 내가 눌러야 할 것이 있는가.
   *
   * 라벨과 할 일 문장은 사전에 있다 (`stageLabel`·`stageTodo` in `lib/i18n/format.ts`).
   * 여기 남은 건 **있고 없고**뿐이다 — 흐름이 언어에 따라 달라지면 안 된다.
   */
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
  eligibility: {ok: boolean; checks: EligibilityCheck[]};
  daysLeft: number;
  /** 함께 참여 중인 사람 수 */
  peers: number;
}

function myCampaign(state: AppState, campaign: Campaign, meId: string): MyCampaign {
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
  const checks = me ? eligibilityChecks(me, el) : [];

  const elapsed = Math.floor((Date.now() - campaign.createdAt) / 86_400_000);

  return {
    campaign,
    joined,
    submission,
    stage,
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
  return useMemo(() => {
    if (!state.session) return {live: [], done: [], todos: []};
    const id = state.session;

    const rows = state.participations
      .filter((p) => p.influencerId === id)
      .map((p) => state.campaigns.find((c) => c.id === p.campaignId))
      .filter((c): c is Campaign => Boolean(c))
      .map((c) => myCampaign(state, c, id));

    const live = rows
      .filter((r) => r.stage !== "done")
      .sort((a, b) => Number(b.myTurn) - Number(a.myTurn) || a.daysLeft - b.daysLeft);

    return {
      live,
      done: rows.filter((r) => r.stage === "done"),
      todos: live.filter((r) => r.myTurn),
    };
  }, [state]);
}

/** 광고 한 건을 내 눈으로 본 것 */
export function useMyCampaign(campaignId: string): MyCampaign | null {
  const {state} = useApp();
  return useMemo(() => {
    const campaign = state.campaigns.find((c) => c.id === campaignId);
    if (!campaign || !state.session) return null;
    return myCampaign(state, campaign, state.session);
  }, [state, campaignId]);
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
  }, [state, campaignId]);
}
