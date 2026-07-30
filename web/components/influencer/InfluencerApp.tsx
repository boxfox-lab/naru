import {useEffect, useMemo, useRef, useState} from "react";
import {Button, Card, Input, Tag, Textarea, cx} from "../ui";
import TempGauge from "../TempGauge";
import {DISCOUNT_CODE, brl, checkBrief, useDemo, won} from "@/lib/demo/store";
import type {RuleCheck} from "@/lib/demo/types";

/** 초안 초기값 — 일부러 광고 표기(#ad)를 빼 뒀다. 사전승인 체크리스트가 이걸 잡아낸다 */
const DRAFT_SEED = `${DISCOUNT_CODE} 코드로 15% 할인!

한 달 써본 딥오션 세럼 후기예요. 비건 인증 받은 제품이라
민감성 피부인 저도 부담 없이 썼어요.

밤에 3방울씩, 건조한 부위 위주로 발랐습니다.`;

type Tab = "campaign" | "wallet" | "reputation";

function money(n: number) {
  return (
    <span className="tnum">
      {won(n)} <span className="text-[11px] text-dim">≈ {brl(n)}</span>
    </span>
  );
}

/* ─────────────────────────────── 로그인 ─────────────────────────────── */

function Login() {
  const {dispatch} = useDemo();
  const [email, setEmail] = useState("ana.luiza@example.com");
  const [busy, setBusy] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    // 실제로는 임베디드 지갑이 백그라운드에서 생성된다.
    // 화면에는 "지갑 생성 중"조차 쓰지 않는다 (UX.md §6)
    setTimeout(() => dispatch({type: "LOGIN", email}), 900);
  };

  return (
    <div className="flex h-full flex-col px-6 pt-16">
      <div className="mb-2 text-[13px] text-tide">물결 MULGYEOL</div>
      <h2 className="text-[24px] leading-snug font-bold">
        캠페인에
        <br />
        초대되었습니다
      </h2>
      <p className="mt-3 text-[13px] leading-relaxed text-muted">
        이메일만 입력하면 바로 시작합니다.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-3">
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="h-12"
          required
        />
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "들어가는 중…" : "계속"}
        </Button>
      </form>

      <p className="mt-auto pb-8 text-center text-[11px] leading-relaxed text-dim">
        지갑 설치나 시드 구문이 필요하지 않습니다.
        <br />
        <span className="opacity-70">데모 커스터디 · 제출 직후 실연동</span>
      </p>
    </div>
  );
}

/* ────────────────────────────── 캠페인 탭 ────────────────────────────── */

function CheckRow({check}: {check: RuleCheck}) {
  const icon = check.state === "pass" ? "✓" : check.state === "fail" ? "✕" : "◷";
  const tone =
    check.state === "pass" ? "text-tide" : check.state === "fail" ? "text-alert" : "text-dim";
  return (
    <li className="flex gap-2.5 text-[12px] leading-relaxed">
      <span className={cx("mt-px shrink-0 font-bold", tone)}>{icon}</span>
      <span className={check.state === "fail" ? "text-fg" : "text-muted"}>
        {check.text}
        {check.note ? <span className="ml-1 text-dim">— {check.note}</span> : null}
      </span>
    </li>
  );
}

