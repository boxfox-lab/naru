import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useMemo, useState} from "react";
import MeShell from "@/components/me/MeShell";
import {Button, Card, Input, Meter, Tag, cx} from "@/components/ui";
import {unmetChecks} from "@/lib/core/eligibility";
import {useApp, useMe} from "@/lib/core/store";
import {amountText, resolveToken, won} from "@/lib/core/tokens";
import type {AppState, Campaign, Influencer, TermKind} from "@/lib/core/types";
import {type Dict, useT} from "@/lib/i18n";
import {gateMissingText, termCopy} from "@/lib/i18n/format";
import {platformName} from "@/lib/i18n/format";

/**
 * 참여할 수 있는 광고.
 *
 * 여기 올라온 광고는 전부 대금이 이미 예치돼 있다. 그게 이 목록의 존재 이유다.
 *
 * 조건에 맞는 것과 안 맞는 것을 섞지 않는다. 섞어 놓고 흐리게만 하면
 * 스크롤하다가 계속 헛걸음한다. 안 맞는 건 아래에 접어 두고, 열면
 * 무엇이 얼마나 모자란지 적어 준다 — 그래야 다음에 채울 수 있다.
 *
 * 카드에 붙는 "지난 광고에서 얼마 받았다"는 지어낸 추정이 아니라
 * 실제 지급 내역(state.payouts)이다. 없으면 아예 쓰지 않는다.
 */

type SortKey = "deadline" | "guaranteed" | "total" | "fresh";

/** 이름은 사전에 있다 (`t.me.find.sorts`) */
const SORT_KEYS: SortKey[] = ["deadline", "guaranteed", "total", "fresh"];

interface Row {
  campaign: Campaign;
  /** 확정 대금 — 1인 1건짜리 항목 합계 */
  guaranteed: number;
  /** 성과에 따라 더 받을 수 있는, 아직 안 나간 예산 */
  pool: number;
  seatsLeft: number;
  taken: number;
  daysLeft: number;
  ok: boolean;
  /** 모자란 조건 */
  missing: string[];
  /**
   * 같은 종류 광고에서 내가 실제로 낸 실적을, 이 광고 단가로 환산한 것.
   * 금액을 그대로 옮기면 단가가 다른 광고에도 같은 숫자가 붙는다.
   */
  history: {kind: TermKind; unitLabel: string; avgUnits: number; est: number} | null;
}

/** 내가 지금까지 이 종류로 확인받은 건수 — 캠페인 수와 함께 */
function historyByKind(state: AppState, meId: string) {
  const map = new Map<TermKind, {units: number; campaigns: Set<string>}>();
  for (const p of state.payouts) {
    if (p.influencerId !== meId) continue;
    const kind = p.termId.replace("term_", "") as TermKind;
    const cur = map.get(kind) ?? {units: 0, campaigns: new Set<string>()};
    cur.units += p.units;
    cur.campaigns.add(p.campaignId);
    map.set(kind, cur);
  }
  return map;
}

function build(t: Dict, state: AppState, me: Influencer): Row[] {
  const joined = new Set(
    state.participations.filter((p) => p.influencerId === me.id).map((p) => p.campaignId),
  );
  const past = historyByKind(state, me.id);

  return state.campaigns
    /*
     * 카드로 세우지 않는 두 경우.
     *
     * `metaMissing` — 광고주가 제목·규칙을 아직 체인에 안 올렸다. 이름 없는 카드를
     *   세워도 누를 수 없다.
     * `foreignAttestor` — 어테스터가 우리가 아니라 우리가 지급을 못 부른다. 조건을
     *   채워도 돈이 안 나가므로, 권하면 헛일을 시키는 것이 된다.
     *
     * 둘 다 몇 건인지는 목록 아래에 적는다 — 없는 척하지 않는다.
     */
    .filter(
      (c) => c.status === "active" && !joined.has(c.id) && !c.metaMissing && !c.foreignAttestor,
    )
    .map((c): Row => {
      /* 안 걸어 둔 조건은 검사하지 않는다. 상세 화면과 같은 함수를 쓴다 */
      const missing = unmetChecks(me, c.eligibility).map((x) => gateMissingText(t, x));

      const taken = state.participations.filter((p) => p.campaignId === c.id).length;
      const elapsed = Math.floor((Date.now() - c.createdAt) / 86_400_000);

      /* 이 광고의 성과 항목 중, 내가 실제로 해 본 적 있는 것 하나만 고른다 */
      const hitTerm = c.terms.filter((t) => t.perPerson > 1).find((t) => past.get(t.kind));
      const hit = hitTerm ? past.get(hitTerm.kind)! : null;
      const avgUnits = hit ? Math.round(hit.units / hit.campaigns.size) : 0;

      return {
        campaign: c,
        guaranteed: c.terms.filter((t) => t.perPerson === 1).reduce((s, t) => s + t.unitPrice, 0),
        pool: c.terms.filter((t) => t.perPerson > 1).reduce((s, t) => s + (t.budget - t.spent), 0),
        seatsLeft: Math.max(0, c.seats - taken),
        taken,
        daysLeft: Math.max(0, c.deadlineDays - elapsed),
        ok: missing.length === 0,
        missing,
        history:
          hit && hitTerm && avgUnits > 0
            ? {
                kind: hitTerm.kind,
                unitLabel: termCopy(t, hitTerm.kind).unitLabel,
                avgUnits,
                est: avgUnits * hitTerm.unitPrice,
              }
            : null,
      };
    });
}

