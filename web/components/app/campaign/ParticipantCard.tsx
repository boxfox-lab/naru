import {useState} from "react";
import {Button, Tag, TxBadge, cx} from "@/components/ui";
import CheckList from "./CheckList";
import {shortHash} from "@/lib/chain";
import {useDraftApproval} from "@/hooks/useDraftApproval";
import type {ApprovalNote} from "@/lib/flows/draftApproval";
import {useApp} from "@/lib/core/store";
import type {ParticipantRow} from "@/lib/core/store";
import {formatAmount} from "@/lib/core/tokens";
import type {PayToken} from "@/lib/core/tokens";
import {BCP47, useLocale, useT} from "@/lib/i18n";
import {apiErrorText, participantStageLabel} from "@/lib/i18n/format";

/** 참여자 한 줄. 광고주가 지금 눌러야 할 사람이 위로 온다 */
export default function ParticipantCard({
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
  /* 서명·발급은 `hooks/useDraftApproval.ts` 가 한다. 여기는 그 결과를 문장으로 옮긴다 */
  const {approving, approve: runApprove} = useDraftApproval();
  const {influencer: inf, submission: sub} = row;
  const blocking = sub?.checks.filter((c) => c.state === "fail").length ?? 0;
  const [approveNote, setApproveNote] = useState<string | null>(null);

  /**
   * 승인 실패를 이 화면의 문장으로.
   *
   * 흐름은 코드만 돌려준다 — 서버·지갑 계층은 읽는 사람의 언어를 모른다.
   */
  const noteText = (note: ApprovalNote): string =>
    note.code === "needWallet"
      ? P.needWallet
      : note.code === "noRecipient"
        ? P.noRecipient
        : note.code === "apiError"
          ? apiErrorText(t, note.body, P.onchainFailed)
          : P.onchainFailed;

  /*
   * 승인을 체인에도 적는다.
   *
   * 게시 항목은 `requirePreApproval` 이 켜져 있어서, 승인 어테스테이션 없이는
   * 지급이 `PreApprovalRequired` 로 막힌다 (PROTOCOL §5 — 크리에이터가 "만들었는데
   * 못 받는" 일을 막는 장치다). 화면 승인만 하면 그 고리가 비어 버린다.
   */
  const approve = async () => {
    if (!sub) return;
    setApproveNote(null);
    const note = await runApprove({
      onchainId,
      recipient: inf.address,
      draft: sub.body,
    });
    if (note) setApproveNote(noteText(note));

    /*
     * ⚠️ 체인에 못 적었어도 화면은 승인으로 넘어간다.
     *
     * 그러면 크리에이터 화면이 `게시할 차례` 로 바뀌고, 게시한 뒤 지급이
     * `awaiting_approval` 로 막힌다 — 이 장치가 막으려던 바로 그 상황이다.
     * 지금은 기존 동작을 그대로 두되, 판단이 이 한 줄에 있다는 걸 드러내 둔다.
     */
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
            <Tag tone={tone}>{participantStageLabel(t, row.stage)}</Tag>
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
