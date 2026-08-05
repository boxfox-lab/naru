import {useRouter} from "next/router";
import {useCallback, useEffect, useMemo, useState, type ReactNode} from "react";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Field, Input, Select, Tag, Textarea, TrustBadge, cx} from "@/components/ui";
import {
  CATEGORIES,
  GOALS,
  TERM_PRESETS,
  draftFromGoal,
  preset,
  presetToTerm,
  unitCap,
} from "@/lib/core/seed";
import {CHAIN_ENABLED, tokenTarget} from "@/lib/chain";
import {computeBriefHash, shortBrief} from "@/lib/core/brief";
import {RULE_TONE} from "@/lib/core/labels";
import {PAY_TOKENS, findToken, formatUnits, isVolatile, resolveToken} from "@/lib/core/tokens";
import {useApp, won} from "@/lib/core/store";
import type {Access, Campaign, Goal, Influencer, Term, TermKind} from "@/lib/core/types";
import {type Dict, useT} from "@/lib/i18n";
import {termCopy, tokenDesc, tokenName} from "@/lib/i18n/format";

/**
 * 단계는 주소에 있다.
 *
 * `useState`로 들고 있으면 주소가 `/app/new`에서 멈춰 있어서, 뒤로가기가
 * 단계를 되돌리는 게 아니라 페이지를 통째로 떠난다. 작성하던 게 다 사라진다.
 * 슬러그를 쓰는 건 `?step=2`보다 읽히기도 하고, 나중에 단계 순서를 바꿔도
 * 남이 열어 둔 주소가 엉뚱한 화면을 가리키지 않기 때문이다.
 */
