import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Meter, Tag, TrustBadge, TxBadge, cx} from "@/components/ui";
import {useApp, useCampaignView} from "@/lib/core/store";
import {keccak256, toHex} from "viem";
import {getInjectedProvider, shortHash} from "@/lib/chain";
import {shortBrief} from "@/lib/core/brief";
import {RULE_TONE} from "@/lib/core/labels";
import {amountText, formatAmount, formatUnits, resolveToken, won} from "@/lib/core/tokens";
import {publishCampaignMeta} from "@/lib/fund";
import {approveMessage} from "@/lib/signedMessages";
import {approveDraft} from "@/remotes";
import {useWallet} from "@/hooks/useWallet";
import {BCP47, useLocale, useT} from "@/lib/i18n";
import {apiErrorText, ruleNoteText, termCopy} from "@/lib/i18n/format";
import type {ParticipantRow, TermStat} from "@/lib/core/store";
import type {PayToken} from "@/lib/core/tokens";
import type {Campaign, CampaignStatus, RuleCheck} from "@/lib/core/types";

/** 이름은 사전에 있다 (`t.app.shared.status`) */
const STATUS_TONE: Record<CampaignStatus, "good" | "mock" | "neutral" | "proto"> = {
  draft: "proto",
  funding: "mock",
  active: "good",
  closed: "neutral",
};

