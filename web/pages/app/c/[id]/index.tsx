import {useRouter} from "next/router";
import AppShell from "@/components/app/AppShell";
import PhoneFrame from "@/components/PhoneFrame";
import InfluencerApp from "@/components/influencer/InfluencerApp";
import {Button, Card, Meter, Tag, TrustBadge, TxBadge, cx} from "@/components/ui";
import {useApp, won} from "@/lib/demo/store";
import type {RuleCheck, Term} from "@/lib/demo/types";

function CheckList({checks}: {checks: RuleCheck[]}) {
  return (
    <ul className="space-y-1.5">
      {checks.map((c) => (
        <li key={c.ruleId} className="flex gap-2 text-[12px] leading-relaxed">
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
  const paid = term.unitPrice > 0 ? Math.round(term.spent / term.unitPrice) : 0;
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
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
      <div className="mt-1.5 text-[11px] text-dim">
        {paid}
        {term.unitLabel} 지급됨 · 확인 방법 {term.source}
      </div>
    </div>
  );
}

export default function CampaignDetailPage() {
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";
  const {state, campaignById, dispatch, ready} = useApp();
  const campaign = campaignById(id);

  if (!ready) return <AppShell wide>{null}</AppShell>;
  if (!campaign) {
    return (
      <AppShell title="캠페인을 찾을 수 없습니다" back={{href: "/app", label: "캠페인 목록"}} wide>
        <Card className="p-8 text-center text-[14px] text-muted">주소를 확인해 주세요.</Card>
      </AppShell>
    );
  }

  const pending = state.submissions.filter(
    (s) => s.campaignId === campaign.id && s.status === "draft_pending",
  );
  const posted = state.submissions.filter(
    (s) => s.campaignId === campaign.id && s.status === "posted",
  );
  const joined = state.participations.filter((p) => p.campaignId === campaign.id);
  const conversions = state.conversions[campaign.id] ?? 0;

  const postTerm = campaign.terms.find((t) => t.kind === "post");
  const convTerm = campaign.terms.find((t) => t.kind === "conversion");
  const postPaid = (postTerm?.spent ?? 0) > 0;

  return (
    <AppShell title={campaign.title} back={{href: "/app", label: "캠페인 목록"}} wide>
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          {/* 요약 */}
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Tag tone="good">진행 중</Tag>
                <span className="text-[12px] text-dim">
                  {campaign.product} · 참여 {joined.length}명
                </span>
              </div>
              <TxBadge hash={campaign.txHash} />
            </div>

            <div className="mt-6 grid grid-cols-3 gap-5">
              {[
                {k: "예치", v: campaign.funded, tone: "text-fg"},
                {k: "집행", v: campaign.released, tone: "text-tide"},
                {k: "남은 금액", v: campaign.funded - campaign.released, tone: "text-muted"},
              ].map((s) => (
                <div key={s.k}>
                  <div className="text-[12px] text-dim">{s.k}</div>
                  <div className={cx("tnum mt-0.5 text-[20px] font-bold", s.tone)}>{won(s.v)}</div>
                </div>
              ))}
            </div>
            <div className="mt-4">
              <Meter value={campaign.released} max={campaign.funded} />
            </div>
          </Card>

          {/* 지급 항목 */}
          <Card className="divide-y divide-line">
            <div className="px-5 py-3 text-[13px] font-semibold text-fg">지급 항목</div>
            {campaign.terms.map((t) => (
              <TermRow key={t.id} term={t} />
            ))}
          </Card>

          {/* 검토 대기 */}
          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[15px] font-bold text-fg">올리기 전 검토 요청</span>
              <Tag tone={pending.length ? "mock" : "neutral"}>{pending.length}건</Tag>
            </div>

            {pending.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line py-10 text-center text-[13px] text-dim">
                검토를 기다리는 초안이 없습니다
              </p>
            ) : (
              pending.map((s) => {
                const inf = state.influencers.find((i) => i.id === s.influencerId);
                const blocking = s.checks.filter((c) => c.state === "fail").length;
                return (
                  <div key={s.id} className="grid gap-5 lg:grid-cols-2">
                    <div>
                      <div className="mb-2 text-[12px] text-muted">
                        {inf?.countryFlag} {inf?.handle}
                      </div>
                      <pre className="rounded-lg border border-line bg-ink/50 p-4 text-[12px] leading-relaxed whitespace-pre-wrap text-muted">
                        {s.body}
                      </pre>
                    </div>
                    <div>
                      <div className="mb-2 text-[12px] font-medium text-muted">요청사항 대조</div>
                      <CheckList checks={s.checks} />
                      <div className="mt-5 flex gap-2">
                        <Button
                          disabled={blocking > 0}
                          onClick={() => dispatch({type: "APPROVE_DRAFT", submissionId: s.id})}
                        >
                          승인
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() =>
                            dispatch({
                              type: "REJECT_DRAFT",
                              submissionId: s.id,
                              reason: "요청사항을 다시 확인해 주세요",
                            })
                          }
                        >
                          수정 요청
                        </Button>
                      </div>
                      {blocking > 0 ? (
                        <p className="mt-3 text-[11px] text-dim">
                          충족하지 못한 항목이 있어 승인할 수 없습니다.
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </Card>

          {/* 성과 확인 */}
          <Card className="p-6">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[15px] font-bold text-fg">성과 확인 · 지급</span>
              <Tag tone="proto">수동 트리거</Tag>
            </div>
            <p className="mb-5 text-[12px] leading-relaxed text-dim">
              실제로는 성과가 확인되는 즉시 자동으로 지급됩니다. 여기서는 확인 시점을 버튼으로 대신합니다.
            </p>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-ink/40 p-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-fg">게시물 확인</div>
                  <div className="text-[11px] text-dim">
                    {posted.length > 0 ? `${posted.length}건 제출됨` : "제출된 게시물 없음"} · 공개 URL
                  </div>
                </div>
                <Button
                  variant="outline"
                  disabled={posted.length === 0 || postPaid || !postTerm}
                  onClick={() =>
                    postTerm &&
                    dispatch({type: "PAY", campaignId: campaign.id, termId: postTerm.id, units: 1})
                  }
                >
                  {postPaid ? "지급 완료" : "확인하고 지급"}
                </Button>
              </div>

              {convTerm ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-ink/40 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium text-fg">할인코드 주문</span>
                      <Tag tone="mock">주문 데이터 목업</Tag>
                    </div>
                    <div className="text-[11px] text-dim">
                      {campaign.discountCode || "코드 미설정"} · 누적 {conversions}건
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    onClick={() => dispatch({type: "ADD_CONVERSIONS", campaignId: campaign.id, count: 32})}
                  >
                    주문 +32
                  </Button>
                  <Button
                    variant="outline"
                    disabled={conversions === 0}
                    onClick={() =>
                      dispatch({
                        type: "PAY",
                        campaignId: campaign.id,
                        termId: convTerm.id,
                        units: conversions,
                      })
                    }
                  >
                    정산
                  </Button>
                </div>
              ) : null}
            </div>
          </Card>
        </div>

        {/* 인플루언서가 보는 화면 */}
        <div className="flex flex-col items-center">
          <div className="mb-4 w-full max-w-[360px] rounded-lg border border-line bg-surface px-4 py-3">
            <p className="text-[12px] font-semibold text-fg">인플루언서에게는 이렇게 보입니다</p>
            <p className="mt-1 text-[11px] leading-relaxed text-dim">
              지갑·가스·서명이 한 번도 등장하지 않습니다.
            </p>
          </div>
          <PhoneFrame>
            <InfluencerApp campaignId={campaign.id} />
          </PhoneFrame>
        </div>
      </div>
    </AppShell>
  );
}