/** 이름은 사전에 있다 (`t.app.newCampaign.steps`) — 슬러그가 곧 키다 */
const STEPS = [
  {slug: "goal"},
  {slug: "basics"},
  {slug: "target"},
  {slug: "pay"},
  {slug: "kpi"},
  {slug: "brief"},
  {slug: "review"},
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
  const t = useT();
  return (
    <nav className="md:sticky md:top-20">
      <ol className="flex gap-x-4 gap-y-2 overflow-x-auto md:block md:space-y-1 md:overflow-visible">
        {STEPS.map(({slug}, i) => {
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
                {t.app.newCampaign.steps[slug]}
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
  const t = useT();
  const N = t.app.newCampaign;
  return (
    <>
      <Head title={N.goalStep.title} guide={N.goalStep.guide} />

      {(["web3", "commerce"] as const).map((seg) => (
        <section key={seg} className="mb-7 last:mb-0">
          <h2 className="mb-2.5 text-[12px] font-semibold text-dim">{N.segment[seg]}</h2>
          <div className="space-y-2.5">
        {GOALS.filter((g) => g.segment === seg).map((goal) => {
          const g = N.goal[goal.id as keyof typeof N.goal];
          return (
          <button
            key={goal.id}
            onClick={() => onPick(goal)}
            className="group block w-full rounded-xl border border-line bg-surface p-5 text-left transition-colors hover:border-tide/50"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-[16px] font-bold text-fg">{g.title}</span>
                  <span className="text-[11px] text-dim">{g.forWhom}</span>
                  {goal.popular ? <Tag tone="good">{N.goalStep.popular}</Tag> : null}
                </div>
                <p className="mt-1.5 text-[13px] text-muted">{g.desc}</p>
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
                const copy = termCopy(t, kind);
                return (
                  <div key={kind} className="flex items-baseline gap-2">
                    <dt className="text-[12px] font-medium text-fg">{copy.label}</dt>
                    <dd className="text-[11px] text-dim">{copy.source}</dd>
                  </div>
                );
              })}
            </dl>
          </button>
          );
        })}
          </div>
        </section>
      ))}
    </>
  );
}

/* ─────────────────────────── 2. 캠페인 정보 ─────────────────────────── */

function BasicsStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  const B = useT().app.newCampaign.basics;
  return (
    <>
      <Head title={B.title} guide={B.guide} />

      {/*
        광고주 소개와 캠페인 설명을 따로 받는다.

        한 칸에 섞어 받으면 크리에이터 화면에서도 섞여 나온다 — 회사가 뭐 하는
        곳인지와 이번 광고로 뭘 하려는지는 다른 이야기라, 따로 받아야 따로 보여줄 수
        있다 (`/me/c/[id]`의 `BrandCard` · `CampaignAboutCard`).

        ⚠️ 소개는 캠페인마다 다시 적게 된다. 어테스테이션이 캠페인 단위라 그렇다.
      */}
      <Card className="p-6">
        <div className="text-[13px] font-semibold text-fg">{B.brandSection}</div>
        <p className="mt-1 text-[12px] text-dim">{B.brandSectionHint}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label={B.aboutLabel} hint={B.aboutHint}>
              <Input
                value={draft.about ?? ""}
                onChange={(e) => setDraft({...draft, about: e.target.value})}
                placeholder={B.aboutPlaceholder}
                className="h-11"
              />
            </Field>
          </div>
          <Field label={B.siteLabel} hint={B.siteHint}>
            <Input
              value={draft.site ?? ""}
              onChange={(e) => setDraft({...draft, site: e.target.value})}
              placeholder={B.sitePlaceholder}
              className="h-11"
              inputMode="url"
            />
          </Field>
        </div>
      </Card>

      <Card className="mt-4 p-6">
        <div className="text-[13px] font-semibold text-fg">{B.campaignSection}</div>
        <p className="mt-1 text-[12px] text-dim">{B.campaignSectionHint}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {/* 필수 표시와 문제 안내를 이 칸에 붙인다. 폼 맨 아래에 있던 것을 옮겼다 */}
          <Field
            label={B.titleLabel}
            hint={B.titleHint}
            required
            error={draft.title.trim() ? null : B.titleError}
          >
            <Input
              value={draft.title}
              onChange={(e) => setDraft({...draft, title: e.target.value})}
              placeholder={B.titlePlaceholder}
              className="h-11"
            />
          </Field>
          <Field label={B.productLabel}>
            <Input
              value={draft.product}
              onChange={(e) => setDraft({...draft, product: e.target.value})}
              placeholder={B.productPlaceholder}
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
            <Field label={B.whyLabel} hint={B.whyHint}>
              <Textarea
                rows={3}
                maxLength={400}
                value={draft.why ?? ""}
                onChange={(e) => setDraft({...draft, why: e.target.value})}
                placeholder={B.whyPlaceholder}
                className="text-[13px]"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={B.wantedLabel} hint={B.wantedHint}>
              <Textarea
                rows={3}
                maxLength={400}
                value={draft.wanted ?? ""}
                onChange={(e) => setDraft({...draft, wanted: e.target.value})}
                placeholder={B.wantedPlaceholder}
                className="text-[13px]"
              />
            </Field>
          </div>

          <Field label={B.codeLabel} hint={B.codeHint}>
            <Input
              value={draft.discountCode}
              onChange={(e) => setDraft({...draft, discountCode: e.target.value.toUpperCase()})}
              placeholder="MULGYEOL15"
              className="h-11"
            />
          </Field>
          <Field label={B.deadlineLabel} hint={B.deadlineHint}>
            <Input
              type="number"
              value={draft.deadlineDays}
              onChange={(e) => setDraft({...draft, deadlineDays: +e.target.value})}
              className="h-11"
            />
          </Field>
          <Field label={B.seatsLabel} hint={B.seatsHint}>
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
  const T = useT().app.newCampaign.target;
  const body = (
    <>
      <Avatar inf={inf} size={32} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-fg">
          {inf.countryFlag} {inf.handle}
        </span>
        <span className="block truncate text-[11px] text-dim">
          {T.rowMeta(
            inf.city,
            inf.followers.toLocaleString("en-US"),
            inf.categories.map((c) => T.categoryName[c] ?? c).join(" · "),
          )}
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
  const t = useT();
  const T = t.app.newCampaign.target;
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
        title={T.title}
        guide={T.guide}
        meter={<Tag tone={reach > 0 ? "good" : "bad"}>{T.reach(reach)}</Tag>}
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
                    {T.access[mode].label}
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-dim">{T.access[mode].desc}</p>
              </button>
            );
          })}
        </div>

        {/* 조건 — reputation일 때만 */}
        {draft.access === "reputation" ? (
          <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
            {/* `기본 36.5°`가 무엇의 기본인지 없었다. 아무 기록 없는 사람의 출발점이다 */}
            <Field label={T.minTempLabel} hint={T.minTempHint}>
              <Input
                type="number"
                step="0.5"
                value={draft.eligibility.minTemp}
                onChange={(e) => setEl({minTemp: +e.target.value})}
                className="h-11"
              />
            </Field>
            <Field label={T.minFollowersLabel}>
              <Input
                type="number"
                step="1000"
                value={draft.eligibility.minFollowers}
                onChange={(e) => setEl({minFollowers: +e.target.value})}
                className="h-11"
              />
            </Field>
            <Field label={T.categoryLabel}>
              <Select
                value={draft.eligibility.category}
                onChange={(e) => setEl({category: e.target.value})}
                className="h-11"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {T.categoryName[c] ?? c}
                  </option>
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
              {T.openReach(
                <strong className="text-fg">{T.openReachAll(state.influencers.length)}</strong>,
                <strong className="text-fg">{T.openReachSeats(draft.seats)}</strong>,
              )}
            </p>
          </div>
        ) : null}

        {/* 필터가 먹는지 확인하는 자리다. 전부 열람할 자리가 아니다 */}
        {draft.access === "reputation" ? (
          <div className="mt-5 border-t border-line pt-5">
            {targets.length === 0 ? (
              <p className="text-[13px] text-alert">{T.noMatch}</p>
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
                    {T.matchCount(
                      <strong className="text-fg">{T.matchCountValue(targets.length)}</strong>,
                    )}
                    <span className="text-dim">{T.seatsMid}</span>
                    <strong className="text-fg">{T.seatsValue(draft.seats)}</strong>
                    <span className="text-dim">{T.seatsTail}</span>
                    {others.length > 0 ? (
                      <span className="text-dim">{T.belowBar(others.length)}</span>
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
                    {T.moreTargets(targets.length - PREVIEW)}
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
              placeholder={T.searchPlaceholder}
              className="h-11"
            />

            {q.trim() ? (
              found.length === 0 ? (
                <p className="mt-3 text-[13px] text-dim">{T.noResults}</p>
              ) : (
                <>
                  <ul className="mt-3 space-y-1.5">
                    {found.slice(0, PREVIEW).map((i) => (
                      <Row key={i.id} inf={i} onPick={() => togglePick(i.id)} />
                    ))}
                  </ul>
                  {found.length > PREVIEW ? (
                    <p className="mt-2.5 text-[12px] text-dim">
                      {T.moreResults(found.length - PREVIEW)}
                    </p>
                  ) : null}
                </>
              )
            ) : (
              <p className="mt-3 text-[13px] text-dim">{T.searchGuide}</p>
            )}

            {picked.length === 0 ? (
              <p className="mt-3 text-[12px] text-alert">{T.pickAtLeastOne}</p>
            ) : null}
          </div>
        ) : null}
      </Card>
    </>
  );
}

/* ─────────────────────────── 4. 정산 수단 ─────────────────────────── */

function PayStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  const t = useT();
  const P = t.app.newCampaign.pay;
  /** 등록 토큰 목록에 없으면 광고주가 직접 넣는 자체 토큰이다 */
  const isProject = !findToken(draft.token);
  const payToken = resolveToken(draft.token, draft.tokenRate);

  return (
    <>
      <Head title={P.title} guide={P.guide} />

      <Card className="p-6">
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {PAY_TOKENS.map((tk) => {
            const on = draft.token === tk.symbol;
            return (
              <button
                key={tk.symbol}
                onClick={() =>
                  setDraft({...draft, token: tk.symbol, tokenRate: tk.krw, tokenAddress: undefined})
                }
                className={cx(
                  "rounded-xl border p-3 text-left transition-colors",
                  on ? "border-tide bg-tide/6" : "border-line bg-surface hover:border-tide/40",
                )}
              >
                <div className={cx("text-[13px] font-bold", on ? "text-tide" : "text-fg")}>
                  {tk.symbol}
                </div>
                <div className="mt-0.5 text-[11px] text-dim">{tokenName(t, tk)}</div>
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
              {P.projectToken}
            </div>
            <div className="mt-0.5 text-[11px] text-dim">{P.projectTokenHint}</div>
          </button>
        </div>

        {/* 자체 토큰은 시세가 없다. 심볼·주소·기준값을 직접 받는다 */}
        {isProject ? (
          <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-3">
            <Field label={P.symbolLabel}>
              <Input
                value={draft.token}
                onChange={(e) => setDraft({...draft, token: e.target.value.toUpperCase()})}
                placeholder="MGYL"
                className="h-11"
              />
            </Field>
            <Field label={P.addressLabel} hint={P.addressHint}>
              <Input
                value={draft.tokenAddress ?? ""}
                onChange={(e) => setDraft({...draft, tokenAddress: e.target.value})}
                placeholder="0x…"
                className="h-11 font-mono text-base sm:text-[12px]"
              />
            </Field>
            <Field label={P.rateLabel} hint={P.rateHint}>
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
          {tokenDesc(t, payToken)}
          {isVolatile(payToken) ? (
            <span className="mt-1.5 block text-dim">
              {P.volatileNote1}
              <strong className="text-fg">{P.volatileNoteStrong}</strong>
              {P.volatileNote2}
            </span>
          ) : null}
          {isProject ? <span className="mt-1.5 block text-dim">{P.feeOnTransfer}</span> : null}
          {/* 고른 토큰이 곧 예치되는 토큰이다. GIWA에 없으면 서명할 대상이 없다 */}
          {CHAIN_ENABLED && !tokenTarget(draft) ? (
            <span className="mt-1.5 block text-lantern">
              {isProject ? P.noAddress : P.notDeployed}
            </span>
          ) : null}
        </p>
      </Card>

      {/* 자체 토큰은 심볼과 기준값이 있어야 예치 금액을 환산할 수 있다 */}
      {isProject && !draft.token.trim() ? (
        <p className="mt-3 text-[12px] text-alert">{P.needSymbol}</p>
      ) : isProject && draft.tokenRate <= 0 ? (
        <p className="mt-3 text-[12px] text-alert">{P.needRate}</p>
      ) : null}
    </>
  );
}

/* ─────────────────────────── 5. KPI 설정 ─────────────────────────── */

function KpiStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  const t = useT();
  const K = t.app.newCampaign.kpi;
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
      {TERM_PRESETS.filter((p) => !draft.terms.some((x) => x.kind === p.kind)).map((p) => {
        const copy = termCopy(t, p.kind);
        return (
          <button
            key={p.kind}
            onClick={() => toggle(p.kind)}
            className="rounded-lg border border-line bg-ink/40 p-3 text-left hover:border-tide/40"
          >
            <div className="text-[13px] font-semibold text-fg">{copy.label}</div>
            <div className="mt-1 text-[11px] leading-relaxed text-dim">{copy.desc}</div>
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <Head
        title={K.title}
        guide={K.guide}
        meter={
          <span className="tnum shrink-0 text-[13px] text-muted">
            {K.plannedDeposit} <strong className="text-fg">{won(termTotal)}</strong>
            {payToken.kind !== "krw" ? (
              <span className="text-dim"> · {formatUnits(termTotal, payToken)}</span>
            ) : null}
          </span>
        }
      />

      <Card className="p-6">
        <div className="space-y-3">
          {draft.terms.map((term) => {
            const copy = termCopy(t, term.kind);
            return (
            <div key={term.id} className="rounded-lg border border-line bg-ink/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold text-fg">{copy.label}</span>
                    <TrustBadge trust={term.trust} />
                  </div>
                  <div className="mt-1 text-[11px] text-dim">
                    {K.verifiedBy(copy.source)}
                    {term.retentionDays > 0 ? K.retention(term.retentionDays) : ""}
                  </div>
                </div>
                <button
                  onClick={() => toggle(term.kind)}
                  className="text-[12px] text-dim hover:text-alert"
                >
                  {t.common.action.remove}
                </button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label={K.unitPriceLabel(copy.unitLabel)}>
                  <Input
                    type="number"
                    step="1000"
                    value={term.unitPrice}
                    onChange={(e) => patchTerm(term.id, {unitPrice: +e.target.value})}
                    className="tnum h-10"
                  />
                </Field>
                {/*
                  단가와 한도를 넣으면 몇 건까지 정산되는지가 이 화면의 결론이다.
                  전에는 그 값이 입력칸 오른쪽 위 작은 힌트(`최대 6건`)로만 있어서,
                  숫자를 고치는 동안 눈이 가는 자리(칸 안)와 답이 있는 자리가 어긋났다.
                  칸 아래 한 문장으로 내린다.
                */}
                <Field label={K.budgetLabel} error={term.unitPrice > 0 ? null : K.budgetError}>
                  <Input
                    type="number"
                    step="100000"
                    value={term.budget}
                    onChange={(e) => patchTerm(term.id, {budget: +e.target.value})}
                    className="tnum h-10"
                  />
                  {term.unitPrice > 0 ? (
                    <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                      {K.capBefore}
                      <strong className="tnum text-fg">
                        {K.capValue(term.maxUnits, copy.unitLabel)}
                      </strong>
                      {K.capAfter}
                    </p>
                  ) : null}
                </Field>
              </div>
            </div>
            );
          })}
        </div>

        {/*
          하나도 없으면 접어 두지 않는다. 접힌 요약만 남으면 다음으로 못 넘어가는
          이유가 화면 밖에 있게 된다. `open` 속성으로 여닫으면 하나 고르는 순간
          도로 닫혀서, 두 개째를 고르려면 다시 펴야 한다.
        */}
        {draft.terms.length === 0 ? (
          <>
            <p className="mb-3 text-[13px] text-alert">{K.needOne}</p>
            {picker}
          </>
        ) : (
          <details className="mt-4 group">
            <summary className="cursor-pointer list-none text-[13px] text-muted hover:text-tide">
              {K.addTerm}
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
  const t = useT();
  const BR = t.app.newCampaign.brief;
  /* 규칙이 바뀌면 해시도 바뀐다. 이게 안 움직이면 "고정된다"는 말이 거짓이 된다 */
  const setRules = (rules: Campaign["rules"]) =>
    setDraft({...draft, rules, briefHash: computeBriefHash(rules)});

  return (
    <>
      <Head
        title={BR.title}
        guide={
          <>
            {BR.guide1}
            <strong className="text-fg">{BR.guideStrong}</strong>
            {BR.guide2}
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
            <span className="mt-0.5 block">{BR.hashNote}</span>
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
              <Tag tone={RULE_TONE[rule.kind]}>{t.common.rule[rule.kind]}</Tag>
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
                {t.common.action.remove}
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
          {BR.addRule}
        </Button>
      </Card>
    </>
  );
}

/* ─────────────────────────── 7. 검토 ─────────────────────────── */

function ReviewStep({draft}: {draft: Campaign}) {
  const t = useT();
  const R = t.app.newCampaign.review;
  const total = draft.terms.reduce((s, x) => s + x.budget, 0);
  /* 고른 정산 수단이 GIWA에 있어야 실제 서명이 일어난다 */
  const onChain = CHAIN_ENABLED && !!tokenTarget(draft);
  return (
    <>
      <Head title={R.title} guide={R.guide} />
      <div className="space-y-4">
      <Card className="p-6">
        <div className="text-[13px] text-dim">{draft.brand}</div>
        <div className="text-[19px] font-bold text-fg">{draft.title || R.untitled}</div>
        <div className="mt-1 text-[13px] text-muted">{draft.product}</div>

        <dl className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
          {[
            [R.accessLabel, t.common.access[draft.access]],
            [
              R.gatesLabel,
              draft.access === "reputation"
                ? R.gatesReputation(
                    draft.eligibility.minTemp,
                    draft.eligibility.minFollowers.toLocaleString("en-US"),
                    t.app.newCampaign.target.categoryName[draft.eligibility.category] ??
                      draft.eligibility.category,
                  )
                : draft.access === "allowlist"
                  ? R.gatesAllowlist(draft.allowlist.length)
                  : R.gatesOpen,
            ],
            [R.recruitLabel, R.recruitValue(draft.deadlineDays, draft.seats)],
            [R.codeLabel, draft.discountCode || R.codeUnset],
            [R.briefLabel, R.briefValue(draft.rules.length)],
            [
              R.tokenLabel,
              `${draft.token || R.tokenUnset}${draft.tokenAddress ? R.tokenProject : ""}`,
            ],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[12px] text-dim">{k}</dt>
              <dd className="mt-0.5 text-[13px] text-fg">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-3 text-[13px] font-semibold text-fg">
          {R.termsTitle}
        </div>
        {draft.terms.map((term) => {
          const copy = termCopy(t, term.kind);
          return (
            <div
              key={term.id}
              className="flex items-center justify-between gap-4 border-b border-line px-5 py-3 last:border-0"
            >
              <div>
                <div className="text-[13px] text-fg">{copy.label}</div>
                <div className="text-[11px] text-dim">
                  {R.termLine(won(term.unitPrice), copy.unitLabel, term.maxUnits, copy.source)}
                </div>
              </div>
              <div className="tnum text-[14px] font-semibold text-fg">{won(term.budget)}</div>
            </div>
          );
        })}
        <div className="flex items-center justify-between bg-surface-2 px-5 py-4">
          <span className="text-[13px] font-semibold text-fg">{R.depositLabel}</span>
          <span className="tnum text-[22px] font-bold text-tide">{won(total)}</span>
        </div>
      </Card>

      {/* 서명이 몇 번 일어나는지 미리 알린다. 지갑 팝업이 두 번 뜨면 놀란다 */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[14px] font-semibold text-fg">
            {onChain ? R.signTitleOn : R.signTitleOff}
          </span>
          {onChain ? <Tag tone="chain">GIWA Sepolia</Tag> : null}
        </div>
        <ol className="space-y-2.5">
          {[
            ["1", R.sign1(draft.token), R.sign1Desc],
            ["2", R.sign2, R.sign2Desc],
          ].map(([n, label, d]) => (
            <li key={n} className="flex gap-3">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-tide font-mono text-[10px] font-bold text-tide">
                {n}
              </span>
              <span className="text-[13px] leading-snug">
                <strong className="text-fg">{label}</strong>
                <span className="mt-0.5 block text-[12px] text-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 border-t border-line pt-3 text-[12px] leading-relaxed text-dim">
          {onChain
            ? R.signNoteOn
            : CHAIN_ENABLED
              ? R.signNoteNoToken(draft.token)
              : R.signNoteOff}
        </p>
      </Card>

      <p className="text-[12px] leading-relaxed text-dim">
        {R.footNote}
      </p>
      </div>
    </>
  );
}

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
