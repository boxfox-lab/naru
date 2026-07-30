import {useEffect, useMemo, useRef, useState} from "react";
import {Button, Card, Input, Tag, Textarea, cx} from "../ui";
import TempGauge from "../TempGauge";
import {brl, checkBrief, useApp, useInfluencerView, won} from "@/lib/demo/store";
import type {Campaign, RuleCheck} from "@/lib/demo/types";

type Tab = "campaign" | "wallet" | "reputation";

/** 초안 초기값 — 일부러 광고 표기를 빼 뒀다. 검토 체크리스트가 이걸 잡아낸다 */
function seedDraft(campaign: Campaign) {
  const code = campaign.discountCode || "코드";
  return `${code} 코드로 15% 할인!

한 달 써본 ${campaign.product || "제품"} 후기예요. 비건 인증 받은 제품이라
민감성 피부인 저도 부담 없이 썼어요.

밤에 3방울씩, 건조한 부위 위주로 발랐습니다.`;
}

/* ─────────────────────────────── 로그인 ─────────────────────────────── */

function Login({brandName}: {brandName: string}) {
  const {dispatch} = useApp();
  const [email, setEmail] = useState("ana.luiza@example.com");
  const [busy, setBusy] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    // 임베디드 지갑은 뒤에서 만들어진다. 화면에는 언급조차 하지 않는다
    setTimeout(() => dispatch({type: "LOGIN", email}), 800);
  };

  return (
    <div className="flex h-full flex-col px-6 pt-14">
      <div className="mb-2 text-[13px] text-tide">{brandName}</div>
      <h2 className="text-[23px] leading-snug font-bold">
        캠페인에
        <br />
        초대되었습니다
      </h2>
      <p className="mt-3 text-[13px] leading-relaxed text-muted">
        이메일만 넣으면 바로 시작합니다.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-3">
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-12"
          required
        />
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "들어가는 중…" : "계속"}
        </Button>
      </form>

      <p className="mt-auto pb-8 text-center text-[11px] leading-relaxed text-dim">
        앱 설치나 복잡한 설정이 필요하지 않습니다.
      </p>
    </div>
  );
}

/* ────────────────────────────── 캠페인 탭 ────────────────────────────── */

