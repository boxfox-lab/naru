import type {AuthMethod} from "@/lib/identity/auth";
import {checkBrief} from "./brief";
import {initialState} from "./initialState";
import {brandApprovesDraft} from "./review";
import type {AppState, BrandAccount, Campaign, PostObservation, Submission} from "./types";

/**
 * 상태 전이 — 순수 함수만.
 *
 * React 도 저장소도 모른다. 그래서 화면 없이 그대로 태울 수 있다
 * (`test/flow.mts` 가 시연 흐름을 여기로 관통시킨다).
 * 저장·폴링·탭 동기화는 `provider.tsx`, 파생값은 `selectors.ts` 에 있다.
 */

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
 * 이 브라우저가 만든 캠페인과 체인에서 읽은 캠페인을 겹치지 않게 잇는다.
 *
 * 같은 캠페인이 양쪽에 있을 수 있다 — 여기서 만들어 예치까지 했으면 로컬에도
 * 있고 체인에도 있다. 그때는 로컬 쪽을 남긴다(초안·검수 기록이 붙어 있다).
 * 다만 제목을 공개했는지는 로컬에서 알 수 없어서 그것만 옮겨 적는다.
 *
 * `SET_CHAIN_CAMPAIGNS` 와 `HYDRATE` 가 같이 쓴다. 두 벌로 두면 한쪽만 고쳐져서
 * 목록이 갈린다.
 */
function mergeChain(local: Campaign[], chain: Campaign[]): Campaign[] {
  const byOnchainId = new Map(
    chain.filter((c) => c.onchainId !== undefined).map((c) => [c.onchainId, c]),
  );
  const kept = local.map((c) => {
    const onChain = c.onchainId !== undefined ? byOnchainId.get(c.onchainId) : undefined;
    return onChain ? {...c, metaMissing: onChain.metaMissing} : c;
  });
  const knownLocally = new Set(
    kept.filter((c) => c.onchainId !== undefined).map((c) => c.onchainId),
  );
  const incoming = chain.filter(
    (c) => c.onchainId === undefined || !knownLocally.has(c.onchainId),
  );
  return [...kept, ...incoming];
}

/**
 * 다음 제출 id.
 *
 * ⚠️ **`submissions.length + 1` 로 만들면 안 된다** (2026-08-07). 초안을 다시 내면
 * 앞의 것을 지우고 넣기 때문에 길이가 늘지 않는다. 그래서 다음 캠페인의 초안이
 * 같은 번호를 받고, `APPROVE_DRAFT` 가 id 로 훑을 때 **남의 캠페인 초안까지 같이
 * 승인됐다** — 검수를 거는 광고에 검수를 통과하지 않은 원고를 올릴 수 있었다.
 *
 * 지급은 그래도 막힌다(체인의 `requirePreApproval` 은 광고주 서명을 요구한다).
 * 하지만 화면은 올려도 되는 것처럼 보였다.
 */
