import {useRouter} from "next/router";
import {useCallback, useEffect, useMemo, useState, type ReactNode} from "react";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Field, Input, Select, Tag, Textarea, TrustBadge, cx} from "@/components/ui";
import {
  CATEGORIES,
  GOALS,
  SEGMENT_LABEL,
  TERM_PRESETS,
  draftFromGoal,
  preset,
  presetToTerm,
  unitCap,
} from "@/lib/core/seed";
import {CHAIN_ENABLED, tokenTarget} from "@/lib/chain";
import {computeBriefHash, shortBrief} from "@/lib/core/brief";
import {RULE_LABEL, RULE_TONE} from "@/lib/core/labels";
import {PAY_TOKENS, findToken, formatUnits, isVolatile, resolveToken} from "@/lib/core/tokens";
import {useApp, won} from "@/lib/core/store";
import type {Access, Campaign, Goal, Influencer, Term, TermKind} from "@/lib/core/types";

/**
 * 단계는 주소에 있다.
 *
 * `useState`로 들고 있으면 주소가 `/app/new`에서 멈춰 있어서, 뒤로가기가
 * 단계를 되돌리는 게 아니라 페이지를 통째로 떠난다. 작성하던 게 다 사라진다.
 * 슬러그를 쓰는 건 `?step=2`보다 읽히기도 하고, 나중에 단계 순서를 바꿔도
 * 남이 열어 둔 주소가 엉뚱한 화면을 가리키지 않기 때문이다.
 */
const STEPS = [
  {slug: "goal", label: "목표"},
  {slug: "basics", label: "캠페인 정보"},
  {slug: "target", label: "타겟"},
  {slug: "pay", label: "정산 수단"},
  {slug: "kpi", label: "KPI"},
  {slug: "brief", label: "브리프"},
  {slug: "review", label: "검토"},
] as const;

type Slug = (typeof STEPS)[number]["slug"];

const LAST = STEPS.length - 1;

/** 주소의 step 값 → 단계 번호. 모르는 값이면 처음으로 */
function stepIndex(slug: unknown): number {
  const i = STEPS.findIndex((s) => s.slug === slug);
  return i < 0 ? 0 : i;
}

/**
 * 단계 표시.
 *
 * 가로로 두면 스크롤하는 순간 사라져서, 긴 폼 중간에 "지금 어디냐"를 잃는다.
 * 왼쪽에 붙여 두면 항상 보이고 세로 공간도 돌려받는다.
 */