function CheckList({checks}: {checks: RuleCheck[]}) {
  const t = useT();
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
            {c.note ? <span className="ml-1 text-dim">— {ruleNoteText(t, c.note)}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 예치는 끝났는데 아직 안 나간 돈이 얼마인지, 몇 건까지 더 받을 수 있는지 */
function TermRow({stat, token, right}: {stat: TermStat; token: PayToken; right?: React.ReactNode}) {
  const t = useT();
  const c = t.app.campaign.terms;
  const {term, paidUnits, remainingUnits} = stat;
  const copy = termCopy(t, term.kind);
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-fg">{copy.label}</span>
          <TrustBadge trust={term.trust} />
        </div>
        <span className="tnum text-[12px] text-muted">
          {formatAmount(term.spent, token)}{" "}
          <span className="text-dim">/ {formatAmount(term.budget, token)}</span>
        </span>
      </div>
      <div className="mt-2">
        <Meter value={term.spent} max={term.budget} />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-dim">
          {c.unitLine(amountText(term.unitPrice, token), copy.unitLabel, paidUnits, remainingUnits)}
          {term.retentionDays > 0 ? c.retention(term.retentionDays) : ""}
          <span className="ml-1">{c.source(copy.source)}</span>
        </div>
        {right}
      </div>
    </div>
  );
}

/** 참여자 한 줄. 광고주가 지금 눌러야 할 사람이 위로 온다 */
function ParticipantCard({
  row,
  campaignId,
  token,
  onchainId,
  postTermId,
  convTermId,
  open,
  onToggle,
}: {
  row: ParticipantRow;
  campaignId: string;
  token: PayToken;
  /** 체인의 캠페인 번호. 있으면 승인을 체인에도 적는다 */
  onchainId?: number;
  postTermId?: string;
  convTermId?: string;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const P = t.app.campaign.participants;
  const {dispatch} = useApp();
  const wallet = useWallet();
  const {influencer: inf, submission: sub} = row;
  const blocking = sub?.checks.filter((c) => c.state === "fail").length ?? 0;
  const [approving, setApproving] = useState(false);
  const [approveNote, setApproveNote] = useState<string | null>(null);

  /*
   * 승인을 체인에도 적는다.
   *
   * 게시 항목은 `requirePreApproval` 이 켜져 있어서, 승인 어테스테이션 없이는
   * 지급이 `PreApprovalRequired` 로 막힌다 (PROTOCOL §5 — 크리에이터가 "만들었는데
   * 못 받는" 일을 막는 장치다). 화면 승인만 하면 그 고리가 비어 버린다.
   *
   * 발급은 우리 서버가 한다(컨트랙트가 캠페인의 어테스터를 요구한다). 그래서 광고주
   * 본인임을 지갑 서명으로 증명해서 보낸다.
   */
  const approve = async () => {
    if (!sub) return;
    setApproving(true);
    setApproveNote(null);

    if (onchainId != null && inf.address) {
      try {
        const draftHash = keccak256(toHex(sub.body));
        const provider = getInjectedProvider();
        const account = wallet.account;
        if (!provider || !account) {
          setApproveNote(P.needWallet);
        } else {
          const signature = (await provider.request({
            method: "personal_sign",
            params: [toHex(approveMessage(onchainId, inf.address, draftHash)), account],
          })) as string;
          const body = await approveDraft({
            campaignId: onchainId,
            recipient: inf.address,
            draft: sub.body,
            signature,
          });
          if (body.status === "failed" || body.status === "error") {
            setApproveNote(apiErrorText(t, body, P.onchainFailed));
          }
        }
      } catch {
        setApproveNote(P.onchainFailed);
      }
    } else if (onchainId != null && !inf.address) {
      /* 크리에이터가 받을 주소를 아직 안 만들었다. 그 사람이 앱을 한 번 열면 생긴다 */
      setApproveNote(P.noRecipient);
    }

    setApproving(false);
    dispatch({type: "APPROVE_DRAFT", submissionId: sub.id});
  };

  const tone =
    row.stage === "review" || row.stage === "posted"
      ? "mock"
      : row.stage === "paid"
        ? "good"
        : row.stage === "rejected"
          ? "bad"
          : "neutral";

  return (
    <div className={cx("px-5 py-4", row.needsAction && "bg-lantern/4")}>
      <div className="flex flex-wrap items-center gap-3">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-bold text-ink"
          style={{background: `hsl(${inf.hue} 60% 62%)`}}
        >
          {inf.name[0]}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium text-fg">
              {inf.countryFlag} {inf.handle}
            </span>
            <Tag tone={tone}>{row.stageLabel}</Tag>
          </div>
          <div className="mt-0.5 text-[11px] text-dim">
            {P.meta(inf.city, inf.temp.toFixed(1), inf.followers.toLocaleString("en-US"))}
            {row.conversions > 0 ? P.orders(row.conversions) : ""}
          </div>
        </div>

        <div className="text-right">
          <div className="tnum text-[14px] font-semibold text-fg">{formatAmount(row.paid, token)}</div>
          <div className="text-[11px] text-dim">{P.paidLabel}</div>
        </div>
      </div>

      {/*
        게시물을 우리가 직접 읽은 경우 그 근거를 남긴다.
        광고주가 "확인했다"고 눌러 준 게 아니라 서버가 본 것이라, 무엇을 봤는지
        (계정·시각·원문 해시) 적어 두지 않으면 자동 지급이 그냥 마법으로 보인다.
      */}
      {sub?.observation ? (
        <div className="mt-3 ml-12 rounded-lg border border-tide/25 bg-tide/5 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold text-tide">{P.observed}</span>
            <span className="text-[11px] text-dim">
              @{sub.observation.authorHandle}
              {sub.observation.createdAt
                ? ` · ${new Date(sub.observation.createdAt * 1000).toLocaleString(BCP47[locale])}`
                : ""}
            </span>
          </div>
          <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-muted">
            {sub.observation.text}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {/* 실제로 돈이 나갔으면 그 트랜잭션이 곧 증거다 */}
            <TxBadge hash={sub.payTx} />
            <span className="font-mono text-[10px] text-dim">
              snapshot {shortHash(sub.observation.snapshotHash, 10, 6)}
            </span>
            {sub.postUrl ? (
              <a
                href={sub.postUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-dim hover:text-tide"
              >
                {P.openPost}
              </a>
            ) : null}
          </div>
          <p className="mt-2 border-t border-tide/15 pt-2 text-[10px] leading-relaxed text-dim">
            {P.ownershipNote}
          </p>
        </div>
      ) : null}

      {/* 이 사람에게 지금 할 수 있는 일 */}
      <div className="mt-3 flex flex-wrap items-center gap-2 pl-12">
        {row.stage === "review" ? (
          <Button size="sm" variant={open ? "ghost" : "outline"} onClick={onToggle}>
            {open ? P.collapse : P.reviewDraft}
          </Button>
        ) : null}

        {row.stage === "posted" && postTermId ? (
          <>
            <Button
              size="sm"
              onClick={() =>
                dispatch({
                  type: "PAY",
                  campaignId,
                  termId: postTermId,
                  units: 1,
                  influencerId: inf.id,
                })
              }
            >
              {P.payForPost}
            </Button>
            {sub?.postUrl ? (
              <a
                href={sub.postUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-dim hover:text-tide"
              >
                {P.openPost}
              </a>
            ) : null}
          </>
        ) : null}

        {row.unsettled > 0 && convTermId ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              dispatch({
                type: "PAY",
                campaignId,
                termId: convTermId,
                units: row.unsettled,
                influencerId: inf.id,
              })
            }
          >
            {P.settleOrders(row.unsettled)}
          </Button>
        ) : null}

        {row.stage === "paid" && sub?.postUrl ? (
          <a
            href={sub.postUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] text-dim hover:text-tide"
          >
            {P.openPost}
          </a>
        ) : null}

        {row.stage === "rejected" && sub?.rejectReason ? (
          <span className="text-[11px] text-dim">{P.rejectSent(sub.rejectReason)}</span>
        ) : null}

        {row.stage === "joined" ? (
          <span className="text-[11px] text-dim">{P.waitingDraft}</span>
        ) : null}

        {row.stage === "approved" ? (
          <span className="text-[11px] text-dim">{P.waitingPost}</span>
        ) : null}
      </div>

      {/* 검토 패널 */}
      {open && sub ? (
        <div className="mt-4 grid gap-5 rounded-lg border border-line bg-ink/50 p-4 lg:grid-cols-2">
          <div>
            <div className="mb-2 text-[12px] font-medium text-muted">{P.draftTitle}</div>
            <pre className="rounded-lg border border-line bg-surface p-4 text-[12px] leading-relaxed whitespace-pre-wrap text-muted">
              {sub.body}
            </pre>
          </div>
          <div>
            <div className="mb-2 text-[12px] font-medium text-muted">{P.checksTitle}</div>
            <CheckList checks={sub.checks} />
            {approveNote ? (
              <p className="mt-4 rounded-lg border border-lantern/30 bg-lantern/6 p-3 text-[11px] leading-relaxed text-muted">
                {approveNote}
              </p>
            ) : null}
            <div className="mt-5 flex gap-2">
              <Button
                disabled={blocking > 0 || approving}
                onClick={approve}
              >
                {P.approve}
              </Button>
              <Button
                variant="danger"
                onClick={() =>
                  dispatch({
                    type: "REJECT_DRAFT",
                    submissionId: sub.id,
                    reason: P.defaultRejectReason,
                  })
                }
              >
                {P.requestChanges}
              </Button>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-dim">
              {blocking > 0 ? P.blocked : P.approveNote}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 캠페인 정보를 체인에 올린다 (다시 시도).
 *
 * 예치는 컨트랙트가 받고, 제목·규칙·항목 이름은 EAS 어테스테이션에 들어간다
 * (`lib/campaignMeta.ts`). 예치 직후 그 서명을 거절하거나 실패했으면 캠페인이
 * 크리에이터 목록에 이름 없이 남는다 — 여기서 마무리한다.
 */
function PublishMetaCard({campaign}: {campaign: Campaign}) {
  const t = useT();
  const pm = t.app.campaign.publishMeta;
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const publish = async () => {
    setBusy(true);
    setNote(null);
    const r = await publishCampaignMeta(
      getInjectedProvider(),
      wallet.account,
      campaign,
      campaign.onchainId!,
    );
    setBusy(false);
    /* 성공하면 다음 목록 갱신(30초 주기)에서 이 카드가 사라진다 */
    setNote(r.error ?? pm.done);
  };

  return (
    <Card className="border border-lantern/30 bg-lantern/6 p-5">
      <p className="text-[14px] font-bold text-fg">{pm.title}</p>
      <p className="mt-1 text-[12px] leading-relaxed text-muted">{pm.body}</p>
      {note ? <p className="mt-3 text-[12px] leading-relaxed text-muted">{note}</p> : null}
      <div className="mt-4">
        {wallet.account ? (
          <Button onClick={publish} disabled={busy}>
            {busy ? pm.publishing : pm.publish}
          </Button>
        ) : (
          <Button variant="outline" onClick={wallet.connect} disabled={!wallet.available}>
            {wallet.available ? t.common.wallet.connect : pm.walletNotFound}
          </Button>
        )}
      </div>
    </Card>
  );
}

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
  /* 남의 브랜드 캠페인은 주소를 알아도 열리지 않는다 */
  if (!view || view.campaign.brand !== state.brand?.brandName) {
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
              <TermRow key={s.term.id} stat={s} token={token} />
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

          {/* 외부 데이터 유입 — 실제로는 Shopify 웹훅이 넣는다 */}
          {convTerm ? (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-fg">
                    {C.conversions.title(campaign.discountCode || C.conversions.noCode)}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-dim">{C.conversions.note}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {participants
                    .filter((p) => p.stage === "paid" || p.stage === "posted")
                    .map((p) => (
                      <Button
                        key={p.influencer.id}
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          dispatch({
                            type: "ADD_CONVERSIONS",
                            campaignId: campaign.id,
                            influencerId: p.influencer.id,
                            count: 8,
                          })
                        }
                      >
                        {p.influencer.handle} +8
                      </Button>
                    ))}
                </div>
              </div>
            </Card>
          ) : null}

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
                  `${campaign.eligibility.category} · ${campaign.eligibility.platform}`,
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