function nextSubmissionId(subs: Submission[]): string {
  const used = new Set(subs.map((s) => s.id));
  let n = subs.length + 1;
  while (used.has(`sub_${n}`)) n++;
  return `sub_${n}`;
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
    /*
     * 저장본을 올린다 — 켤 때 한 번, 그리고 **다른 탭이 저장할 때마다** 온다.
     *
     * ⚠️ 저장본에는 체인 캠페인이 없다 (`provider.tsx` 가 저장 전에 걸러낸다 —
     * 금액의 출처는 컨트랙트 하나여야 해서다). 그래서 `action.state` 를 통째로
     * 앉히면 지금 들고 있던 체인 목록이 사라진다. 광고주 콘솔과 크리에이터 화면을
     * 나란히 놓고 쓰면 한쪽이 저장할 때마다 다른 쪽 목록이 비었다가 30초 뒤에
     * 돌아왔다. 들고 있던 체인 쪽은 그대로 남긴다 (`RESET` 도 같은 이유로 남긴다).
     */
    case "HYDRATE":
      return {
        ...action.state,
        campaigns: mergeChain(
          action.state.campaigns.filter((c) => !c.fromChain),
          state.campaigns.filter((c) => c.fromChain),
        ),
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
    case "SET_CHAIN_CAMPAIGNS":
      return {
        ...state,
        campaigns: mergeChain(state.campaigns.filter((c) => !c.fromChain), action.campaigns),
      };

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
      const checks = checkBrief(action.body, campaign);
      /*
       * 광고주를 기다릴 광고인가 (`lib/core/review.ts` 가 정한다 — 셀렉터도 같은 걸 본다).
       *
       * 기다리지 않는 광고에서는 규칙 자동 검수가 곧 승인이다. 지급을 가르는 건 게시물에
       * 대고 다시 도는 그 규칙뿐이고, 여기서 도는 검사가 바로 그 규칙이다.
       *
       * 규칙이 깨진 채로는 승인하지 않는다. 화면이 제출 버튼을 잠그고 있지만, 지금
       * 통과시켜 봐야 게시한 뒤 지급에서 똑같이 막힌다 — 되돌릴 수 없는 쪽에서 막힌다.
       * 이유 문장은 붙이지 않는다(리듀서는 읽는 언어를 모른다). 어느 규칙이 깨졌는지는
       * `checks` 가 그대로 들고 있고, 화면이 그걸 항목별로 보여준다.
       */
      const status: Submission["status"] = brandApprovesDraft(campaign)
        ? "draft_pending"
        : checks.some((c) => c.state === "fail")
          ? "draft_rejected"
          : "draft_approved";
      const submission: Submission = {
        id: nextSubmissionId(state.submissions),
        campaignId: campaign.id,
        influencerId: state.session,
        body: action.body,
        status,
        checks,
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
     * 광고주 승인이 걸린 광고는 통과한 초안(`draft_approved`)이 있어야 한다 — 승인받은
     * 내용과 다른 걸 올리고 받아가는 걸 막는다.
     *
     * ⚠️ **초안 없이 여기 닿는 길이 남아 있다.** 자동 검수 광고는 보통 초안을 거치지만
     * (`SUBMIT_DRAFT` 가 그 자리에서 `draft_approved` 로 넣는다), 그 단계를 건너뛰고
     * 주소만 들어오는 경우까지 막지는 않는다. 여기서 `draft_approved` 를 요구하면
     * 버튼을 눌러도 아무 일이 없는 화면이 된다 — 그때는 그 자리에서 접수 기록을 만든다.
     * 기다릴 승인이 있는지는 컨트랙트가 정한다 (`lib/core/review.ts`).
     */
    case "SUBMIT_POST": {
      if (!state.session) return state;
      const campaign = state.campaigns.find((c) => c.id === action.campaignId);
      const postTerm = campaign?.terms.find((t) => t.kind === "post");
      const needsReview = campaign ? brandApprovesDraft(campaign) : false;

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
                id: nextSubmissionId(state.submissions),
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

      /*
       * ⚠️ **체인 캠페인은 지급 트랜잭션이 있어야 정산한다.**
       *
       * 전에는 `observation.verified` 만 보고 `payTerm` 을 돌렸다. 그런데 `verified`
       * 는 "우리가 그 글을 관측해서 작성자까지 확인했다" 는 뜻이지 "돈이 나갔다" 가
       * 아니다. 서버가 지급을 거절한 경우(`platform_mismatch` · `rules_failed` ·
       * `no_brief` · `brief_mismatch` · `deleted` · `unverifiable` · `cap_reached` ·
       * `awaiting_approval` …)에도 `runPostSubmission` 은 접수 자체는 시키려고
       * `ok: true` 로 돌려주므로, 여기까지 그대로 내려와 **체인에서는 한 푼도 안
       * 나갔는데 잔고와 정산 내역이 늘었다.** 화면에는 오류 문구가 같이 떠서 더
       * 나빴다 — 실패했다면서 돈은 들어와 있는 상태다.
       *
       * 거절 상태를 하나씩 막는 대신 여기서 막는다. 새 거절 상태가 생겨도 새지 않는다.
       *
       * 예치되지 않은 로컬 캠페인(`onchainId == null`)은 애초에 체인에 돈이 없으므로
       * 종전대로 둔다 — 거기서 움직이는 건 전부 화면 안의 장부다.
       */
      if (campaign?.onchainId != null && !action.payTx) return posted;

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

    /** 대금을 받을 주소. 크리에이터가 연결한 실제 지갑이다 (lib/identity/creatorSession.ts) */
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