function CheckRow({check}: {check: RuleCheck}) {
  const icon = check.state === "pass" ? "✓" : check.state === "fail" ? "✕" : "◷";
  const tone = check.state === "pass" ? "text-tide" : check.state === "fail" ? "text-alert" : "text-dim";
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

function CampaignTab({campaign}: {campaign: Campaign}) {
  const {dispatch} = useApp();
  const {eligibility, joined, submission} = useInfluencerView(campaign.id);
  const [draft, setDraft] = useState(() => seedDraft(campaign));
  const [url, setUrl] = useState("");

  const checks = useMemo(() => checkBrief(draft, campaign), [draft, campaign]);
  const failing = checks.filter((c) => c.state === "fail").length;
  const headline = campaign.terms.find((t) => t.kind === "post")?.unitPrice ?? campaign.terms[0]?.unitPrice ?? 0;

  return (
    <div className="space-y-4 px-5 py-5">
      <Card className="overflow-hidden">
        <div className="border-b border-line bg-surface-2 px-4 py-3">
          <div className="text-[11px] text-dim">{campaign.brand}</div>
          <div className="mt-0.5 text-[15px] leading-snug font-bold">{campaign.title}</div>
        </div>
        <div className="px-4 py-4">
          <div className="text-[11px] text-dim">올리면 바로 받는 금액</div>
          <div className="mt-1 text-[26px] leading-none font-bold text-tide">{won(headline)}</div>
          <div className="mt-1 text-[12px] text-dim">≈ {brl(headline)}</div>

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

      <Card className="p-4">
        <div className="mb-3 text-[12px] font-semibold text-muted">참여 조건</div>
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
          onClick={() => dispatch({type: "JOIN", campaignId: campaign.id})}
        >
          {eligibility.ok ? "참여하기" : "조건에 맞지 않습니다"}
        </Button>
      ) : null}

      {joined && (!submission || submission.status === "draft_rejected") ? (
        <Card className="p-4">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-muted">올리기 전 검토받기</span>
            <Tag tone={failing ? "bad" : "good"}>{failing ? `${failing}곳 고쳐주세요` : "괜찮아요"}</Tag>
          </div>
          <p className="mb-3 text-[11px] leading-relaxed text-dim">
            먼저 확인받으면, 만들고도 못 받는 일이 없습니다.
          </p>

          {submission?.rejectReason ? (
            <div className="mb-3 rounded-lg border border-alert/30 bg-alert/8 p-3 text-[12px] text-alert">
              {submission.rejectReason}
            </div>
          ) : null}

          <Textarea rows={7} value={draft} onChange={(e) => setDraft(e.target.value)} />

          <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
            {checks.map((c) => (
              <CheckRow key={c.ruleId} check={c} />
            ))}
          </ul>

          <Button
            className="mt-4 w-full"
            disabled={failing > 0}
            onClick={() => dispatch({type: "SUBMIT_DRAFT", campaignId: campaign.id, body: draft})}
          >
            검토 요청
          </Button>
        </Card>
      ) : null}

      {submission?.status === "draft_pending" ? (
        <Card className="p-4 text-center">
          <div className="text-[13px] font-semibold text-lantern">확인 중이에요</div>
          <p className="mt-1.5 text-[12px] text-dim">브랜드가 초안을 보고 있습니다.</p>
        </Card>
      ) : null}

      {submission?.status === "draft_approved" ? (
        <Card className="border-tide/30 p-4">
          <div className="text-[13px] font-semibold text-tide">✓ 이대로 올리시면 됩니다</div>
          <p className="mt-1.5 mb-3 text-[12px] leading-relaxed text-muted">
            게시한 뒤 주소를 붙여넣어 주세요.
          </p>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://instagram.com/p/…" />
          <Button
            className="mt-3 w-full"
            disabled={!url.trim()}
            onClick={() => dispatch({type: "SUBMIT_POST", url})}
          >
            주소 보내기
          </Button>
        </Card>
      ) : null}

      {submission?.status === "posted" ? (
        <Card className="p-4">
          <div className="text-[13px] font-semibold text-fg">확인을 기다리는 중</div>
          <p className="mt-1.5 text-[12px] leading-relaxed break-all text-muted">{submission.postUrl}</p>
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
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 900);
      setDisplay(Math.round(start + (value - start) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return display;
}

function WalletTab({campaignId}: {campaignId: string}) {
  const {state} = useApp();
  const {balance, me} = useInfluencerView(campaignId);
  const shown = useCountUp(balance);
  const mine = state.payouts.filter((p) => p.influencerId === me?.id);

  return (
    <div className="px-5 py-6">
      <div className="text-[12px] text-dim">받은 금액</div>
      <div className="tnum mt-1 text-[36px] leading-none font-bold text-fg">{won(shown)}</div>
      <div className="mt-1.5 text-[13px] text-dim">≈ {brl(shown)}</div>

      <Button variant="outline" className="mt-5 w-full" disabled={balance === 0}>
        내 계좌로 보내기
      </Button>

      <div className="mt-7">
        <div className="mb-3 text-[12px] font-semibold text-muted">내역</div>
        {mine.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-[12px] text-dim">
            아직 받은 돈이 없습니다
          </p>
        ) : (
          <ul className="space-y-2">
            {mine
              .slice()
              .reverse()
              .map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2.5"
                >
                  <div>
                    <div className="text-[13px] font-medium text-fg">{p.termLabel}</div>
                    <div className="text-[11px] text-dim">{p.units}건 확인됨</div>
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

function ReputationTab({campaignId}: {campaignId: string}) {
  const {state} = useApp();
  const {me} = useInfluencerView(campaignId);
  if (!me) return null;
  const records = state.payouts.filter((p) => p.influencerId === me.id);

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
          {k: "완료", v: `${me.completed + records.length}건`},
          {k: "유지율", v: `${me.retentionRate}%`},
          {k: "팔로워", v: me.followers.toLocaleString()},
        ].map((s) => (
          <Card key={s.k} className="p-3 text-center">
            <div className="tnum text-[14px] font-bold text-fg">{s.v}</div>
            <div className="mt-1 text-[10px] text-dim">{s.k}</div>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-muted">쌓인 기록</span>
          <Tag tone="proto">프로토타입</Tag>
        </div>
        {records.length === 0 ? (
          <p className="py-4 text-center text-[12px] text-dim">아직 기록이 없습니다</p>
        ) : (
          <ul className="space-y-2">
            {records.map((p) => (
              <li key={p.id} className="rounded-lg border border-line bg-ink/40 px-3 py-2">
                <div className="text-[12px] text-fg">{p.termLabel} 완료</div>
                <div className="font-mono text-[10px] text-dim">
                  naru.{p.termId.replace("term_", "")}.v1
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-dim">
          이 기록은 Naru를 떠나도 남습니다. 다음 브랜드에게 그대로 보여줄 수 있습니다.
        </p>
      </Card>
    </div>
  );
}

/* ─────────────────────────────── 셸 ─────────────────────────────── */

const TABS: {id: Tab; label: string}[] = [
  {id: "campaign", label: "캠페인"},
  {id: "wallet", label: "받은 돈"},
  {id: "reputation", label: "내 기록"},
];

export default function InfluencerApp({campaignId}: {campaignId?: string}) {
  const {state} = useApp();
  const {campaign, balance} = useInfluencerView(campaignId);
  const [tab, setTab] = useState<Tab>("campaign");
  const prev = useRef(balance);

  // 돈이 들어오면 지갑 탭으로 넘어간다
  useEffect(() => {
    if (balance > prev.current) setTab("wallet");
    prev.current = balance;
  }, [balance]);

  if (!campaign) {
    return (
      <div className="grid h-full place-items-center px-8 text-center text-[13px] leading-relaxed text-dim">
        아직 초대받은 캠페인이 없습니다
      </div>
    );
  }

  if (!state.session) return <Login brandName={campaign.brand} />;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto">
        {tab === "campaign" ? <CampaignTab campaign={campaign} /> : null}
        {tab === "wallet" ? <WalletTab campaignId={campaign.id} /> : null}
        {tab === "reputation" ? <ReputationTab campaignId={campaign.id} /> : null}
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
