import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import AppShell from "@/components/app/AppShell";
import {Button, Card, Meter, Tag, TrustBadge, TxBadge, cx} from "@/components/ui";
import {useApp, useCampaignView} from "@/lib/demo/store";
import {keccak256, toHex} from "viem";
import {getInjectedProvider, shortHash} from "@/lib/chain";
import {shortBrief} from "@/lib/demo/brief";
import {ACCESS_LABEL, RULE_LABEL, RULE_TONE} from "@/lib/demo/labels";
import {amountText, formatAmount, formatUnits, resolveToken, won} from "@/lib/demo/tokens";
import {publishCampaignMeta} from "@/lib/fund";
import {approveMessage} from "@/lib/signedMessages";
import {useWallet} from "@/lib/useWallet";
import type {ParticipantRow, TermStat} from "@/lib/demo/store";
import type {PayToken} from "@/lib/demo/tokens";
import type {Campaign, CampaignStatus, RuleCheck} from "@/lib/demo/types";

const STATUS: Record<CampaignStatus, {label: string; tone: "good" | "mock" | "neutral" | "proto"}> = {
  draft: {label: "작성 중", tone: "proto"},
  funding: {label: "예치 대기", tone: "mock"},
  active: {label: "진행 중", tone: "good"},
  closed: {label: "종료", tone: "neutral"},
};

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

