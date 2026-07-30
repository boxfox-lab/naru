import {useMemo, useState} from "react";
import {Button, Card, Field, Input, Meter, Select, Tag, TrustBadge, TxBadge, cx} from "../ui";
import {CHAIN_ENABLED, getInjectedProvider, shortHash} from "@/lib/chain";
import {fundCampaign} from "@/lib/fund";
import {useWallet} from "@/lib/useWallet";
import {TERM_PRESETS, presetToTerm} from "@/lib/demo/seed";
import {useDemo, won} from "@/lib/demo/store";
import type {Campaign, RuleCheck, Term} from "@/lib/demo/types";

/* ─────────────────────────────── 지갑 바 ─────────────────────────────── */

function WalletBar() {
  const {account, onGiwa, available, connecting, error, connect} = useWallet();
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-5 py-3">
      <span className="text-[12px] font-semibold text-muted">브랜드 콘솔</span>
      <span className="text-[11px] text-dim">물결 MULGYEOL</span>
      <div className="ml-auto flex items-center gap-2">
        {error ? <span className="text-[11px] text-alert">{error}</span> : null}
        {account ? (
          <>
            <Tag tone={onGiwa ? "chain" : "bad"}>{onGiwa ? "GIWA Sepolia" : "네트워크 전환 필요"}</Tag>
            <Tag tone="neutral">{shortHash(account)}</Tag>
          </>
        ) : (
          <Button size="sm" variant="outline" onClick={connect} disabled={connecting || !available}>
            {available ? (connecting ? "연결 중…" : "지갑 연결") : "지갑 없음"}
          </Button>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────── 캠페인 생성 위저드 ─────────────────────────── */

function StepDots({step}: {step: number}) {
  const labels = ["기본 · 참여 조건", "지급 항목", "브리프 · 예치"];
  return (
    <div className="flex items-center gap-2">
      {labels.map((l, i) => (
        <div key={l} className="flex items-center gap-2">
          <span
            className={cx(
              "grid size-5 place-items-center rounded-full text-[10px] font-bold",
              i < step ? "bg-tide text-ink" : i === step ? "border border-tide text-tide" : "border border-line text-dim",
            )}
          >
            {i + 1}
          </span>
          <span className={cx("text-[12px]", i === step ? "text-fg" : "text-dim")}>{l}</span>
          {i < labels.length - 1 ? <span className="mx-1 h-px w-4 bg-line" /> : null}
        </div>
      ))}
    </div>
  );
}

function Wizard() {
  const {state, dispatch} = useDemo();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Campaign>(state.campaign);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const {account} = useWallet();

  const total = draft.terms.reduce((s, t) => s + t.budget, 0);

  /** 조건을 바꾸면 만족하는 인플루언서 수가 즉시 바뀐다 (UX.md §5.1) */
  const matching = useMemo(() => {
    const el = draft.eligibility;
    return state.influencers.filter(
      (i) => i.temp >= el.minTemp && i.followers >= el.minFollowers && i.categories.includes(el.category),
    );
  }, [draft.eligibility, state.influencers]);

  const setEl = (patch: Partial<Campaign["eligibility"]>) =>
    setDraft((d) => ({...d, eligibility: {...d.eligibility, ...patch}}));

  const toggleTerm = (kind: string) => {
    setDraft((d) => {
      const has = d.terms.some((t) => t.kind === kind);
      if (has) return {...d, terms: d.terms.filter((t) => t.kind !== kind)};
      const preset = TERM_PRESETS.find((p) => p.kind === kind)!;
      const budget = preset.unitPrice * Math.min(preset.maxUnits, 10);
      return {...d, terms: [...d.terms, presetToTerm(preset, budget)]};
    });
  };

  const setTermBudget = (id: string, budget: number) =>
    setDraft((d) => ({...d, terms: d.terms.map((t) => (t.id === id ? {...t, budget} : t))}));

  const submit = async () => {
    setBusy(true);
    setNote(null);
    const result = await fundCampaign(getInjectedProvider(), account, draft);
    if (result.error) setNote(result.error);
    dispatch({type: "FUND", campaign: draft, txHash: result.txHash});
    setBusy(false);
  };

  return (
    <div className="space-y-5 p-5">
      <StepDots step={step} />

      {step === 0 ? (
        <div className="space-y-5">
          <Card className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="캠페인명">
                <Input value={draft.title} onChange={(e) => setDraft({...draft, title: e.target.value})} />
              </Field>
              <Field label="정산 토큰" hint="원화 스테이블코인">
                <Input value={draft.token} readOnly className="text-dim" />
              </Field>
              <Field label="마감" hint="일">
                <Input
                  type="number"
                  value={draft.deadlineDays}
                  onChange={(e) => setDraft({...draft, deadlineDays: +e.target.value})}
                />
              </Field>
              <Field label="청구 유예 claimGrace" hint="마감 후 인플루언서가 청구할 수 있는 기간">
                <Input
                  type="number"
                  value={draft.claimGraceDays}
                  onChange={(e) => setDraft({...draft, claimGraceDays: +e.target.value})}
                />
              </Field>
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-fg">참여 조건</span>
              <Tag tone={matching.length > 0 ? "good" : "bad"}>
                조건 만족 인플루언서 {matching.length}명
              </Tag>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="최소 평판 온도">
                <Input
                  type="number"
                  step="0.1"
                  value={draft.eligibility.minTemp}
                  onChange={(e) => setEl({minTemp: +e.target.value})}
                />
              </Field>
              <Field label="최소 팔로워">
                <Input
                  type="number"
                  step="1000"
                  value={draft.eligibility.minFollowers}
                  onChange={(e) => setEl({minFollowers: +e.target.value})}
                />
              </Field>
              <Field label="카테고리">
                <Select
                  value={draft.eligibility.category}
                  onChange={(e) => setEl({category: e.target.value})}
                >
                  <option>뷰티</option>
                  <option>스킨케어</option>
                  <option>라이프스타일</option>
                </Select>
              </Field>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
              {state.influencers.map((i) => {
                const ok = matching.some((m) => m.id === i.id);
                return (
                  <span
                    key={i.id}
                    className={cx(
                      "rounded-lg border px-2.5 py-1.5 text-[11px] transition-opacity",
                      ok ? "border-tide/35 bg-tide/8 text-tide" : "border-line text-dim opacity-50",
                    )}
                  >
                    {i.countryFlag} {i.handle} · {i.temp.toFixed(1)}° · {(i.followers / 1000).toFixed(1)}k
                  </span>
                );
              })}
            </div>
          </Card>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="space-y-4">
          <Card className="p-5">
            <p className="mb-1 text-[13px] font-semibold text-fg">지급 항목을 담으세요</p>
            <p className="mb-4 text-[12px] leading-relaxed text-dim">
              유형을 늘리는 데 컨트랙트 재배포가 필요 없습니다. EAS 스키마만 등록하면 됩니다.
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {TERM_PRESETS.map((p) => {
                const on = draft.terms.some((t) => t.kind === p.kind);
                return (
                  <button
                    key={p.kind}
                    onClick={() => toggleTerm(p.kind)}
                    className={cx(
                      "rounded-lg border p-3 text-left transition-colors",
                      on ? "border-tide bg-tide/8" : "border-line bg-ink/40 hover:border-line-soft",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={cx("text-[13px] font-semibold", on ? "text-tide" : "text-fg")}>
                        {p.label}
                      </span>
                      <span className={cx("text-[13px]", on ? "text-tide" : "text-dim")}>{on ? "✓" : "+"}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-dim">{p.desc}</p>
                    <div className="mt-2 font-mono text-[10px] text-dim">{p.schema}</div>
                  </button>
                );
              })}
            </div>
          </Card>

          {draft.terms.length > 0 ? (
            <Card className="overflow-hidden">
              <table className="w-full text-[12px]">
                <thead className="bg-surface-2 text-left text-dim">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">항목</th>
                    <th className="px-4 py-2.5 font-medium">데이터 소스</th>
                    <th className="px-4 py-2.5 font-medium">단가</th>
                    <th className="px-4 py-2.5 font-medium">예산</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.terms.map((t) => (
                    <tr key={t.id} className="border-t border-line">
                      <td className="px-4 py-3">
                        <div className="font-medium text-fg">{t.label}</div>
                        {t.requirePreApproval ? (
                          <span className="text-[10px] text-lantern">사전승인 필요</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-muted">{t.source}</span>
                          <TrustBadge trust={t.trust} />
                        </div>
                      </td>
                      <td className="tnum px-4 py-3 text-muted">
                        {won(t.unitPrice)}/{t.unitLabel}
                      </td>
                      <td className="px-4 py-3">
                        <Input
                          type="number"
                          step="50000"
                          value={t.budget}
                          onChange={(e) => setTermBudget(t.id, +e.target.value)}
                          className="tnum h-8 w-32 py-1"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ) : null}
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4">
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-fg">브리프 규칙</span>
              <span className="font-mono text-[11px] text-tide">briefHash {draft.briefHash}</span>
            </div>
            <ul className="space-y-2">
              {draft.rules.map((r) => (
                <li key={r.id} className="flex gap-2.5 text-[12px]">
                  <Tag tone={r.kind === "forbid" ? "bad" : r.kind === "must" ? "good" : "neutral"}>
                    {r.kind === "must" ? "필수" : r.kind === "forbid" ? "금지" : r.kind === "tone" ? "톤" : "유지"}
                  </Tag>
                  <span className="text-muted">{r.text}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-line pt-3 text-[11px] leading-relaxed text-dim">
              규칙은 해시로 봉인되어 캠페인에 기록됩니다. 나중에 브랜드가 조건을 바꿔 지급을 거부할 수
              없습니다.
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-baseline justify-between">
              <span className="text-[13px] text-muted">예치 총액</span>
              <span className="tnum text-[26px] font-bold text-fg">{won(total)}</span>
            </div>
            {note ? (
              <p className="mt-3 rounded-lg border border-alert/30 bg-alert/8 p-3 text-[12px] text-alert">
                {note} — 프로토타입으로 진행합니다.
              </p>
            ) : null}
            {!CHAIN_ENABLED ? (
              <p className="mt-3 text-[11px] leading-relaxed text-dim">
                컨트랙트 주소가 설정되지 않아 이 예치는 프로토타입으로 처리됩니다. 배포 후 실제
                트랜잭션으로 전환됩니다.
              </p>
            ) : null}
            <Button size="lg" className="mt-4 w-full" onClick={submit} disabled={busy || total === 0}>
              {busy ? "처리 중…" : CHAIN_ENABLED ? "지갑으로 서명하고 예치" : "예치 (프로토타입)"}
            </Button>
          </Card>
        </div>
      ) : null}

      <div className="flex justify-between">
        <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          이전
        </Button>
        {step < 2 ? (
          <Button variant="outline" onClick={() => setStep((s) => s + 1)}>
            다음
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/* ─────────────────────────── 캠페인 상세 · 운영 ─────────────────────────── */

function CheckList({checks}: {checks: RuleCheck[]}) {
  return (
    <ul className="space-y-1.5">
      {checks.map((c) => (
        <li key={c.ruleId} className="flex gap-2 text-[12px]">
          <span
            className={cx(
              "font-bold",
              c.state === "pass" ? "text-tide" : c.state === "fail" ? "text-alert" : "text-dim",
            )}
          >
            {c.state === "pass" ? "✓" : c.state === "fail" ? "✕" : "◷"}
          </span>
          <span className={c.state === "fail" ? "text-fg" : "text-muted"}>
            {c.text}
            {c.note ? <span className="ml-1 text-dim">— {c.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function TermRow({term}: {term: Term}) {
  return (
    <div className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-fg">{term.label}</span>
          <TrustBadge trust={term.trust} />
        </div>
        <span className="tnum text-[12px] text-muted">
          {won(term.spent)} <span className="text-dim">/ {won(term.budget)}</span>
        </span>
      </div>
      <div className="mt-2">
        <Meter value={term.spent} max={term.budget} />
      </div>
    </div>
  );
}

function Operations() {
  const {state, dispatch} = useDemo();
  const {campaign} = state;
  const pending = state.submissions.filter((s) => s.status === "draft_pending");
  const posted = state.submissions.filter((s) => s.status === "posted");
  const postTerm = campaign.terms.find((t) => t.kind === "post");
  const convTerm = campaign.terms.find((t) => t.kind === "conversion");
  const paidPost = (postTerm?.spent ?? 0) > 0;

  return (
    <div className="space-y-4 p-5">
      {/* 요약 */}
      <Card className="p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <div className="text-[11px] text-dim">{campaign.brand}</div>
            <div className="text-[16px] font-bold text-fg">{campaign.title}</div>
          </div>
          <TxBadge hash={campaign.txHash} />
        </div>

        <div className="mt-5 grid grid-cols-3 gap-4">
          {[
            {k: "예치", v: campaign.funded, tone: "text-fg"},
            {k: "집행", v: campaign.released, tone: "text-tide"},
            {k: "잔여", v: campaign.funded - campaign.released, tone: "text-muted"},
          ].map((s) => (
            <div key={s.k}>
              <div className="text-[11px] text-dim">{s.k}</div>
              <div className={cx("tnum text-[17px] font-bold", s.tone)}>{won(s.v)}</div>
            </div>
          ))}
        </div>
        <div className="mt-3">
          <Meter value={campaign.released} max={campaign.funded} />
        </div>
      </Card>

      {/* Term 소진 */}
      <Card className="divide-y divide-line">
        {campaign.terms.map((t) => (
          <TermRow key={t.id} term={t} />
        ))}
      </Card>

      {/* 사전승인 큐 */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-fg">사전승인 큐</span>
          <Tag tone={pending.length ? "mock" : "neutral"}>{pending.length}건 대기</Tag>
        </div>
        {pending.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line py-6 text-center text-[12px] text-dim">
            대기 중인 초안이 없습니다
          </p>
        ) : (
          pending.map((s) => {
            const inf = state.influencers.find((i) => i.id === s.influencerId);
            const blocking = s.checks.filter((c) => c.state === "fail").length;
            return (
              <div key={s.id} className="grid gap-4 lg:grid-cols-2">
                <div>
                  <div className="mb-2 text-[12px] text-dim">
                    {inf?.countryFlag} {inf?.handle}
                  </div>
                  <pre className="rounded-lg border border-line bg-ink/50 p-3 text-[12px] leading-relaxed whitespace-pre-wrap text-muted">
                    {s.body}
                  </pre>
                </div>
                <div>
                  <div className="mb-2 text-[12px] font-medium text-muted">브리프 대조</div>
                  <CheckList checks={s.checks} />
                  <div className="mt-4 flex gap-2">
                    <Button
                      size="sm"
                      disabled={blocking > 0}
                      onClick={() => dispatch({type: "APPROVE_DRAFT", submissionId: s.id})}
                    >
                      승인
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        dispatch({type: "REJECT_DRAFT", submissionId: s.id, reason: "브리프 규칙 미충족"})
                      }
                    >
                      수정 요청
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </Card>

      {/* 어테스터 동작 */}
      <Card className="p-5">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-fg">성과 검증 · 지급</span>
          <Tag tone="proto">프로토타입</Tag>
        </div>
        <p className="mb-4 text-[11px] leading-relaxed text-dim">
          실제로는 어테스터가 판정해 어테스테이션을 발급하고, 컨트랙트가 지급을 계산합니다. 여기서는
          그 트리거를 수동 버튼으로 대신합니다.
        </p>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-ink/40 p-3">
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-medium text-fg">게시 확인</div>
              <div className="text-[11px] text-dim">공개 URL · 신뢰도 최상</div>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={posted.length === 0 || paidPost || !postTerm}
              onClick={() => postTerm && dispatch({type: "PAY", termId: postTerm.id, units: 1})}
            >
              {paidPost ? "지급 완료" : "검증하고 지급"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-ink/40 p-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-medium text-fg">구매 전환</span>
                <Tag tone="mock">MOCK · M3 실연동</Tag>
              </div>
              <div className="text-[11px] text-dim">
                Shopify Order API · 누적 {state.conversions}건
              </div>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => dispatch({type: "ADD_CONVERSIONS", count: 32})}
            >
              +32건 유입
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={state.conversions === 0 || !convTerm}
              onClick={() => {
                if (!convTerm) return;
                dispatch({type: "PAY", termId: convTerm.id, units: state.conversions});
              }}
            >
              정산
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default function BrandConsole() {
  const {state} = useDemo();
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-ink">
      <WalletBar />
      <div className="flex-1 overflow-y-auto">
        {state.campaign.funded > 0 ? <Operations /> : <Wizard />}
      </div>
    </div>
  );
}
