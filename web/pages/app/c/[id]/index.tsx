import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import AppShell from "@/components/app/AppShell";
import ParticipantCard from "@/components/app/campaign/ParticipantCard";
import PublishMetaCard from "@/components/app/campaign/PublishMetaCard";
import TermRow from "@/components/app/campaign/TermRow";
import {Button, Card, Meter, Tag, TxBadge, cx} from "@/components/ui";
import {shortBrief} from "@/lib/core/brief";
import {RULE_TONE} from "@/lib/core/labels";
import {isMine, useApp, useCampaignView} from "@/lib/core/store";
import {formatAmount, formatUnits, resolveToken, won} from "@/lib/core/tokens";
import type {CampaignStatus} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {platformName} from "@/lib/i18n/format";

/** 이름은 사전에 있다 (`t.app.shared.status`) */
const STATUS_TONE: Record<CampaignStatus, "good" | "mock" | "neutral" | "proto"> = {
  draft: "proto",
  funding: "mock",
  active: "good",
  closed: "neutral",
};

export default function CampaignDetailPage() {
  const t = useT();
  const C = t.app.campaign;
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";
  const {state, dispatch, ready} = useApp();
  const view = useCampaignView(id);
  const [openId, setOpenId] = useState<string | null>(null);

  // 검토가 끝나면 패널을 접는다 — 승인한 초안이 계속 펼쳐져 있으면 다음 할 일이 안 보인다
  const stillPending = view?.participants.some(
    (p) => p.influencer.id === openId && p.stage === "review",
  );
  useEffect(() => {
    if (openId && !stillPending) setOpenId(null);
  }, [openId, stillPending]);

  if (!ready) return <AppShell>{null}</AppShell>;
  /* 남의 캠페인은 주소를 알아도 열리지 않는다. 기준은 예치한 지갑이다 (`myCampaigns`) */
  if (!view || !isMine(state, view.campaign)) {
    return (
      <AppShell title={C.notFound} back={{href: "/app", label: C.backToList}}>
        <Card className="p-8 text-center text-[14px] text-muted">{C.notFoundBody}</Card>
      </AppShell>
    );
  }

  const {campaign, participants, termStats, postTerm, convTerm} = view;
  const funded = campaign.status === "active" || campaign.status === "closed";
  const token = resolveToken(campaign.token, campaign.tokenRate);

  return (
    <AppShell title={campaign.title} back={{href: "/app", label: C.backToList}}>
      <div className="grid gap-8">
        <div className="min-w-0 space-y-5">
          {/* 아직 예치 전이면 다른 건 아무 의미가 없다. 이것부터 띄운다 */}
          {!funded ? (
            <Card className="flex flex-wrap items-center justify-between gap-4 border border-lantern/30 bg-lantern/6 p-5">
              <div>
                <p className="text-[14px] font-bold text-fg">{C.needsFunding.title}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">
                  {C.needsFunding.body1}
                  <br />
                  {C.needsFunding.body2}
                </p>
              </div>
              <Link href={`/app/c/${campaign.id}/fund`}>
                <Button>{C.needsFunding.cta(formatUnits(view.budget, token))}</Button>
              </Link>
            </Card>
          ) : null}

          {/* 예치는 됐는데 제목·규칙이 체인에 없다. 그러면 크리에이터 목록에 안 뜬다 */}
          {funded && campaign.onchainId != null && campaign.metaMissing ? (
            <PublishMetaCard campaign={campaign} />
          ) : null}

          {/* 요약 */}
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Tag tone={STATUS_TONE[campaign.status]}>{t.app.shared.status[campaign.status]}</Tag>
                <span className="text-[12px] text-dim">
                  {campaign.product} · {C.summary.joined(participants.length)}
                </span>
              </div>
              <TxBadge hash={campaign.txHash} />
            </div>

            {/* 360px에서 3단이면 칸당 77px인데 ₩2,130,000은 108px를 먹는다 */}
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5">
              {[
                {k: C.summary.funded, v: campaign.funded, tone: "text-fg"},
                {k: C.summary.released, v: campaign.released, tone: "text-tide"},
                {k: C.summary.remaining, v: view.remaining, tone: "text-muted"},
              ].map((s) => (
                <div key={s.k}>
                  <div className="text-[12px] text-dim">{s.k}</div>
                  <div className={cx("tnum mt-0.5 text-[18px] font-bold sm:text-[20px]", s.tone)}>
                    {formatAmount(s.v, token)}
                  </div>
                  {token.krw === 1 ? null : (
                    <div className="tnum mt-0.5 text-[11px] text-dim">≈ {won(s.v * token.krw)}</div>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-4">
              <Meter value={campaign.released} max={campaign.funded || view.budget} />
            </div>
            {/* 컨트랙트가 잠근 건 토큰 수량이다. 원화는 환산 표시다 */}
            {funded && token.kind !== "krw" ? (
              <p className="tnum mt-2.5 text-[11px] text-dim">
                {C.summary.onchainLine(
                  formatUnits(campaign.funded, token),
                  formatUnits(campaign.released, token),
                  formatUnits(view.remaining, token),
                )}
              </p>
            ) : null}

            {/* 모델에는 있는데 그동안 화면에 없던 기간들 */}
            <dl className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-4">
              {[
                [
                  C.summary.deadline,
                  funded
                    ? C.summary.deadlineLeft(view.daysLeft)
                    : C.summary.deadlineDays(campaign.deadlineDays),
                ],
                [C.summary.grace, C.summary.days(campaign.claimGraceDays)],
                [C.summary.dispute, C.summary.days(campaign.disputeWindowDays)],
                [C.summary.token, token.symbol],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11px] text-dim">{k}</dt>
                  <dd className="tnum mt-0.5 text-[13px] text-fg">{v}</dd>
                </div>
              ))}
            </dl>

            {funded ? (
              <p className="mt-4 text-[11px] leading-relaxed text-dim">
                {C.summary.refundNote(formatAmount(view.remaining, token))}
              </p>
            ) : null}
          </Card>

          {/* 지급 항목 */}
          <Card className="divide-y divide-line">
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-[13px] font-semibold text-fg">{C.terms.title}</span>
              <span className="text-[11px] text-dim">{C.terms.count(campaign.terms.length)}</span>
            </div>
            {termStats.map((s) => (
              <TermRow
                key={s.term.id}
                stat={s}
                token={token}
                platform={platformName(t, campaign.eligibility.platform)}
              />
            ))}
          </Card>

          {/* 참여자 */}
          <Card className="divide-y divide-line">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <span className="text-[13px] font-semibold text-fg">
                {C.participants.title(participants.length)}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {view.pendingReview > 0 ? (
                  <Tag tone="mock">{C.participants.pendingReview(view.pendingReview)}</Tag>
                ) : null}
                {view.awaitingPayout > 0 ? (
                  <Tag tone="mock">{C.participants.awaitingPayout(view.awaitingPayout)}</Tag>
                ) : null}
                {view.unsettledConversions > 0 ? (
                  <Tag tone="neutral">{C.participants.unsettled(view.unsettledConversions)}</Tag>
                ) : null}
              </div>
            </div>

            {participants.length === 0 ? (
              <p className="px-5 py-12 text-center text-[13px] text-dim">
                {funded ? C.participants.emptyFunded : C.participants.emptyUnfunded}
              </p>
            ) : (
              participants.map((row) => (
                <ParticipantCard
                  key={row.influencer.id}
                  row={row}
                  campaignId={campaign.id}
                  token={token}
                  onchainId={campaign.onchainId}
                  postTermId={postTerm?.id}
                  convTermId={convTerm?.id}
                  open={openId === row.influencer.id}
                  onToggle={() =>
                    setOpenId((cur) => (cur === row.influencer.id ? null : row.influencer.id))
                  }
                />
              ))
            )}
          </Card>

          {/*
            "전환 +8" 버튼이 여기 있었다 — 광고주가 눌러서 주문 수를 늘리는 장치였다.
            실제 유입은 상점이 보내와야 하는 값이라 그건 시연 도구였을 뿐이고,
            누르면 지급까지 이어져서 안 일어난 성과로 돈이 나갔다 (2026-08-05에 지웠다).
            상점 연동이 붙으면 그 웹훅이 이 자리를 대신한다.
          */}

          {/* 잠긴 요청사항 — 만들 때 정하고 나면 다시 볼 데가 없었다 */}
          <Card className="p-6">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[15px] font-bold text-fg">{C.brief.title}</span>
              <span className="font-mono text-[11px] text-dim">briefHash {shortBrief(campaign.briefHash)}</span>
            </div>
            <p className="mb-4 text-[12px] leading-relaxed text-muted">
              {C.brief.note}
            </p>
            <ul className="space-y-2">
              {campaign.rules.map((r) => (
                <li key={r.id} className="flex items-start gap-2.5 text-[13px] leading-relaxed">
                  <Tag tone={RULE_TONE[r.kind]}>{t.common.rule[r.kind]}</Tag>
                  <span className="text-muted">{r.text}</span>
                </li>
              ))}
            </ul>
          </Card>

          {/* 참여 조건 */}
          <Card className="p-6">
            <div className="mb-4 text-[15px] font-bold text-fg">{C.gates.title}</div>
            <dl className="grid gap-4 sm:grid-cols-4">
              {[
                [C.gates.access, t.common.access[campaign.access]],
                [C.gates.temp, C.gates.tempValue(campaign.eligibility.minTemp)],
                [
                  C.gates.followers,
                  C.gates.followersValue(campaign.eligibility.minFollowers.toLocaleString("en-US")),
                ],
                [
                  C.gates.categoryPlatform,
                  `${campaign.eligibility.category} · ${platformName(t, campaign.eligibility.platform)}`,
                ],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11px] text-dim">{k}</dt>
                  <dd className="mt-0.5 text-[13px] text-fg">{v}</dd>
                </div>
              ))}
            </dl>
            {campaign.access === "allowlist" ? (
              <p className="mt-4 border-t border-line pt-4 text-[12px] text-muted">
                {C.gates.allowlistNote(campaign.allowlist.length)}
              </p>
            ) : null}
          </Card>
        </div>

      </div>
    </AppShell>
  );
}