function sortRows(rows: Row[], key: SortKey) {
  const by: Record<SortKey, (a: Row, b: Row) => number> = {
    deadline: (a, b) => a.daysLeft - b.daysLeft,
    guaranteed: (a, b) => b.guaranteed - a.guaranteed,
    total: (a, b) => b.guaranteed + b.pool - (a.guaranteed + a.pool),
    fresh: (a, b) => b.campaign.createdAt - a.campaign.createdAt,
  };
  return [...rows].sort(by[key]);
}

/* ─────────────────────────── 카드 ─────────────────────────── */

function AdCard({row}: {row: Row}) {
  const t = useT();
  const F = t.me.find;
  const {dispatch} = useApp();
  const router = useRouter();
  const c = row.campaign;

  const join = () => {
    dispatch({type: "JOIN", campaignId: c.id});
    void router.push(`/me/c/${c.id}`);
  };

  /* 컨트랙트가 잠근 건 토큰 수량이다. 그걸 앞에 세우고 원화는 환산으로 붙인다 */
  const token = resolveToken(c.token, c.tokenRate);
  const urgent = row.daysLeft <= 5;
  const almostFull = row.seatsLeft > 0 && row.seatsLeft <= Math.max(2, Math.round(c.seats * 0.2));

  return (
    /* h-full 이 없으면 그리드 칸만 늘어나고 카드는 내용만큼만 커진다.
       항목 수가 다른 카드끼리 버튼 줄이 어긋나서 두 열을 훑기 어려웠다 */
    <Card className={cx("flex h-full flex-col p-5", !row.ok && "opacity-75")}>
      <div className="flex items-start gap-3">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-xl text-[13px] font-bold text-ink"
          style={{background: `hsl(${(c.id.length * 47 + c.brand.length * 29) % 360} 45% 58%)`}}
          aria-hidden
        >
          {c.brand[0]}
        </span>
        <div className="min-w-0 flex-1">
          {/* 브랜드 이름을 흐리게 두면 처음 보는 이름을 아예 안 읽고 지나간다 */}
          <div className="truncate text-[12px] font-semibold text-muted">{c.brand}</div>
          <div className="mt-0.5 text-[15px] leading-snug font-bold text-fg">{c.title}</div>
          {/* 뭐 하는 곳인지 — 온체인 메타에 실려 온다. 옛 캠페인에는 없다 */}
          {c.about ? (
            <div className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-dim">{c.about}</div>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {/* `/me/c/[id]` 상세와 같은 표기를 쓴다. 목록과 상세가 날짜를 다르게 부르면 안 된다 */}
          {urgent ? <Tag tone="bad">{t.common.unit.dday(row.daysLeft)}</Tag> : null}
          {/* 이 카드의 금액은 컨트랙트에서 읽은 값이다. 표본 시드와 구분해 준다 */}
          {c.fromChain ? <Tag tone="chain">{F.card.depositConfirmed}</Tag> : null}
        </div>
      </div>

      {/* 얼마 받는지가 제일 먼저 읽혀야 한다 */}
      <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        {row.guaranteed > 0 ? (
          <div>
            <span className="tnum text-[20px] font-bold text-tide">
              {amountText(row.guaranteed, token)}
            </span>
            {/* 게시 항목이 없는 광고도 있다(유지만 있는 경우). "올리면"으로 못 박지 않는다.
                라벨은 `/me/c/[id]` 상세와 같은 말을 쓴다 */}
            <span className="ml-1.5 text-[11px] text-dim">{F.card.guaranteed}</span>
          </div>
        ) : null}
        {row.pool > 0 ? (
          <div>
            <span className="tnum text-[15px] font-semibold text-fg">
              {amountText(row.pool, token)}
            </span>
            <span className="ml-1.5 text-[11px] text-dim">{F.card.pool}</span>
          </div>
        ) : null}
      </div>

      {/*
        항목을 `·`로 나열하면 서로 대안처럼 읽힌다. 실제로는 더해지는 값이라 `+`로 잇는다.
        `/건`은 단위가 붙은 기호처럼 보인다 — 말로 읽는 `건당`으로 쓴다.
      */}
      <ul className="mt-2.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-[11px] text-dim">
        {c.terms.map((term, i) => {
          const copy = termCopy(t, term.kind);
          return (
            <li key={term.id}>
              {i > 0 ? <span className="mr-1.5 text-dim/60">+</span> : null}
              {F.card.rate(copy.label, copy.unitLabel, amountText(term.unitPrice, token))}
            </li>
          );
        })}
      </ul>

      {/*
        내 실적을 이 광고 단가로 환산한 것. 실적이 없으면 이 줄 자체가 없다.
        문장으로 풀어 쓰면 카드마다 같은 서술이 반복돼서 붙박이 문구로 읽힌다.
        카드에서 다른 건 환산된 금액이므로 그걸 앞에 세우고 근거는 뒤에 붙인다.
      */}
      {row.history ? (
        <p className="mt-3 rounded-lg bg-tide/6 px-3 py-2 text-[11px] leading-relaxed text-tide">
          {/* `예상`을 빼면 확정 금액으로 읽힌다. 이건 지난 실적을 이 단가로 환산한 추정이다 */}
          <span className="tnum font-semibold">
            {F.card.estimate(amountText(row.history.est, token))}
          </span>
          <span className="text-tide/70">
            {F.card.estimateBasis(
              termCopy(t, row.history.kind).label,
              row.history.avgUnits,
              row.history.unitLabel,
            )}
          </span>
        </p>
      ) : null}

      {/* 자리 */}
      <div className="mt-4">
        <Meter value={row.taken} max={c.seats} tone={almostFull ? "lantern" : "tide"} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-dim">
          <span>
            {platformName(t, c.eligibility.platform)} · {c.eligibility.category}
          </span>
          <span className={almostFull ? "font-semibold text-lantern" : undefined}>
            {row.seatsLeft > 0 ? F.card.seatsLeft(c.seats, row.seatsLeft) : F.card.seatsFull}
            {!urgent ? F.card.daysLeft(row.daysLeft) : ""}
          </span>
        </div>
      </div>

      <div className="mt-auto pt-4">
        {row.ok ? (
          <div className="flex gap-2">
            <Link href={`/me/c/${c.id}`} className="flex-1">
              <Button size="sm" variant="outline" className="w-full">
                {F.card.detail}
              </Button>
            </Link>
            <Button size="sm" className="flex-[2]" disabled={row.seatsLeft === 0} onClick={join}>
              {row.seatsLeft === 0 ? F.card.joinFull : F.card.join}
            </Button>
          </div>
        ) : (
          <p className="rounded-lg bg-fg/4 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
            {row.missing.join(" · ")}
          </p>
        )}
      </div>
    </Card>
  );
}

/* ─────────────────────────── 페이지 ─────────────────────────── */

export default function FindPage() {
  const t = useT();
  const F = t.me.find;
  const {state} = useApp();
  const {me} = useMe();
  const router = useRouter();
  /** 빈 문자열이 전체다 — 이름을 값으로 쓰면 언어를 바꿀 때 필터가 풀린다 */
  const [cat, setCat] = useState("");
  const [sort, setSort] = useState<SortKey>("deadline");
  const [q, setQ] = useState("");
  const [showLocked, setShowLocked] = useState(false);

  /*
   * 브랜드를 지정해 들어올 수 있다 (`/me/find?brand=…`).
   *
   * 검색칸에 넣어 두는 게 핵심이다 — 걸러진 상태를 눈에 보이게 하고, 지우면 전체가
   * 돌아온다. 별도 필터로 두면 왜 3건만 보이는지 알 수 없다.
   *
   * `router.isReady` 전에는 query가 비어 있다. 그때 넣으면 항상 빈 문자열이다.
   */
  useEffect(() => {
    if (!router.isReady) return;
    const brand = router.query.brand;
    if (typeof brand === "string" && brand.trim()) setQ(brand.trim());
  }, [router.isReady, router.query.brand]);

  const rows = useMemo(() => (me ? build(t, state, me) : []), [t, state, me]);

  /* 분야 목록은 실제 데이터에서 뽑는다. 하드코딩하면 광고가 늘 때 목록만 낡는다 */
  const cats = useMemo(
    () => ["", ...new Set(rows.map((r) => r.campaign.eligibility.category))],
    [rows],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      const c = r.campaign;
      if (cat && c.eligibility.category !== cat) return false;
      if (!needle) return true;
      return [c.brand, c.title, c.product, c.eligibility.platform, c.eligibility.category]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [rows, cat, q]);

  const fit = sortRows(filtered.filter((r) => r.ok), sort);
  const locked = sortRows(filtered.filter((r) => !r.ok), sort);

  /** 검색·분야로 걸러서 빈 것인지, 원래 없는 것인지 구분한다 */
  const searching = !!q || !!cat;
  /**
   * 팔로워 때문에 잠겼는데 X 인증을 아직 안 했나.
   * 이때만 "인증하면 열린다" 고 말할 수 있다 — 인증했는데도 모자란 사람에게
   * 인증을 권하면 할 수 없는 일을 시키는 것이 된다.
   */
  const needsXLink = !me?.xHandle && locked.some((r) => r.campaign.eligibility.minFollowers > 0);

  const totalLocked = rows.reduce((s, r) => s + r.guaranteed + r.pool, 0);
  const fitGuaranteed = rows.filter((r) => r.ok).reduce((s, r) => s + r.guaranteed, 0);

  /* 카드로 못 세운 것들. 이유가 다르므로 따로 센다 */
  const hidden = state.campaigns.filter((c) => c.status === "active");
  const noMeta = hidden.filter((c) => c.metaMissing).length;
  const notOurs = hidden.filter((c) => !c.metaMissing && c.foreignAttestor).length;

  return (
    <MeShell title={F.title}>
      {/* 요약 — 여기 돈이 얼마나 걸려 있나.
          좁은 화면에서 3단으로 쌓으면 그것만 210px를 먹고 광고가 안 보인다.
          한 문장으로 줄이고, 넓어지면 숫자를 펼친다 */}
      <Card className="p-4 sm:hidden">
        <p className="text-[13px] leading-relaxed text-muted">
          {F.summaryMobile1(rows.length)}
          <strong className="text-fg">{F.summaryMobileFit(rows.filter((r) => r.ok).length)}</strong>
          {F.summaryMobile2}
          <br />
          {F.summaryMobile3}
          <strong className="text-fg">{won(totalLocked)}</strong>
          <span className="text-dim">{F.summaryMobile4}</span>
        </p>
      </Card>

      <div className="hidden gap-px overflow-hidden rounded-2xl bg-line sm:grid sm:grid-cols-3">
        {[
          /* 광고마다 정산 토큰이 달라서 수량을 더할 수 없다. 합계만 원화로 환산한다 */
          {
            k: F.statLocked,
            v: won(totalLocked),
            hint: F.statLockedHint(rows.length),
          },
          {
            k: F.statOpen,
            v: F.statOpenValue(rows.filter((r) => r.ok).length),
            hint:
              rows.filter((r) => r.ok).length === 0
                ? F.statOpenNone(rows.length)
                : F.statOpenSome(rows.length),
          },
          {
            k: F.statGuaranteed,
            v: won(fitGuaranteed),
            hint: F.statGuaranteedHint,
            good: true,
          },
        ].map((s) => (
          <div key={s.k} className="bg-surface p-4">
            <div className="text-[11px] text-dim">{s.k}</div>
            <div
              className={cx("tnum mt-1 text-[19px] font-bold", s.good ? "text-tide" : "text-fg")}
            >
              {s.v}
            </div>
            <div className="mt-0.5 text-[11px] text-dim">{s.hint}</div>
          </div>
        ))}
      </div>

      {/* 찾는 도구 */}
      <div className="mt-6 space-y-3">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={F.searchPlaceholder}
          type="search"
        />

        {/* 분야 칩 — 좁은 화면에서는 옆으로 민다 */}
        <div className="-mx-5 overflow-x-auto px-5">
          <div className="flex w-max gap-1.5">
            {cats.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCat(c)}
                className={cx(
                  "rounded-full border px-3.5 py-1.5 text-[12px] whitespace-nowrap transition-colors",
                  cat === c
                    ? "border-fg bg-fg text-ink"
                    : "border-line bg-surface text-muted hover:border-fg/30",
                )}
              >
                {c ? (t.app.newCampaign.target.categoryName[c] ?? c) : F.allCategories}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[13px] font-semibold text-fg">
            {F.fitCount(fit.length)}
          </span>
          {/* 정렬도 줄바꿈 대신 옆으로 민다 */}
          <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:overflow-visible sm:px-0">
            <div className="flex w-max gap-1.5">
              {SORT_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSort(key)}
                  className={cx(
                    "rounded-full px-3 py-1.5 text-[12px] whitespace-nowrap transition-colors",
                    sort === key ? "bg-fg/8 font-semibold text-fg" : "text-dim hover:text-fg",
                  )}
                >
                  {F.sorts[key]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 참여 가능 */}
      {fit.length === 0 ? (
        <Card className="mt-3 px-6 py-12 text-center">
          <p className="text-[14px] font-semibold text-fg">
            {searching
              ? F.emptySearch
              : locked.length > 0
                ? needsXLink
                  ? F.emptyNeedsX
                  : F.emptyLocked
                : F.emptyNone}
          </p>
          <p className="mx-auto mt-2 max-w-xs text-[12px] leading-relaxed text-muted">
            {/*
              잠긴 게 있는데 "새 광고가 열리면" 이라고 쓰면 거짓말이다.
              무엇 때문에 잠겼는지, 내가 풀 수 있는 것인지 알려 준다.
            */}
            {searching
              ? F.emptySearchBody
              : locked.length === 0
                ? F.emptyNoneBody
                : needsXLink
                  ? F.emptyNeedsXBody(locked.length)
                  : F.emptyLockedBody(locked.length)}
          </p>
          {searching ? (
            <Button
              size="sm"
              variant="outline"
              className="mt-5"
              onClick={() => {
                setQ("");
                setCat("");
              }}
            >
              {F.clearFilters}
            </Button>
          ) : needsXLink ? (
            <Button size="sm" className="mt-5" onClick={() => void router.push("/me/profile")}>
              {F.verifyX}
            </Button>
          ) : locked.length > 0 ? (
            <Button size="sm" variant="outline" className="mt-5" onClick={() => setShowLocked(true)}>
              {F.showLocked}
            </Button>
          ) : null}
        </Card>
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {fit.map((row) => (
            <AdCard key={row.campaign.id} row={row} />
          ))}
        </div>
      )}

      {/* 조건 미달 — 접어 둔다. 스크롤하다 헛걸음하게 두지 않는다 */}
      {locked.length > 0 ? (
        <section className="mt-8">
          <button
            type="button"
            onClick={() => setShowLocked((v) => !v)}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface px-5 py-4 text-left transition-colors hover:border-fg/25"
          >
            <div>
              <div className="text-[13px] font-semibold text-fg">
                {F.lockedTitle(locked.length)}
              </div>
              <div className="mt-0.5 text-[11px] text-dim">{F.lockedHint}</div>
            </div>
            <span className="shrink-0 text-[12px] text-dim">
              {showLocked ? F.collapse : F.expand}
            </span>
          </button>

          {showLocked ? (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {locked.map((row) => (
                <AdCard key={row.campaign.id} row={row} />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 목록에 못 세운 것을 밝힌다. 조용히 빼면 "예치된 대금" 합계와 어긋난다 */}
      {noMeta > 0 || notOurs > 0 ? (
        <div className="mt-6 space-y-1 text-[11px] leading-relaxed text-dim">
          {noMeta > 0 ? (
            <p>{F.hiddenNoMeta(noMeta)}</p>
          ) : null}
          {notOurs > 0 ? (
            <p>{F.hiddenNotOurs(notOurs)}</p>
          ) : null}
        </div>
      ) : null}
    </MeShell>
  );
}
