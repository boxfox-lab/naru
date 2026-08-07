import {useRouter} from "next/router";
import {useCallback, useEffect, useState} from "react";
import AppShell from "@/components/app/AppShell";
import {Button} from "@/components/ui";
import {StepNav} from "@/components/app/newCampaign/Chrome";
import {LAST, STEPS, stepIndex, type Slug} from "@/components/app/newCampaign/steps";
import GoalStep from "@/components/app/newCampaign/GoalStep";
import BasicsStep from "@/components/app/newCampaign/BasicsStep";
import TargetStep from "@/components/app/newCampaign/TargetStep";
import PayStep from "@/components/app/newCampaign/PayStep";
import KpiStep from "@/components/app/newCampaign/KpiStep";
import BriefStep from "@/components/app/newCampaign/BriefStep";
import ReviewStep from "@/components/app/newCampaign/ReviewStep";
import {draftFromGoal} from "@/lib/core/presets";
import {findToken} from "@/lib/core/tokens";
import {useApp} from "@/lib/core/store";
import type {Campaign, Goal} from "@/lib/core/types";
import {useT} from "@/lib/i18n";

/**
 * 캠페인 만들기 — 일곱 단계.
 *
 * 이 파일에는 **라우팅과 초안 관리만** 남긴다. 단계 화면은
 * `components/app/newCampaign/` 에 하나씩 있다. 전에는 일곱 개가 여기 다 있어서
 * 1,056줄이었고, 한 단계를 고치려면 나머지 여섯을 스크롤로 지나야 했다.
 */

/* ─────────────────────────────── 페이지 ─────────────────────────────── */