function Steps({step, onJump}: {step: number; onJump: (i: number) => void}) {
  return (
    <nav className="md:sticky md:top-20">
      <ol className="flex gap-x-4 gap-y-2 overflow-x-auto md:block md:space-y-1 md:overflow-visible">
        {STEPS.map(({slug, label}, i) => {
          const done = i < step;
          const now = i === step;
          return (
            <li key={slug} className="shrink-0">
              <button
                type="button"
                /* 지나온 단계로만 돌아간다. 앞질러 가면 빈 값으로 다음 화면이 뜬다 */
                disabled={!done}
                onClick={() => onJump(i)}
                className={cx(
                  "flex w-full items-center gap-2.5 rounded-lg py-2 text-left text-[13px] transition-colors md:px-3",
                  now && "md:bg-fg/5 font-semibold text-fg",
                  done && "text-tide hover:md:bg-fg/5",
                  !now && !done && "text-dim",
                  done ? "cursor-pointer" : "cursor-default",
                )}
              >
                <span
                  className={cx(
                    "grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold",
                    done
                      ? "bg-tide text-ink"
                      : now
                        ? "border border-tide text-tide"
                        : "border border-line",
                  )}
                >
                  {done ? "✓" : i + 1}
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * 단계 머리말.
 *
 * 한 단계가 한 가지만 물어보게 쪼갠 뒤로는, 카드 제목이 곧 화면 제목이 됐다.
 * 둘을 겹쳐 두면 같은 말이 두 번 보인다. 제목은 카드 밖으로 꺼내고
 * 지금 값(노출 인원·예치 예정액)은 그 줄 오른쪽에 붙인다.
 */
function Head({title, guide, meter}: {title: string; guide: ReactNode; meter?: ReactNode}) {
  return (
    <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
      <div className="min-w-0">
        <h2 className="text-[17px] font-bold text-fg">{title}</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">{guide}</p>
      </div>
      {meter}
    </div>
  );
}

/* ─────────────────────────── 1. 목표 선택 ─────────────────────────── */

function GoalStep({onPick}: {onPick: (goal: Goal) => void}) {
  return (
    <>
      <Head
        title="목표"
        guide="목표만 고르시면 KPI가 자동으로 채워집니다. 단가와 예산은 다음 단계에서 정합니다."
      />

      {(["web3", "commerce"] as const).map((seg) => (
        <section key={seg} className="mb-7 last:mb-0">
          <h2 className="mb-2.5 text-[12px] font-semibold text-dim">{SEGMENT_LABEL[seg]}</h2>
          <div className="space-y-2.5">
        {GOALS.filter((g) => g.segment === seg).map((goal) => (
          <button
            key={goal.id}
            onClick={() => onPick(goal)}
            className="group block w-full rounded-xl border border-line bg-surface p-5 text-left transition-colors hover:border-tide/50"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-[16px] font-bold text-fg">{goal.title}</span>
                  <span className="text-[11px] text-dim">{goal.forWhom}</span>
                  {goal.popular ? <Tag tone="good">많이 선택</Tag> : null}
                </div>
                <p className="mt-1.5 text-[13px] text-muted">{goal.desc}</p>
              </div>
              {/* 눌리는 줄이라는 표시. 한국 서비스 목록은 화살표가 관습이다 */}
              <span
                className="mt-1 shrink-0 text-[15px] text-dim transition-transform group-hover:translate-x-0.5 group-hover:text-tide"
                aria-hidden
              >
                ›
              </span>
            </div>

            {/* 이 목표가 조립하는 KPI와 각각의 검증 방법 */}
            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-line-soft pt-3.5">
              {goal.termKinds.map((kind) => {
                const p = preset(kind);
                return (
                  <div key={kind} className="flex items-baseline gap-2">
                    <dt className="text-[12px] font-medium text-fg">{p.label}</dt>
                    <dd className="text-[11px] text-dim">{p.source}</dd>
                  </div>
                );
              })}
            </dl>
          </button>
        ))}
          </div>
        </section>
      ))}
    </>
  );
}

/* ─────────────────────────── 2. 캠페인 정보 ─────────────────────────── */

function BasicsStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  return (
    <>
      <Head
        title="캠페인 정보"
        guide="크리에이터가 참여를 결정할 때 읽는 내용입니다. 자세히 적을수록 규칙만 보고 쓴 글보다 기획 의도에 맞는 원고가 올라옵니다."
      />

      {/*
        광고주 소개와 캠페인 설명을 따로 받는다.

        한 칸에 섞어 받으면 크리에이터 화면에서도 섞여 나온다 — 회사가 뭐 하는
        곳인지와 이번 광고로 뭘 하려는지는 다른 이야기라, 따로 받아야 따로 보여줄 수
        있다 (`/me/c/[id]`의 `BrandCard` · `CampaignAboutCard`).

        ⚠️ 소개는 캠페인마다 다시 적게 된다. 어테스테이션이 캠페인 단위라 그렇다.
      */}
      <Card className="p-6">
        <div className="text-[13px] font-semibold text-fg">광고주 소개</div>
        <p className="mt-1 text-[12px] text-dim">
          회사 소개입니다. 캠페인이 아니라 브랜드 이야기로 따로 보입니다.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="브랜드 한 줄 소개" hint="크리에이터 목록에 대표 문구로 노출됩니다">
              <Input
                value={draft.about ?? ""}
                onChange={(e) => setDraft({...draft, about: e.target.value})}
                placeholder="예: 민감성 피부용 스킨케어를 만드는 브랜드예요"
                className="h-11"
              />
            </Field>
          </div>
          <Field label="홈페이지 · 스토어" hint="선택 · 크리에이터가 제품을 둘러볼 링크">
            <Input
              value={draft.site ?? ""}
              onChange={(e) => setDraft({...draft, site: e.target.value})}
              placeholder="naru.compounding.co.kr"
              className="h-11"
              inputMode="url"
            />
          </Field>
        </div>
      </Card>

      <Card className="mt-4 p-6">
        <div className="text-[13px] font-semibold text-fg">캠페인 상세</div>
        <p className="mt-1 text-[12px] text-dim">이번 광고에만 해당하는 내용입니다.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {/* 필수 표시와 문제 안내를 이 칸에 붙인다. 폼 맨 아래에 있던 것을 옮겼다 */}
          <Field
            label="캠페인 이름"
            hint="크리에이터에게 노출"
            required
            error={draft.title.trim() ? null : "필수 항목입니다. 캠페인 이름을 입력해주세요."}
          >
            <Input
              value={draft.title}
              onChange={(e) => setDraft({...draft, title: e.target.value})}
              placeholder="예: 딥오션 세럼 글로벌 런칭"
              className="h-11"
            />
          </Field>
          <Field label="홍보 제품 · 서비스명">
            <Input
              value={draft.product}
              onChange={(e) => setDraft({...draft, product: e.target.value})}
              placeholder="예: 딥오션 세럼 30ml"
              className="h-11"
            />
          </Field>

          {/*
            배경 두 칸.

            규칙만 주면 규칙은 맞는데 원하지 않은 글이 올라온다 — 크리에이터가
            "이걸 왜 하는지"를 모른 채로 쓰기 때문이다.

            ⚠️ 판정 기준이 아니라고 힌트에 밝힌다. 여기 적은 걸 지켜야 대금이
            나가는 것처럼 읽히면, 지킬 수 없는 것을 지키라는 광고가 된다.
            대금은 다음 단계의 요청사항으로만 판정된다.

            길이를 400자로 막는다. 이 글은 온체인 어테스테이션 calldata로 나가서
            길이가 곧 가스다.
          */}
          <div className="sm:col-span-2">
            <Field label="캠페인 목적 · 배경" hint="선택 · 판정 기준이 아니라 배경 설명입니다">
              <Textarea
                rows={3}
                maxLength={400}
                value={draft.why ?? ""}
                onChange={(e) => setDraft({...draft, why: e.target.value})}
                placeholder={"예: 이번에 처음 해외로 나가는 제품이에요. 판매보다 먼저,\n민감성 피부에도 쓸 수 있다는 걸 실제 후기로 알리고 싶어요."}
                className="text-[13px]"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="선호하는 크리에이터 유형" hint="선택 · 자격 조건이 아니라 참고 사항입니다">
              <Textarea
                rows={3}
                maxLength={400}
                value={draft.wanted ?? ""}
                onChange={(e) => setDraft({...draft, wanted: e.target.value})}
                placeholder={"예: 화장품 리뷰를 꾸준히 올리시는 분이면 좋겠어요.\n짧은 광고 문구보다 2주쯤 써 보고 쓴 후기를 원해요."}
                className="text-[13px]"
              />
            </Field>
          </div>

          <Field label="대표 할인코드" hint="크리에이터별 코드가 자동 생성됩니다">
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
          <Field label="모집 인원" hint="명">
            <Input
              type="number"
              min={1}
              value={draft.seats}
              onChange={(e) => setDraft({...draft, seats: Math.max(1, +e.target.value)})}
              className="tnum h-11"
            />
          </Field>
        </div>
      </Card>

      {/* 안내는 해당 칸 밑으로 옮겼다 — 폼 끝까지 내려와야 알던 것을 그 자리에서 본다 */}
    </>
  );
}

/* ─────────────────────────── 3. 타겟 크리에이터 ─────────────────────────── */

const ACCESS_ORDER: Access[] = ["open", "reputation", "allowlist"];

const ACCESS: Record<Access, {label: string; desc: string}> = {
  open: {label: "전체 공개", desc: "자격 조건 없이 모두에게 공개"},
  reputation: {label: "조건 타게팅", desc: "평판 온도 · 팔로워 · 분야로 필터"},
  /* `초대 발송`으로 쓰지 않는다. 알림을 보내는 게 아니라 목록에서 가리는 것이다 */
  allowlist: {label: "직접 지명", desc: "지정한 크리에이터에게만 노출"},
};

/** 미리 보여줄 최대 인원. 목록은 확인용이지 열람용이 아니다 */
const PREVIEW = 5;

function Avatar({inf, size = 28}: {inf: Influencer; size?: number}) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full text-[11px] font-bold text-ink"
      style={{background: `hsl(${inf.hue} 60% 62%)`, width: size, height: size}}
    >
      {inf.name[0]}
    </span>
  );
}

/** 규모를 한 줄로 보여준다. 수천 명이어도 폭이 늘지 않는다 */
function Faces({people}: {people: Influencer[]}) {
  const shown = people.slice(0, 5);
  const rest = people.length - shown.length;
  return (
    <div className="flex items-center">
      {shown.map((i, n) => (
        <span key={i.id} className={cx("rounded-full ring-2 ring-surface", n > 0 && "-ml-2")}>
          <Avatar inf={i} />
        </span>
      ))}
      {rest > 0 ? (
        <span className="tnum -ml-2 grid size-7 place-items-center rounded-full bg-fg/8 text-[10px] font-bold text-muted ring-2 ring-surface">
          +{rest > 99 ? "99" : rest}
        </span>
      ) : null}
    </div>
  );
}

function Row({inf, onPick}: {inf: Influencer; onPick?: () => void}) {
  const body = (
    <>
      <Avatar inf={inf} size={32} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-fg">
          {inf.countryFlag} {inf.handle}
        </span>
        <span className="block truncate text-[11px] text-dim">
          {inf.city} · 팔로워 {inf.followers.toLocaleString()} · {inf.categories.join("·")}
        </span>
      </span>
      <span className="tnum shrink-0 text-[13px] font-semibold text-tide">
        {inf.temp.toFixed(1)}°
      </span>
    </>
  );
  const cls = "flex w-full items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-left";
  return onPick ? (
    <li>
      <button onClick={onPick} className={cx(cls, "transition-colors hover:border-tide/50 hover:bg-tide/5")}>
        {body}
      </button>
    </li>
  ) : (
    <li className={cls}>{body}</li>
  );
}

function TargetStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  const {state} = useApp();
  const matching = useMemo(() => {
    const el = draft.eligibility;
    return state.influencers.filter(
      (i) => i.temp >= el.minTemp && i.followers >= el.minFollowers && i.categories.includes(el.category),
    );
  }, [draft.eligibility, state.influencers]);

  /** 이 캠페인이 실제로 도달하는 인원 */
  const reach =
    draft.access === "open"
      ? state.influencers.length
      : draft.access === "allowlist"
        ? draft.allowlist.length
        : matching.length;

  /**
   * 대상자와 비대상자를 나눠 둔다.
   * 조건에 안 맞는 사람까지 흐리게 다 깔면, "2명 노출"이라면서 20줄이 보인다.
   * 지명 모드에서는 전원이 후보이므로 나누지 않는다.
   */
  const isTarget = (id: string) =>
    draft.access === "open"
      ? true
      : draft.access === "allowlist"
        ? draft.allowlist.includes(id)
        : matching.some((m) => m.id === id);

  const [q, setQ] = useState("");
  const targets = state.influencers.filter((i) => isTarget(i.id));
  const picked = state.influencers.filter((i) => draft.allowlist.includes(i.id));

  /** 지명 모드 검색. 이미 고른 사람은 결과에서 뺀다 */
  const found = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    return state.influencers.filter(
      (i) =>
        !draft.allowlist.includes(i.id) &&
        (i.handle.toLowerCase().includes(k) ||
          i.name.toLowerCase().includes(k) ||
          i.city.includes(k) ||
          i.categories.some((c) => c.toLowerCase().includes(k))),
    );
  }, [q, state.influencers, draft.allowlist]);

  const others = draft.access === "allowlist" ? [] : state.influencers.filter((i) => !isTarget(i.id));

  const setEl = (patch: Partial<Campaign["eligibility"]>) =>
    setDraft({...draft, eligibility: {...draft.eligibility, ...patch}});

  const togglePick = (id: string) =>
    setDraft({
      ...draft,
      allowlist: draft.allowlist.includes(id)
        ? draft.allowlist.filter((x) => x !== id)
        : [...draft.allowlist, id],
    });

  return (
    <>
      <Head
        title="타겟 크리에이터"
        guide="참여할 수 있는 크리에이터의 자격 조건을 정합니다. 조건을 바꾸면 아래 대상자 목록이 바로 따라 바뀝니다."
        /* `매칭`으로 쓰지 않는다. 우리가 짝지어 주는 게 아니라 조건을 통과한 사람 수다 */
        meter={<Tag tone={reach > 0 ? "good" : "bad"}>조건 충족 {reach}명</Tag>}
      />

      <Card className="p-6">
        {/* 모집 방식 */}
        <div className="grid gap-2 sm:grid-cols-3">
          {ACCESS_ORDER.map((mode) => {
            const on = draft.access === mode;
            return (
              <button
                key={mode}
                onClick={() => setDraft({...draft, access: mode})}
                className={cx(
                  "rounded-xl border p-4 text-left transition-colors",
                  on ? "border-tide bg-tide/6" : "border-line bg-surface hover:border-tide/40",
                )}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cx(
                      "grid size-4 shrink-0 place-items-center rounded-full border",
                      on ? "border-tide bg-tide" : "border-line",
                    )}
                  >
                    {on ? <span className="size-1.5 rounded-full bg-ink" /> : null}
                  </span>
                  <span className={cx("text-[13px] font-semibold", on ? "text-tide" : "text-fg")}>
                    {ACCESS[mode].label}
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-dim">{ACCESS[mode].desc}</p>
              </button>
            );
          })}
        </div>

        {/* 조건 — reputation일 때만 */}
        {draft.access === "reputation" ? (
          <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
            {/* `기본 36.5°`가 무엇의 기본인지 없었다. 아무 기록 없는 사람의 출발점이다 */}
            <Field label="최소 평판 온도" hint="시작값 36.5°">
              <Input
                type="number"
                step="0.5"
                value={draft.eligibility.minTemp}
                onChange={(e) => setEl({minTemp: +e.target.value})}
                className="h-11"
              />
            </Field>
            <Field label="최소 팔로워 수">
              <Input
                type="number"
                step="1000"
                value={draft.eligibility.minFollowers}
                onChange={(e) => setEl({minFollowers: +e.target.value})}
                className="h-11"
              />
            </Field>
            <Field label="활동 분야">
              <Select
                value={draft.eligibility.category}
                onChange={(e) => setEl({category: e.target.value})}
                className="h-11"
              >
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}

        {/* 아무도 고르지 않는 모드다. 목록을 펼칠 이유가 없다 — 규모만 보여준다 */}
        {draft.access === "open" ? (
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-line pt-5">
            <Faces people={state.influencers} />
            <p className="text-[13px] text-muted">
              등록된 <strong className="text-fg">{state.influencers.length}명</strong> 전원에게
              보입니다. <strong className="text-fg">{draft.seats}명</strong> 선착순으로 마감됩니다.
            </p>
          </div>
        ) : null}

        {/* 필터가 먹는지 확인하는 자리다. 전부 열람할 자리가 아니다 */}
        {draft.access === "reputation" ? (
          <div className="mt-5 border-t border-line pt-5">
            {targets.length === 0 ? (
              <p className="text-[13px] text-alert">
                조건에 맞는 사람이 없습니다. 온도나 팔로워 기준을 낮춰 보세요.
              </p>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <Faces people={targets} />
                  {/*
                    `조건에 맞는 3명 중 20명 선착순`은 3명에서 20명을 뽑는다는 말이 된다.
                    둘은 서로 다른 수다 — 지금 조건을 통과한 사람 수와, 이 캠페인이
                    받을 정원. 접속사로 잇지 않고 끊어 적는다.
                  */}
                  <p className="text-[13px] text-muted">
                    조건 충족 <strong className="text-fg">{targets.length}명</strong>
                    <span className="text-dim"> · 선착순 </span>
                    <strong className="text-fg">{draft.seats}명</strong>
                    <span className="text-dim"> 모집</span>
                    {others.length > 0 ? (
                      <span className="text-dim"> · {others.length}명은 조건 미달</span>
                    ) : null}
                  </p>
                </div>
                <ul className="space-y-1.5">
                  {targets.slice(0, PREVIEW).map((i) => (
                    <Row key={i.id} inf={i} />
                  ))}
                </ul>
                {targets.length > PREVIEW ? (
                  <p className="mt-2.5 text-[12px] text-dim">
                    외 {targets.length - PREVIEW}명. 조건을 좁히면 줄어듭니다.
                  </p>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {/* 여기만 실제로 사람을 고른다. 목록이 아니라 검색이어야 한다 */}
        {draft.access === "allowlist" ? (
          <div className="mt-5 border-t border-line pt-5">
            {picked.length > 0 ? (
              <ul className="mb-3 flex flex-wrap gap-1.5">
                {picked.map((i) => (
                  <li key={i.id}>
                    <button
                      onClick={() => togglePick(i.id)}
                      className="flex items-center gap-1.5 rounded-full border border-tide/30 bg-tide/8 py-1 pr-2 pl-2.5 text-[12px] text-tide transition-colors hover:border-alert/40 hover:bg-alert/8 hover:text-alert"
                    >
                      {i.countryFlag} {i.handle}
                      <span className="text-[13px] leading-none">×</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="핸들 · 이름 · 분야로 검색"
              className="h-11"
            />

            {q.trim() ? (
              found.length === 0 ? (
                <p className="mt-3 text-[13px] text-dim">검색 결과가 없습니다.</p>
              ) : (
                <>
                  <ul className="mt-3 space-y-1.5">
                    {found.slice(0, PREVIEW).map((i) => (
                      <Row key={i.id} inf={i} onPick={() => togglePick(i.id)} />
                    ))}
                  </ul>
                  {found.length > PREVIEW ? (
                    <p className="mt-2.5 text-[12px] text-dim">
                      외 {found.length - PREVIEW}명. 검색어를 좁혀 보세요.
                    </p>
                  ) : null}
                </>
              )
            ) : (
              <p className="mt-3 text-[13px] text-dim">
                부를 사람을 검색해서 고르세요. 고른 사람에게만 보입니다.
              </p>
            )}

            {picked.length === 0 ? (
              <p className="mt-3 text-[12px] text-alert">한 명 이상 골라주세요.</p>
            ) : null}
          </div>
        ) : null}
      </Card>
    </>
  );
}

/* ─────────────────────────── 4. 정산 수단 ─────────────────────────── */

function PayStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  /** 등록 토큰 목록에 없으면 브랜드가 직접 넣는 자체 토큰이다 */
  const isProject = !findToken(draft.token);
  const payToken = resolveToken(draft.token, draft.tokenRate);

  return (
    <>
      <Head
        title="정산 수단"
        guide="예치와 지급에 쓰이는 토큰입니다. 예치하는 순간 이 토큰의 수량이 컨트랙트에 묶입니다."
      />

      <Card className="p-6">
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {PAY_TOKENS.map((t) => {
            const on = draft.token === t.symbol;
            return (
              <button
                key={t.symbol}
                onClick={() => setDraft({...draft, token: t.symbol, tokenRate: t.krw, tokenAddress: undefined})}
                className={cx(
                  "rounded-xl border p-3 text-left transition-colors",
                  on ? "border-tide bg-tide/6" : "border-line bg-surface hover:border-tide/40",
                )}
              >
                <div className={cx("text-[13px] font-bold", on ? "text-tide" : "text-fg")}>
                  {t.symbol}
                </div>
                <div className="mt-0.5 text-[11px] text-dim">{t.name}</div>
              </button>
            );
          })}

          <button
            onClick={() =>
              setDraft({...draft, token: isProject ? "KRWx" : "", tokenRate: isProject ? 1 : 0})
            }
            className={cx(
              "rounded-xl border p-3 text-left transition-colors",
              isProject ? "border-tide bg-tide/6" : "border-line bg-surface hover:border-tide/40",
            )}
          >
            <div className={cx("text-[13px] font-bold", isProject ? "text-tide" : "text-fg")}>
              자체 토큰
            </div>
            <div className="mt-0.5 text-[11px] text-dim">직접 등록</div>
          </button>
        </div>

        {/* 자체 토큰은 시세가 없다. 심볼·주소·기준값을 직접 받는다 */}
        {isProject ? (
          <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-3">
            <Field label="심볼">
              <Input
                value={draft.token}
                onChange={(e) => setDraft({...draft, token: e.target.value.toUpperCase()})}
                placeholder="MGYL"
                className="h-11"
              />
            </Field>
            <Field label="컨트랙트 주소" hint="GIWA">
              <Input
                value={draft.tokenAddress ?? ""}
                onChange={(e) => setDraft({...draft, tokenAddress: e.target.value})}
                placeholder="0x…"
                className="h-11 font-mono text-base sm:text-[12px]"
              />
            </Field>
            <Field label="기준값" hint="1 토큰 = ?원">
              <Input
                type="number"
                value={draft.tokenRate || ""}
                onChange={(e) => setDraft({...draft, tokenRate: +e.target.value})}
                placeholder="120"
                className="tnum h-11"
              />
            </Field>
          </div>
        ) : null}

        <p className="mt-4 text-[12px] leading-relaxed text-muted">
          {payToken.desc}
          {isVolatile(payToken) ? (
            <span className="mt-1.5 block text-dim">
              예치하는 순간 <strong className="text-fg">토큰 수량</strong>이 묶입니다. 이후 시세가
              내리면 원화로 환산한 지급액도 같이 내려갑니다.
            </span>
          ) : null}
          {isProject ? (
            <span className="mt-1.5 block text-dim">
              전송할 때 수수료가 붙는 토큰은 예치가 거부됩니다. 컨트랙트가 입금 전후 잔액을
              대조합니다.
            </span>
          ) : null}
          {/* 고른 토큰이 곧 예치되는 토큰이다. GIWA에 없으면 서명할 대상이 없다 */}
          {CHAIN_ENABLED && !tokenTarget(draft) ? (
            <span className="mt-1.5 block text-lantern">
              {isProject
                ? "컨트랙트 주소를 넣어야 실제로 예치됩니다. 없으면 예치가 화면에서만 처리됩니다."
                : "이 토큰은 GIWA Sepolia에 배포돼 있지 않습니다. 예치가 화면에서만 처리됩니다."}
            </span>
          ) : null}
        </p>
      </Card>

      {/* 자체 토큰은 심볼과 기준값이 있어야 예치 금액을 환산할 수 있다 */}
      {isProject && !draft.token.trim() ? (
        <p className="mt-3 text-[12px] text-alert">토큰 심볼을 적어주세요.</p>
      ) : isProject && draft.tokenRate <= 0 ? (
        <p className="mt-3 text-[12px] text-alert">1 토큰이 몇 원인지 적어주세요.</p>
      ) : null}
    </>
  );
}

/* ─────────────────────────── 5. KPI 설정 ─────────────────────────── */

function KpiStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  /** 예산이나 단가가 바뀌면 상한도 같이 움직여야 한다 */
  const patchTerm = (id: string, patch: Partial<Term>) =>
    setDraft({
      ...draft,
      terms: draft.terms.map((t) => {
        if (t.id !== id) return t;
        const next = {...t, ...patch};
        return {...next, maxUnits: unitCap(next.budget, next.unitPrice)};
      }),
    });

  const toggle = (kind: TermKind) => {
    const has = draft.terms.some((t) => t.kind === kind);
    if (has) {
      setDraft({...draft, terms: draft.terms.filter((t) => t.kind !== kind)});
      return;
    }
    const p = preset(kind);
    setDraft({...draft, terms: [...draft.terms, presetToTerm(p, p.unitPrice * Math.min(p.maxUnits, 10))]});
  };

  const termTotal = draft.terms.reduce((s, t) => s + t.budget, 0);
  const payToken = resolveToken(draft.token, draft.tokenRate);

  /** 아직 안 넣은 항목들. 비어 있을 때는 펼쳐 두고, 아닐 때는 접어 둔다 */
  const picker = (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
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
  );

  return (
    <>
      <Head
        title="KPI 설정"
        guide="확인된 성과에만 예산이 차감됩니다. 항목마다 단가와 예산 한도를 정하면, 그 한도의 합이 예치 금액이 됩니다."
        meter={
          <span className="tnum shrink-0 text-[13px] text-muted">
            예치 예정 <strong className="text-fg">{won(termTotal)}</strong>
            {payToken.kind !== "krw" ? (
              <span className="text-dim"> · {formatUnits(termTotal, payToken)}</span>
            ) : null}
          </span>
        }
      />

      <Card className="p-6">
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
                    검증: {t.source}
                    {t.retentionDays > 0 ? ` · ${t.retentionDays}일 유지 조건` : ""}
                  </div>
                </div>
                <button
                  onClick={() => toggle(t.kind)}
                  className="text-[12px] text-dim hover:text-alert"
                >
                  삭제
                </button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label={`${t.unitLabel}당 단가`}>
                  <Input
                    type="number"
                    step="1000"
                    value={t.unitPrice}
                    onChange={(e) => patchTerm(t.id, {unitPrice: +e.target.value})}
                    className="tnum h-10"
                  />
                </Field>
                {/*
                  단가와 한도를 넣으면 몇 건까지 정산되는지가 이 화면의 결론이다.
                  전에는 그 값이 입력칸 오른쪽 위 작은 힌트(`최대 6건`)로만 있어서,
                  숫자를 고치는 동안 눈이 가는 자리(칸 안)와 답이 있는 자리가 어긋났다.
                  칸 아래 한 문장으로 내린다.
                */}
                <Field
                  label="예산 한도"
                  error={
                    t.unitPrice > 0
                      ? null
                      : "단가를 먼저 채워야 몇 건까지 정산되는지 계산됩니다."
                  }
                >
                  <Input
                    type="number"
                    step="100000"
                    value={t.budget}
                    onChange={(e) => patchTerm(t.id, {budget: +e.target.value})}
                    className="tnum h-10"
                  />
                  {t.unitPrice > 0 ? (
                    <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                      최대{" "}
                      <strong className="tnum text-fg">
                        {t.maxUnits}
                        {t.unitLabel}
                      </strong>
                      까지 정산됩니다. 한도에 닿으면 그 항목은 거기서 멈춥니다.
                    </p>
                  ) : null}
                </Field>
              </div>
            </div>
          ))}
        </div>

        {/*
          하나도 없으면 접어 두지 않는다. 접힌 요약만 남으면 다음으로 못 넘어가는
          이유가 화면 밖에 있게 된다. `open` 속성으로 여닫으면 하나 고르는 순간
          도로 닫혀서, 두 개째를 고르려면 다시 펴야 한다.
        */}
        {draft.terms.length === 0 ? (
          <>
            <p className="mb-3 text-[13px] text-alert">KPI를 하나 이상 고르세요.</p>
            {picker}
          </>
        ) : (
          <details className="mt-4 group">
            <summary className="cursor-pointer list-none text-[13px] text-muted hover:text-tide">
              + 정산 조건 항목 추가
            </summary>
            <div className="mt-3">{picker}</div>
          </details>
        )}
      </Card>
    </>
  );
}

/* ─────────────────────────── 6. 요청사항 ─────────────────────────── */

function BriefStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  /* 규칙이 바뀌면 해시도 바뀐다. 이게 안 움직이면 "잠긴다"는 말이 거짓이 된다 */
  const setRules = (rules: Campaign["rules"]) =>
    setDraft({...draft, rules, briefHash: computeBriefHash(rules)});

  return (
    <>
      <Head
        title="브리프 — 검수 기준"
        guide={
          <>
            여기 적은 것이 <strong className="text-fg">자동 검수의 기준</strong>이 됩니다. 예치하면
            해시로 고정돼서 나중에 조건을 바꿔 지급을 거부할 수 없습니다. 크리에이터는 올리기 전에
            이 기준으로 검토받습니다.
          </>
        }
        /*
         * 규칙을 고치면 이 값이 즉시 바뀐다. 고정된다는 말의 근거다.
         * `온체인 고정`으로 쓰지 않는다 — 체인에 들어가는 건 예치하는 순간이고,
         * 이 화면에서는 아직 계산만 하고 있다.
         */
        meter={
          <span className="shrink-0 text-right text-[11px] text-dim">
            <span className="font-mono">briefHash {shortBrief(draft.briefHash)}</span>
            <span className="mt-0.5 block">예치할 때 이 값이 컨트랙트에 들어갑니다</span>
          </span>
        }
      />

      <Card className="p-6">
        <div className="space-y-2">
          {draft.rules.map((rule) => (
            <div
              key={rule.id}
              className="flex items-start gap-3 rounded-lg border border-line bg-ink/40 p-3"
            >
              <Tag tone={RULE_TONE[rule.kind]}>{RULE_LABEL[rule.kind]}</Tag>
              <input
                value={rule.text}
                onChange={(e) =>
                  setRules(draft.rules.map((r) => (r.id === rule.id ? {...r, text: e.target.value} : r)))
                }
                className="min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none"
              />
              <button
                onClick={() => setRules(draft.rules.filter((r) => r.id !== rule.id))}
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
          onClick={() => setRules([...draft.rules, {id: `r${Date.now()}`, kind: "must", text: ""}])}
        >
          + 검수 기준 추가
        </Button>
      </Card>
    </>
  );
}

/* ─────────────────────────── 7. 검토 ─────────────────────────── */

function ReviewStep({draft}: {draft: Campaign}) {
  const total = draft.terms.reduce((s, t) => s + t.budget, 0);
  /* 고른 정산 수단이 GIWA에 있어야 실제 서명이 일어난다 */
  const onChain = CHAIN_ENABLED && !!tokenTarget(draft);
  return (
    <>
      <Head
        title="검토"
        guide="예치하면 여기 적힌 조건이 컨트랙트에 그대로 들어갑니다. 지금이 고칠 수 있는 마지막입니다."
      />
      <div className="space-y-4">
      <Card className="p-6">
        <div className="text-[13px] text-dim">{draft.brand}</div>
        <div className="text-[19px] font-bold text-fg">{draft.title || "제목 없음"}</div>
        <div className="mt-1 text-[13px] text-muted">{draft.product}</div>

        <dl className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
          {[
            ["모집 방식", ACCESS[draft.access].label],
            [
              "참여 조건",
              draft.access === "reputation"
                ? `${draft.eligibility.minTemp}° 이상 · 팔로워 ${draft.eligibility.minFollowers.toLocaleString()}+ · ${draft.eligibility.category}`
                : draft.access === "allowlist"
                  ? `지명 ${draft.allowlist.length}명`
                  : "조건 없음",
            ],
            ["모집", `${draft.deadlineDays}일 · ${draft.seats}명`],
            ["할인코드", draft.discountCode || "미설정"],
            ["브리프", `${draft.rules.length}개 · 확정`],
            ["정산 수단", `${draft.token || "미지정"}${draft.tokenAddress ? " · 자체 토큰" : ""}`],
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
                {won(t.unitPrice)} / {t.unitLabel} · 최대 {t.maxUnits}
                {t.unitLabel} · {t.source}
              </div>
            </div>
            <div className="tnum text-[14px] font-semibold text-fg">{won(t.budget)}</div>
          </div>
        ))}
        <div className="flex items-center justify-between bg-surface-2 px-5 py-4">
          <span className="text-[13px] font-semibold text-fg">예치 금액</span>
          <span className="tnum text-[22px] font-bold text-tide">{won(total)}</span>
        </div>
      </Card>

      {/* 서명이 몇 번 일어나는지 미리 알린다. 지갑 팝업이 두 번 뜨면 놀란다 */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[14px] font-semibold text-fg">
            {onChain ? "다음 화면에서 서명 2회" : "다음 화면에서 예치"}
          </span>
          {onChain ? <Tag tone="chain">GIWA Sepolia</Tag> : null}
        </div>
        <ol className="space-y-2.5">
          {[
            ["1", `${draft.token} 사용 승인`, "예치금을 에스크로로 옮길 수 있게 승인합니다"],
            ["2", "캠페인 생성 · 예치", "조건과 예산이 컨트랙트에 확정됩니다"],
          ].map(([n, t, d]) => (
            <li key={n} className="flex gap-3">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-tide font-mono text-[10px] font-bold text-tide">
                {n}
              </span>
              <span className="text-[13px] leading-snug">
                <strong className="text-fg">{t}</strong>
                <span className="mt-0.5 block text-[12px] text-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 border-t border-line pt-3 text-[12px] leading-relaxed text-dim">
          {onChain
            ? "서명하면 실제 트랜잭션이 실행됩니다. 예치금이 에스크로에 잠기고, 가스는 GIWA ETH로 냅니다."
            : CHAIN_ENABLED
              ? `고른 정산 수단(${draft.token})이 GIWA Sepolia에 배포돼 있지 않아 이번 예치는 화면에서만 처리됩니다.`
              : "컨트랙트가 아직 배포되지 않아 이번 예치는 화면에서만 처리됩니다. 배포 후 실제 서명으로 바뀝니다."}
        </p>
      </Card>

      <p className="text-[12px] leading-relaxed text-dim">
        예치 전까지 비용이 들지 않고, 성과 미달분은 모집 기간이 끝나면 돌려받습니다.
      </p>
      </div>
    </>
  );
}

/* ─────────────────────────────── 페이지 ─────────────────────────────── */

export default function NewCampaignPage() {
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
      setDraft(draftFromGoal(goal, state.brand?.brandName ?? "브랜드"));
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
    <AppShell title="새 캠페인" back={{href: "/app", label: "캠페인 목록"}}>
      <div className="grid gap-6 md:grid-cols-[168px_minmax(0,1fr)] md:gap-10">
        <Steps step={step} onJump={goStep} />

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
                이전 단계
              </Button>
              {step < LAST ? (
                /* 왼쪽 단계 목록이 좁은 화면에서는 접힌다. 어디까지 왔는지 버튼에도 적는다 */
                <Button onClick={() => goStep(step + 1)} disabled={!canNext}>
                  다음 단계 ({step + 2}/{LAST + 1} {STEPS[step + 1].label})
                </Button>
              ) : (
                <Button size="lg" onClick={save}>
                  예치하기
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