/** 예치는 끝났는데 아직 안 나간 돈이 얼마인지, 몇 건까지 더 받을 수 있는지 */
function TermRow({stat, token, right}: {stat: TermStat; token: PayToken; right?: React.ReactNode}) {
  const {term, paidUnits, remainingUnits} = stat;
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-fg">{term.label}</span>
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
          {amountText(term.unitPrice, token)}/{term.unitLabel} · {paidUnits}
          {term.unitLabel} 지급 · {remainingUnits}
          {term.unitLabel} 더 가능
          {term.retentionDays > 0 ? ` · ${term.retentionDays}일 유지 후 판정` : ""}
          <span className="ml-1">· 검증 {term.source}</span>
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
          setApproveNote("지갑을 연결하면 승인을 체인에도 남깁니다.");
        } else {
          const signature = (await provider.request({
            method: "personal_sign",
            params: [toHex(approveMessage(onchainId, inf.address, draftHash)), account],
          })) as string;
          const res = await fetch("/api/approve", {
            method: "POST",
            headers: {"content-type": "application/json"},
            body: JSON.stringify({
              campaignId: onchainId,
              recipient: inf.address,
              draft: sub.body,
              signature,
            }),
          });
          const body = await res.json();
          if (body.error || body.status === "failed") {
            setApproveNote(body.error ?? body.reason);
          }
        }
      } catch {
        setApproveNote("승인을 체인에 남기지 못했습니다. 지급 전에 다시 시도해 주세요.");
      }
    } else if (onchainId != null && !inf.address) {
      /* 크리에이터가 받을 주소를 아직 안 만들었다. 그 사람이 앱을 한 번 열면 생긴다 */
      setApproveNote("이 크리에이터의 수취 주소가 아직 없어 체인에는 남기지 못했습니다.");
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
            {inf.city} · {inf.temp.toFixed(1)}° · 팔로워 {inf.followers.toLocaleString()}
            {row.conversions > 0 ? ` · 주문 ${row.conversions}건` : ""}
          </div>
        </div>

        <div className="text-right">
          <div className="tnum text-[14px] font-semibold text-fg">{formatAmount(row.paid, token)}</div>
          <div className="text-[11px] text-dim">지급됨</div>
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
            <span className="text-[12px] font-semibold text-tide">게시물 자동 확인됨</span>
            <span className="text-[11px] text-dim">
              @{sub.observation.authorHandle}
              {sub.observation.createdAt
                ? ` · ${new Date(sub.observation.createdAt * 1000).toLocaleString("ko-KR")}`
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
                게시물 열기 ↗
              </a>
            ) : null}
          </div>
          {/* 계정 연결이 없으면 "이 사람이 올렸다"까지는 말할 수 없다 */}
          <p className="mt-2 border-t border-tide/15 pt-2 text-[10px] leading-relaxed text-dim">
            글의 내용과 존재는 확인했습니다. 크리에이터의 X 계정 연결은 아직이라 계정
            소유까지는 확인하지 못합니다.
          </p>
        </div>
      ) : null}

      {/* 이 사람에게 지금 할 수 있는 일 */}
      <div className="mt-3 flex flex-wrap items-center gap-2 pl-12">
        {row.stage === "review" ? (
          <Button size="sm" variant={open ? "ghost" : "outline"} onClick={onToggle}>
            {open ? "접기" : "초안 검토하기"}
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
              게시 확인하고 지급
            </Button>
            {sub?.postUrl ? (
              <a
                href={sub.postUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-dim hover:text-tide"
              >
                게시물 열기 ↗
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
            주문 {row.unsettled}건 정산
          </Button>
        ) : null}

        {row.stage === "paid" && sub?.postUrl ? (
          <a
            href={sub.postUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] text-dim hover:text-tide"
          >
            게시물 열기 ↗
          </a>
        ) : null}

        {row.stage === "rejected" && sub?.rejectReason ? (
          <span className="text-[11px] text-dim">보낸 사유: {sub.rejectReason}</span>
        ) : null}

        {row.stage === "joined" ? (
          <span className="text-[11px] text-dim">초안을 기다리는 중입니다</span>
        ) : null}

        {row.stage === "approved" ? (
          <span className="text-[11px] text-dim">승인했습니다. 게시를 기다리는 중입니다</span>
        ) : null}
      </div>

      {/* 검토 패널 */}
      {open && sub ? (
        <div className="mt-4 grid gap-5 rounded-lg border border-line bg-ink/50 p-4 lg:grid-cols-2">
          <div>
            <div className="mb-2 text-[12px] font-medium text-muted">보내온 초안</div>
            <pre className="rounded-lg border border-line bg-surface p-4 text-[12px] leading-relaxed whitespace-pre-wrap text-muted">
              {sub.body}
            </pre>
          </div>
          <div>
            <div className="mb-2 text-[12px] font-medium text-muted">브리프 대조</div>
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
                승인
              </Button>
              <Button
                variant="danger"
                onClick={() =>
                  dispatch({
                    type: "REJECT_DRAFT",
                    submissionId: sub.id,
                    reason: "요청사항을 다시 확인해 주세요",
                  })
                }
              >
                수정 요청
              </Button>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-dim">
              {blocking > 0
                ? "충족하지 못한 항목이 있어 승인할 수 없습니다."
                : "승인만으로는 지급되지 않습니다. 게시물이 확인돼야 지급됩니다."}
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
    setNote(r.error ?? "공개했습니다. 잠시 뒤 크리에이터 목록에 올라옵니다.");
  };

  return (
    <Card className="border border-lantern/30 bg-lantern/6 p-5">
      <p className="text-[14px] font-bold text-fg">크리에이터에게 아직 안 보입니다</p>
      <p className="mt-1 text-[12px] leading-relaxed text-muted">
        대금은 예치됐지만 캠페인 제목과 요청사항이 체인에 올라가지 않았습니다. 컨트랙트는 금액과
        조건만 담고, 사람이 읽는 내용은 따로 올려야 합니다. 서명 한 번이면 됩니다.
      </p>
      {note ? <p className="mt-3 text-[12px] leading-relaxed text-muted">{note}</p> : null}
      <div className="mt-4">
        {wallet.account ? (
          <Button onClick={publish} disabled={busy}>
            {busy ? "공개 중…" : "캠페인 정보 공개"}
          </Button>
        ) : (
          <Button variant="outline" onClick={wallet.connect} disabled={!wallet.available}>
            {wallet.available ? "지갑 연결" : "지갑을 찾을 수 없습니다"}
          </Button>
        )}
      </div>
    </Card>
  );
}

export default function CampaignDetailPage() {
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
      <AppShell title="캠페인을 찾을 수 없습니다" back={{href: "/app", label: "캠페인 목록"}}>
        <Card className="p-8 text-center text-[14px] text-muted">주소를 확인해 주세요.</Card>
      </AppShell>
    );
  }

  const {campaign, participants, termStats, postTerm, convTerm} = view;
  const status = STATUS[campaign.status];
  const funded = campaign.status === "active" || campaign.status === "closed";
  const token = resolveToken(campaign.token, campaign.tokenRate);

  return (
    <AppShell title={campaign.title} back={{href: "/app", label: "캠페인 목록"}}>
      <div className="grid gap-8">
        <div className="min-w-0 space-y-5">
          {/* 아직 예치 전이면 다른 건 아무 의미가 없다. 이것부터 띄운다 */}
          {!funded ? (
            <Card className="flex flex-wrap items-center justify-between gap-4 border border-lantern/30 bg-lantern/6 p-5">
              <div>
                <p className="text-[14px] font-bold text-fg">아직 예치하지 않았습니다</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">
                  예치해야 크리에이터에게 보이고, 참여를 받을 수 있습니다.
                  <br />
                  예치 전까지 비용이 들지 않습니다.
                </p>
              </div>
              <Link href={`/app/c/${campaign.id}/fund`}>
                <Button>{formatUnits(view.budget, token)} 예치하기</Button>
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
                <Tag tone={status.tone}>{status.label}</Tag>
                <span className="text-[12px] text-dim">
                  {campaign.product} · 참여 {participants.length}명
                </span>
              </div>
              <TxBadge hash={campaign.txHash} />
            </div>

            {/* 360px에서 3단이면 칸당 77px인데 ₩2,130,000은 108px를 먹는다 */}
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5">
              {[
                {k: "예치", v: campaign.funded, tone: "text-fg"},
                {k: "집행", v: campaign.released, tone: "text-tide"},
                {k: "남은 금액", v: view.remaining, tone: "text-muted"},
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
                예치 {formatUnits(campaign.funded, token)} · 집행{" "}
                {formatUnits(campaign.released, token)} · 남음 {formatUnits(view.remaining, token)}
              </p>
            ) : null}

            {/* 모델에는 있는데 그동안 화면에 없던 기간들 */}
            <dl className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-4">
              {[
                ["모집 마감", funded ? `${view.daysLeft}일 남음` : `${campaign.deadlineDays}일`],
                ["청구 유예", `${campaign.claimGraceDays}일`],
                ["이의제기", `${campaign.disputeWindowDays}일`],
                ["정산 수단", token.symbol],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11px] text-dim">{k}</dt>
                  <dd className="tnum mt-0.5 text-[13px] text-fg">{v}</dd>
                </div>
              ))}
            </dl>

            {funded ? (
              <p className="mt-4 text-[11px] leading-relaxed text-dim">
                남은 {formatAmount(view.remaining, token)}은 모집 마감과 청구 유예가 끝나면 그대로 돌아옵니다.
                채운 만큼만 지급됩니다.
              </p>
            ) : null}
          </Card>

          {/* 지급 항목 */}
          <Card className="divide-y divide-line">
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-[13px] font-semibold text-fg">KPI</span>
              <span className="text-[11px] text-dim">{campaign.terms.length}개 · 확정</span>
            </div>
            {termStats.map((s) => (
              <TermRow key={s.term.id} stat={s} token={token} />
            ))}
          </Card>

          {/* 참여자 */}
          <Card className="divide-y divide-line">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <span className="text-[13px] font-semibold text-fg">참여자 {participants.length}명</span>
              <div className="flex flex-wrap items-center gap-2">
                {view.pendingReview > 0 ? <Tag tone="mock">검토 대기 {view.pendingReview}</Tag> : null}
                {view.awaitingPayout > 0 ? <Tag tone="mock">지급 대기 {view.awaitingPayout}</Tag> : null}
                {view.unsettledConversions > 0 ? (
                  <Tag tone="neutral">미정산 주문 {view.unsettledConversions}건</Tag>
                ) : null}
              </div>
            </div>

            {participants.length === 0 ? (
              <p className="px-5 py-12 text-center text-[13px] text-dim">
                {funded
                  ? "아직 참여한 사람이 없습니다"
                  : "예치하면 조건에 맞는 크리에이터에게 노출됩니다"}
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
                    할인코드 주문 유입 · {campaign.discountCode || "코드 미설정"}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-dim">
                    실제로는 Shopify가 주문을 보내오고, 확인되는 즉시 자동 지급됩니다.
                    여기서는 유입 시점을 버튼으로 대신합니다.
                  </p>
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
              <span className="text-[15px] font-bold text-fg">브리프</span>
              <span className="font-mono text-[11px] text-dim">briefHash {shortBrief(campaign.briefHash)}</span>
            </div>
            <p className="mb-4 text-[12px] leading-relaxed text-muted">
              예치할 때 확정됐습니다. 지금은 바꿀 수 없습니다.
            </p>
            <ul className="space-y-2">
              {campaign.rules.map((r) => (
                <li key={r.id} className="flex items-start gap-2.5 text-[13px] leading-relaxed">
                  <Tag tone={RULE_TONE[r.kind]}>{RULE_LABEL[r.kind]}</Tag>
                  <span className="text-muted">{r.text}</span>
                </li>
              ))}
            </ul>
          </Card>

          {/* 참여 조건 */}
          <Card className="p-6">
            <div className="mb-4 text-[15px] font-bold text-fg">타겟 크리에이터</div>
            <dl className="grid gap-4 sm:grid-cols-4">
              {[
                ["타게팅", ACCESS_LABEL[campaign.access]],
                ["평판 온도", `${campaign.eligibility.minTemp}° 이상`],
                ["팔로워", `${campaign.eligibility.minFollowers.toLocaleString()} 이상`],
                ["분야 · 플랫폼", `${campaign.eligibility.category} · ${campaign.eligibility.platform}`],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11px] text-dim">{k}</dt>
                  <dd className="mt-0.5 text-[13px] text-fg">{v}</dd>
                </div>
              ))}
            </dl>
            {campaign.access === "allowlist" ? (
              <p className="mt-4 border-t border-line pt-4 text-[12px] text-muted">
                지명한 {campaign.allowlist.length}명에게만 보입니다.
              </p>
            ) : null}
          </Card>
        </div>

      </div>
    </AppShell>
  );
}