export default function NewCampaignPage() {
  const t = useT();
  const N = t.app.newCampaign;
  const {state, dispatch, ready} = useApp();
  const router = useRouter();
  /** 초안은 저장소에 있다. 이 화면을 떠났다 와도, 새로고침해도 남는다 */
  const draft = state.draft;
  const step = stepIndex(router.query.step);
  /** 저장하고 예치로 넘어갈 캠페인. 이동은 아래 effect가 맡는다 */
  const [going, setGoing] = useState<string | null>(null);
  /** 이 위저드가 만들어 낸 캠페인이 아직 목록에 있는가 (표본 리셋이면 없다) */
  const justMade = state.campaigns.some((c) => c.id === state.lastCreatedId);

  const setDraft = useCallback(
    (next: Campaign) => dispatch({type: "SET_DRAFT", draft: next}),
    [dispatch],
  );

  /** 앞으로도 뒤로도 push로 옮긴다. 그래야 브라우저 뒤로가기가 지나온 단계를 되짚는다 */
  const goStep = useCallback(
    (i: number) => {
      void router.push(
        {pathname: "/app/new", query: {step: STEPS[i].slug}},
        undefined,
        {shallow: true},
      );
    },
    [router],
  );

  /*
   * 주소를 상태에 맞춘다.
   *
   * 초안 없이 뒷 단계 주소로 들어오면 빈 화면이 뜬다 — 남이 보낸 링크나
   * 표본 리셋 직후가 그렇다. 목표 고르기로 되돌린다.
   * 반대로 초안이 있는데 주소에 단계가 없으면(목록에서 "새 캠페인"을 다시 누른 경우)
   * 목표 화면으로 보내지 않는다. 거기서 목표를 다시 고르면 쓰던 게 날아간다.
   */
  useEffect(() => {
    if (!ready || !router.isReady || going) return;
    const slug = router.query.step;
    const known = STEPS.some((s) => s.slug === slug);

    /*
     * 방금 만든 캠페인이 있으면 목록으로 보낸다.
     *
     * 예치 화면에서 뒤로 오면 여기다. 초안은 캠페인이 되면서 지워졌으니 위저드는
     * 비어 있고, 목표 고르기로 되돌리면 쓰던 게 날아간 것처럼 보인다. 실제로는
     * 목록에 "예치 대기"로 서 있다 — 거기로 보내면 예치를 이어서 할 수 있다.
     */
    if (known && !draft && slug !== "goal" && justMade) {
      void router.replace("/app");
      return;
    }

    const want = !known ? (draft ? "basics" : "goal") : !draft && slug !== "goal" ? "goal" : null;
    if (want) {
      void router.replace({pathname: "/app/new", query: {step: want}}, undefined, {shallow: true});
    }
  }, [ready, router, draft, going, justMade]);

  /*
   * 같은 목표를 다시 고르면 쓰던 초안을 유지한다.
   * 목표 단계로 되돌아가 확인만 하고 나오는 경우가 있는데, 매번 새로 만들면
   * 조건·브리프가 통째로 초기화된다.
   */
  const pickGoal = (goal: Goal) => {
    if (!draft || draft.goalId !== goal.id) {
      setDraft(
        draftFromGoal(
          goal,
          state.brand?.brandName ?? N.defaultBrandName,
          goal.segment === "web3" ? N.brief.defaultRules.web3 : N.brief.defaultRules.base,
        ),
      );
    }
    goStep(1);
  };

  /*
   * 검토 단계에 오면 예치 화면을 미리 받아 둔다.
   * 예치 화면은 viem을 끌어와서 청크가 무겁다. 누른 다음에 받기 시작하면
   * 그 사이 아무 일도 안 일어나는 것처럼 보인다.
   */
  useEffect(() => {
    if (step === LAST && draft) void router.prefetch(`/app/c/${draft.id}/fund`);
  }, [step, draft, router]);

  /*
   * 저장과 이동을 같은 틱에 하지 않는다.
   * dispatch 직후엔 캠페인이 아직 상태에 없어서, 예치 화면이 "없는 캠페인"으로
   * 한 번 렌더된다. 상태에 들어온 걸 확인하고 나서 옮긴다.
   *
   * 초안은 캠페인이 된 걸 확인한 다음에 지운다. 먼저 지우면 위 effect가
   * "초안 없는 검토 단계"로 보고 목표 화면으로 되돌린다.
   */
  useEffect(() => {
    if (!going) return;
    if (!state.campaigns.some((c) => c.id === going)) return;
    dispatch({type: "CLEAR_DRAFT"});
    void router.push(`/app/c/${going}/fund`);
  }, [going, state.campaigns, router, dispatch]);

  const save = () => {
    if (!draft) return;
    dispatch({type: "CREATE_CAMPAIGN", campaign: {...draft, status: "funding"}});
    setGoing(draft.id);
  };

  const slug: Slug = STEPS[step].slug;

  /*
   * 단계마다 못 넘어가는 조건이 따로 있다.
   * 한 화면에 다 있을 때는 마지막에 한 번 막으면 됐지만, 쪼갠 뒤로는
   * 빠뜨린 채로 서너 단계를 더 가다가 검토에서 되돌아오게 된다.
   * 막는 이유는 각 단계 화면에 붉은 글씨로 같이 적혀 있다.
   */
  const canNext = !draft
    ? true
    : slug === "basics"
      ? !!draft.title.trim()
      : slug === "target"
        ? // 지명 모집인데 아무도 안 골랐으면 아무에게도 안 보이는 캠페인이 된다
          draft.access !== "allowlist" || draft.allowlist.length > 0
        : slug === "pay"
          ? !!draft.token.trim() && (!!findToken(draft.token) || draft.tokenRate > 0)
          : slug === "kpi"
            ? draft.terms.length > 0
            : true;

  return (
    <AppShell title={N.title} back={{href: "/app", label: N.backToList}}>
      <div className="grid gap-6 md:grid-cols-[168px_minmax(0,1fr)] md:gap-10">
        <StepNav step={step} onJump={goStep} />

        <div className="min-w-0">
          {slug === "goal" || !draft ? <GoalStep onPick={pickGoal} /> : null}
          {slug === "basics" && draft ? <BasicsStep draft={draft} setDraft={setDraft} /> : null}
          {slug === "target" && draft ? <TargetStep draft={draft} setDraft={setDraft} /> : null}
          {slug === "pay" && draft ? <PayStep draft={draft} setDraft={setDraft} /> : null}
          {slug === "kpi" && draft ? <KpiStep draft={draft} setDraft={setDraft} /> : null}
          {slug === "brief" && draft ? <BriefStep draft={draft} setDraft={setDraft} /> : null}
          {slug === "review" && draft ? <ReviewStep draft={draft} /> : null}

          {draft && step > 0 ? (
            <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-6">
              <Button variant="ghost" onClick={() => goStep(step - 1)}>
                {N.prev}
              </Button>
              {step < LAST ? (
                /* 왼쪽 단계 목록이 좁은 화면에서는 접힌다. 어디까지 왔는지 버튼에도 적는다 */
                <Button onClick={() => goStep(step + 1)} disabled={!canNext}>
                  {N.next(step + 2, LAST + 1, N.steps[STEPS[step + 1].slug])}
                </Button>
              ) : (
                <Button size="lg" onClick={save}>
                  {N.deposit}
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
