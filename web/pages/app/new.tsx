import {useRouter} from "next/router";
import {useMemo, useState} from "react";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Field, Input, Select, Tag, TrustBadge, cx} from "@/components/ui";
import {GOALS, TERM_PRESETS, draftFromGoal, preset, presetToTerm} from "@/lib/demo/seed";
import {useApp, won} from "@/lib/demo/store";
import type {Campaign, Goal, TermKind} from "@/lib/demo/types";

const STEPS = ["목표", "제품·조건", "요청사항", "검토"];

function Steps({step}: {step: number}) {
  return (
    <ol className="mb-8 flex flex-wrap items-center gap-x-3 gap-y-2">
      {STEPS.map((label, i) => (
        <li key={label} className="flex items-center gap-3">
          <span
            className={cx(
              "flex items-center gap-2 text-[13px]",
              i === step ? "text-fg" : i < step ? "text-tide" : "text-dim",
            )}
          >
            <span
              className={cx(
                "grid size-5 place-items-center rounded-full text-[10px] font-bold",
                i < step ? "bg-tide text-ink" : i === step ? "border border-tide text-tide" : "border border-line",
              )}
            >
              {i < step ? "✓" : i + 1}
            </span>
            {label}
          </span>
          {i < STEPS.length - 1 ? <span className="h-px w-6 bg-line" /> : null}
        </li>
      ))}
    </ol>
  );
}

/* ─────────────────────────── 1. 목표 선택 ─────────────────────────── */

function GoalStep({onPick}: {onPick: (goal: Goal) => void}) {
  return (
    <>
      <p className="mb-6 text-[15px] text-muted">이번 캠페인으로 무엇을 이루고 싶으세요?</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {GOALS.map((goal) => (
          <button
            key={goal.id}
            onClick={() => onPick(goal)}
            className="rounded-xl border border-line bg-surface p-5 text-left transition-colors hover:border-tide/50"
          >
            <div className="text-[22px]">{goal.emoji}</div>
            <p className="mt-3 text-[15px] font-bold text-fg">{goal.title}</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{goal.desc}</p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {goal.termKinds.map((k) => (
                <span key={k} className="rounded-md bg-white/5 px-2 py-1 text-[11px] text-dim">
                  {preset(k).label}
                </span>
              ))}
            </div>
          </button>
        ))}
      </div>
      <p className="mt-6 text-[12px] text-dim">
        고르면 지급 항목·예산·요청사항이 미리 채워집니다. 다음 단계에서 전부 바꿀 수 있습니다.
      </p>
    </>
  );
}

/* ─────────────────────── 2. 제품 · 참여 조건 ─────────────────────── */