function CampaignTab() {
  const {state, dispatch, me, eligibility, joined, mySubmission} = useDemo();
  const {campaign} = state;
  const [draft, setDraft] = useState(DRAFT_SEED);
  const [url, setUrl] = useState("");

  const liveChecks = useMemo(() => checkBrief(draft, campaign), [draft, campaign]);
  const failing = liveChecks.filter((c) => c.state === "fail").length;

  if (!me) return null;

  const total = campaign.terms.reduce((s, t) => s + t.unitPrice * (t.kind === "post" ? 1 : 0), 0);

  return (
    <div className="space-y-4 px-5 py-5">
      {/* 캠페인 카드 */}
      <Card className="overflow-hidden">
        <div className="border-b border-line bg-surface-2 px-4 py-3">
          <div className="text-[11px] text-dim">{campaign.brand}</div>
          <div className="mt-0.5 text-[15px] font-bold">{campaign.title}</div>
        </div>
        <div className="px-4 py-4">
          <div className="text-[11px] text-dim">게시 시 즉시 지급</div>
          <div className="mt-1 text-[26px] leading-none font-bold text-tide">{won(total)}</div>
          <div className="mt-1 text-[12px] text-dim">≈ {brl(total)}</div>

          <ul className="mt-4 space-y-2 border-t border-line pt-4 text-[12px]">
            {campaign.terms.map((t) => (
              <li key={t.id} className="flex items-baseline justify-between gap-3">
                <span className="text-muted">{t.label}</span>
                <span className="tnum shrink-0 text-fg">
                  {won(t.unitPrice)}
                  <span className="text-dim"> / {t.unitLabel}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {/* 자격 배지 */}
      <Card className="p-4">
        <div className="mb-3 text-[12px] font-semibold text-muted">참여 자격</div>
        <ul className="space-y-2">
          {eligibility.checks.map((c) => (
            <li key={c.label} className="flex items-center justify-between gap-3 text-[12px]">
              <span className="text-muted">{c.label}</span>
              <span className={cx("tnum flex items-center gap-1.5", c.ok ? "text-tide" : "text-alert")}>
                {c.value} <span className="font-bold">{c.ok ? "✓" : "✕"}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      {!joined ? (
        <Button
          size="lg"
          className="w-full"
          disabled={!eligibility.ok}
          onClick={() => dispatch({type: "JOIN"})}
        >
          {eligibility.ok ? "참여하기" : "자격 미달"}
        </Button>
      ) : null}

      {/* 초안 제출 */}
      {joined && (!mySubmission || mySubmission.status === "draft_rejected") ? (
        <Card className="p-4">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[12px] font-semibold text-muted">초안 사전승인 요청</span>
            <Tag tone={failing ? "bad" : "good"}>{failing ? `${failing}건 수정 필요` : "규칙 충족"}</Tag>
          </div>
          <p className="mb-3 text-[11px] leading-relaxed text-dim">
            올리기 전에 검토받습니다. 만들고도 못 받는 일이 없도록.
          </p>

          {mySubmission?.rejectReason ? (
            <div className="mb-3 rounded-lg border border-alert/30 bg-alert/8 p-3 text-[12px] text-alert">
              반려: {mySubmission.rejectReason}
            </div>
          ) : null}

          <Textarea rows={7} value={draft} onChange={(e) => setDraft(e.target.value)} />

          <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
            {liveChecks.map((c) => (
              <CheckRow key={c.ruleId} check={c} />
            ))}
          </ul>

          <Button
            className="mt-4 w-full"
            disabled={failing > 0}
            onClick={() => dispatch({type: "SUBMIT_DRAFT", body: draft})}
          >
            사전승인 요청
          </Button>
        </Card>
      ) : null}

      {mySubmission?.status === "draft_pending" ? (
        <Card className="p-4 text-center">
          <div className="text-[13px] font-semibold text-lantern">검토 중</div>
          <p className="mt-1.5 text-[12px] text-dim">브랜드가 초안을 확인하고 있습니다.</p>
        </Card>
      ) : null}

      {mySubmission?.status === "draft_approved" ? (
        <Card className="border-tide/30 p-4">
          <div className="text-[13px] font-semibold text-tide">✓ 승인되었습니다</div>
          <p className="mt-1.5 mb-3 text-[12px] leading-relaxed text-muted">
            이대로 게시한 뒤 URL을 붙여넣으세요.
          </p>
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://instagram.com/p/…"
          />
          <Button
            className="mt-3 w-full"
            disabled={!url.trim()}
            onClick={() => dispatch({type: "SUBMIT_POST", url})}
          >
            게시 URL 제출
          </Button>
        </Card>
      ) : null}

      {mySubmission?.status === "posted" ? (
        <Card className="p-4">
          <div className="text-[13px] font-semibold text-fg">게시 확인 대기</div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted break-all">{mySubmission.postUrl}</p>
        </Card>
      ) : null}
    </div>
  );
}

/* ─────────────────────────────── 지갑 탭 ─────────────────────────────── */

function useCountUp(value: number) {
  const [display, setDisplay] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const t0 = performance.now();
    const dur = 900;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(start + (value - start) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return display;
}

function WalletTab() {
  const {state, myBalance, me} = useDemo();
  const shown = useCountUp(myBalance);
  const mine = state.payouts.filter((p) => p.influencerId === me?.id);

  return (
    <div className="px-5 py-6">
      <div className="text-[12px] text-dim">받은 금액</div>
      <div className="tnum mt-1 text-[38px] leading-none font-bold text-fg">{won(shown)}</div>
      <div className="mt-1.5 text-[13px] text-dim">≈ {brl(shown)}</div>

      <Button variant="outline" className="mt-5 w-full" disabled={myBalance === 0}>
        출금하기
      </Button>

      <div className="mt-7">
        <div className="mb-3 text-[12px] font-semibold text-muted">내역</div>
        {mine.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-[12px] text-dim">
            아직 지급 내역이 없습니다
          </p>
        ) : (
          <ul className="space-y-2">
            {mine
              .slice()
              .reverse()
              .map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
                  <div>
                    <div className="text-[13px] font-medium text-fg">{p.termLabel}</div>
                    <div className="text-[11px] text-dim">
                      {p.units}
                      {p.units > 1 ? "건" : "건"} 검증됨
                    </div>
                  </div>
                  <div className="tnum text-[14px] font-semibold text-tide">+{won(p.amount)}</div>
                </li>
              ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────── 평판 탭 ─────────────────────────────── */

function ReputationTab() {
  const {me, state} = useDemo();
  if (!me) return null;
  const attested = state.payouts.filter((p) => p.influencerId === me.id);

  return (
    <div className="space-y-4 px-5 py-6">
      <Card className="p-5">
        <div className="mb-4 flex items-center gap-3">
          <div
            className="grid size-11 place-items-center rounded-full text-[15px] font-bold text-ink"
            style={{background: `hsl(${me.hue} 60% 62%)`}}
          >
            {me.name[0]}
          </div>
          <div>
            <div className="text-[14px] font-bold">{me.name}</div>
            <div className="text-[12px] text-dim">
              {me.handle} · {me.countryFlag} {me.city}
            </div>
          </div>
        </div>
        <TempGauge temp={me.temp} />
      </Card>

      <div className="grid grid-cols-3 gap-2">
        {[
          {k: "완료 캠페인", v: `${me.completed + attested.length}`},
          {k: "유지율", v: `${me.retentionRate}%`},
          {k: "팔로워", v: me.followers.toLocaleString()},
        ].map((s) => (
          <Card key={s.k} className="p-3 text-center">
            <div className="tnum text-[15px] font-bold text-fg">{s.v}</div>
            <div className="mt-1 text-[10px] text-dim">{s.k}</div>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="mb-1 text-[12px] font-semibold text-muted">카테고리</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {me.categories.map((c) => (
            <Tag key={c} tone="neutral">
              {c}
            </Tag>
          ))}
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[12px] font-semibold text-muted">성과 어테스테이션</span>
          <Tag tone="proto">프로토타입</Tag>
        </div>
        {attested.length === 0 ? (
          <p className="py-4 text-center text-[12px] text-dim">아직 발급된 기록이 없습니다</p>
        ) : (
          <ul className="space-y-2">
            {attested.map((p) => (
              <li key={p.id} className="rounded-lg border border-line bg-ink/40 px-3 py-2">
                <div className="text-[12px] text-fg">{p.termLabel} 이행 확인</div>
                <div className="font-mono text-[10px] text-dim">naru.{p.termId.replace("term_", "")}.v1</div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-dim">
          이 기록은 Naru와 독립적으로 존재합니다. 서비스를 떠나도 남습니다.
        </p>
      </Card>
    </div>
  );
}

/* ─────────────────────────────── 셸 ─────────────────────────────── */

const TABS: {id: Tab; label: string}[] = [
  {id: "campaign", label: "캠페인"},
  {id: "wallet", label: "지갑"},
  {id: "reputation", label: "내 평판"},
];

export default function InfluencerApp() {
  const {state, myBalance} = useDemo();
  const [tab, setTab] = useState<Tab>("campaign");
  const prevBalance = useRef(myBalance);

  // 입금이 발생하면 지갑 탭으로 자동 전환 — 스플릿 뷰의 하이라이트
  useEffect(() => {
    if (myBalance > prevBalance.current) setTab("wallet");
    prevBalance.current = myBalance;
  }, [myBalance]);

  if (!state.session) return <Login />;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto">
        {tab === "campaign" ? <CampaignTab /> : null}
        {tab === "wallet" ? <WalletTab /> : null}
        {tab === "reputation" ? <ReputationTab /> : null}
      </div>
      <nav className="flex shrink-0 border-t border-line bg-surface">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              "flex-1 py-3 text-[12px] font-medium transition-colors",
              tab === t.id ? "text-tide" : "text-dim hover:text-muted",
            )}
          >
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