function BasicsStep({
  draft,
  setDraft,
}: {
  draft: Campaign;
  setDraft: (c: Campaign) => void;
}) {
  const {state} = useApp();
  const matching = useMemo(() => {
    const el = draft.eligibility;
    return state.influencers.filter(
      (i) => i.temp >= el.minTemp && i.followers >= el.minFollowers && i.categories.includes(el.category),
    );
  }, [draft.eligibility, state.influencers]);

  const setEl = (patch: Partial<Campaign["eligibility"]>) =>
    setDraft({...draft, eligibility: {...draft.eligibility, ...patch}});

  const toggle = (kind: TermKind) => {
    const has = draft.terms.some((t) => t.kind === kind);
    if (has) {
      setDraft({...draft, terms: draft.terms.filter((t) => t.kind !== kind)});
      return;
    }
    const p = preset(kind);
    setDraft({...draft, terms: [...draft.terms, presetToTerm(p, p.unitPrice * Math.min(p.maxUnits, 10))]});
  };

  return (
    <div className="space-y-5">
      <Card className="space-y-4 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="캠페인 이름" hint="인플루언서에게 보입니다">
            <Input
              value={draft.title}
              onChange={(e) => setDraft({...draft, title: e.target.value})}
              placeholder="예: 딥오션 세럼 글로벌 런칭"
              className="h-11"
            />
          </Field>
          <Field label="홍보할 제품">
            <Input
              value={draft.product}
              onChange={(e) => setDraft({...draft, product: e.target.value})}
              placeholder="예: 딥오션 세럼 30ml"
              className="h-11"
            />
          </Field>
          <Field label="할인코드 접두어" hint="인플루언서별로 다르게 발급됩니다">
            <Input
              value={draft.discountCode}
              onChange={(e) => setDraft({...draft, discountCode: e.target.value.toUpperCase()})}
              placeholder="MULGYEOL15"
              className="h-11"
            />
          </Field>
          <Field label="모집 기간" hint="일">
            <Input
              type="number"
              value={draft.deadlineDays}
              onChange={(e) => setDraft({...draft, deadlineDays: +e.target.value})}
              className="h-11"
            />
          </Field>
        </div>
      </Card>

      {/* 참여 조건 */}
      <Card className="p-6">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[15px] font-bold text-fg">누구를 부를까요</span>
          <Tag tone={matching.length > 0 ? "good" : "bad"}>지금 조건에 맞는 사람 {matching.length}명</Tag>
        </div>
        <p className="mb-5 text-[13px] text-muted">조건을 좁히면 아래 목록이 줄어듭니다.</p>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="평판 온도" hint="36.5°가 기본">
            <Input
              type="number"
              step="0.5"
              value={draft.eligibility.minTemp}
              onChange={(e) => setEl({minTemp: +e.target.value})}
              className="h-11"
            />
          </Field>
          <Field label="최소 팔로워">
            <Input
              type="number"
              step="1000"
              value={draft.eligibility.minFollowers}
              onChange={(e) => setEl({minFollowers: +e.target.value})}
              className="h-11"
            />
          </Field>
          <Field label="분야">
            <Select
              value={draft.eligibility.category}
              onChange={(e) => setEl({category: e.target.value})}
              className="h-11"
            >
              <option>뷰티</option>
              <option>스킨케어</option>
              <option>라이프스타일</option>
            </Select>
          </Field>
        </div>

        <div className="mt-5 space-y-2 border-t border-line pt-5">
          {state.influencers.map((i) => {
            const ok = matching.some((m) => m.id === i.id);
            return (
              <div
                key={i.id}
                className={cx(
                  "flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-opacity",
                  ok ? "border-tide/30 bg-tide/6" : "border-line opacity-40",
                )}
              >
                <span
                  className="grid size-8 shrink-0 place-items-center rounded-full text-[12px] font-bold text-ink"
                  style={{background: `hsl(${i.hue} 60% 62%)`}}
                >
                  {i.name[0]}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-fg">
                    {i.countryFlag} {i.handle}
                  </div>
                  <div className="text-[11px] text-dim">
                    {i.city} · 팔로워 {i.followers.toLocaleString()} · 완료 {i.completed}건
                  </div>
                </div>
                <span className={cx("tnum text-[13px] font-semibold", ok ? "text-tide" : "text-dim")}>
                  {i.temp.toFixed(1)}°
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 지급 항목 */}
      <Card className="p-6">
        <p className="text-[15px] font-bold text-fg">무엇에 얼마를 지급할까요</p>
        <p className="mt-1 mb-5 text-[13px] leading-relaxed text-muted">
          여기 적힌 조건이 충족돼야만 돈이 나갑니다. 미달분은 돌려받습니다.
        </p>

        <div className="space-y-3">
          {draft.terms.map((t) => (
            <div key={t.id} className="rounded-lg border border-line bg-ink/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold text-fg">{t.label}</span>
                    <TrustBadge trust={t.trust} />
                  </div>
                  <div className="mt-1 text-[11px] text-dim">
                    확인 방법: {t.source}
                    {t.retentionDays > 0 ? ` · ${t.retentionDays}일 유지 조건` : ""}
                  </div>
                </div>
                <button
                  onClick={() => toggle(t.kind)}
                  className="text-[12px] text-dim hover:text-alert"
                >
                  빼기
                </button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label={`${t.unitLabel}당 지급액`}>
                  <Input
                    type="number"
                    step="1000"
                    value={t.unitPrice}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        terms: draft.terms.map((x) =>
                          x.id === t.id ? {...x, unitPrice: +e.target.value} : x,
                        ),
                      })
                    }
                    className="tnum h-10"
                  />
                </Field>
                <Field label="이 항목 예산 한도">
                  <Input
                    type="number"
                    step="100000"
                    value={t.budget}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        terms: draft.terms.map((x) => (x.id === t.id ? {...x, budget: +e.target.value} : x)),
                      })
                    }
                    className="tnum h-10"
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>

        <details className="mt-4 group">
          <summary className="cursor-pointer list-none text-[13px] text-muted hover:text-tide">
            + 다른 지급 항목 추가
          </summary>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {TERM_PRESETS.filter((p) => !draft.terms.some((t) => t.kind === p.kind)).map((p) => (
              <button
                key={p.kind}
                onClick={() => toggle(p.kind)}
                className="rounded-lg border border-line bg-ink/40 p-3 text-left hover:border-tide/40"
              >
                <div className="text-[13px] font-semibold text-fg">{p.label}</div>
                <div className="mt-1 text-[11px] leading-relaxed text-dim">{p.desc}</div>
              </button>
            ))}
          </div>
        </details>
      </Card>
    </div>
  );
}

/* ─────────────────────────── 3. 요청사항 ─────────────────────────── */

const RULE_LABEL = {must: "꼭 넣어주세요", forbid: "쓰면 안 돼요", tone: "이런 톤으로", retain: "유지해주세요"};

function BriefStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  return (
    <Card className="p-6">
      <p className="text-[15px] font-bold text-fg">인플루언서에게 요청할 내용</p>
      <p className="mt-1 mb-5 text-[13px] leading-relaxed text-muted">
        이 요청사항은 <strong className="text-fg">잠깁니다.</strong> 나중에 조건을 바꿔서 지급을 거부할 수
        없습니다. 인플루언서는 올리기 전에 미리 검토받을 수 있습니다.
      </p>

      <div className="space-y-2">
        {draft.rules.map((rule) => (
          <div key={rule.id} className="flex items-start gap-3 rounded-lg border border-line bg-ink/40 p-3">
            <Tag tone={rule.kind === "forbid" ? "bad" : rule.kind === "must" ? "good" : "neutral"}>
              {RULE_LABEL[rule.kind]}
            </Tag>
            <input
              value={rule.text}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  rules: draft.rules.map((r) => (r.id === rule.id ? {...r, text: e.target.value} : r)),
                })
              }
              className="min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none"
            />
            <button
              onClick={() => setDraft({...draft, rules: draft.rules.filter((r) => r.id !== rule.id)})}
              className="shrink-0 text-[12px] text-dim hover:text-alert"
            >
              삭제
            </button>
          </div>
        ))}
      </div>

      <Button
        variant="outline"
        size="sm"
        className="mt-3"
        onClick={() =>
          setDraft({
            ...draft,
            rules: [...draft.rules, {id: `r${Date.now()}`, kind: "must", text: ""}],
          })
        }
      >
        + 요청사항 추가
      </Button>
    </Card>
  );
}

/* ─────────────────────────── 4. 검토 ─────────────────────────── */

function ReviewStep({draft}: {draft: Campaign}) {
  const total = draft.terms.reduce((s, t) => s + t.budget, 0);
  return (
    <div className="space-y-4">
      <Card className="p-6">
        <div className="text-[13px] text-dim">{draft.brand}</div>
        <div className="text-[19px] font-bold text-fg">{draft.title || "제목 없음"}</div>
        <div className="mt-1 text-[13px] text-muted">{draft.product}</div>

        <dl className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
          {[
            ["참여 조건", `${draft.eligibility.minTemp}° 이상 · 팔로워 ${draft.eligibility.minFollowers.toLocaleString()}+ · ${draft.eligibility.category}`],
            ["모집 기간", `${draft.deadlineDays}일`],
            ["할인코드", draft.discountCode || "미설정"],
            ["요청사항", `${draft.rules.length}개 (잠김)`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[12px] text-dim">{k}</dt>
              <dd className="mt-0.5 text-[13px] text-fg">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-3 text-[13px] font-semibold text-fg">지급 항목</div>
        {draft.terms.map((t) => (
          <div key={t.id} className="flex items-center justify-between gap-4 border-b border-line px-5 py-3 last:border-0">
            <div>
              <div className="text-[13px] text-fg">{t.label}</div>
              <div className="text-[11px] text-dim">
                {won(t.unitPrice)} / {t.unitLabel} · {t.source}
              </div>
            </div>
            <div className="tnum text-[14px] font-semibold text-fg">{won(t.budget)}</div>
          </div>
        ))}
        <div className="flex items-center justify-between bg-surface-2 px-5 py-4">
          <span className="text-[13px] font-semibold text-fg">예치할 금액</span>
          <span className="tnum text-[22px] font-bold text-tide">{won(total)}</span>
        </div>
      </Card>

      <p className="text-[12px] leading-relaxed text-dim">
        다음 화면에서 예치합니다. 예치 전까지 비용이 청구되지 않고, 성과 미달분은 모집 기간이 끝나면
        돌려받습니다.
      </p>
    </div>
  );
}

/* ─────────────────────────────── 페이지 ─────────────────────────────── */

export default function NewCampaignPage() {
  const {state, dispatch} = useApp();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Campaign | null>(null);

  const pickGoal = (goal: Goal) => {
    setDraft(draftFromGoal(goal, state.brand?.brandName ?? "브랜드"));
    setStep(1);
  };

  const save = () => {
    if (!draft) return;
    dispatch({type: "CREATE_CAMPAIGN", campaign: {...draft, status: "funding"}});
    void router.push(`/app/c/${draft.id}/fund`);
  };

  const canNext = step === 1 ? !!draft?.title.trim() && draft.terms.length > 0 : true;

  return (
    <AppShell title="새 캠페인" back={{href: "/app", label: "캠페인 목록"}}>
      <Steps step={step} />

      {step === 0 || !draft ? <GoalStep onPick={pickGoal} /> : null}
      {step === 1 && draft ? <BasicsStep draft={draft} setDraft={setDraft} /> : null}
      {step === 2 && draft ? <BriefStep draft={draft} setDraft={setDraft} /> : null}
      {step === 3 && draft ? <ReviewStep draft={draft} /> : null}

      {draft && step > 0 ? (
        <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-6">
          <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
            이전
          </Button>
          {step < 3 ? (
            <Button onClick={() => setStep((s) => s + 1)} disabled={!canNext}>
              다음
            </Button>
          ) : (
            <Button size="lg" onClick={save}>
              예치하러 가기
            </Button>
          )}
        </div>
      ) : null}
    </AppShell>
  );
}
