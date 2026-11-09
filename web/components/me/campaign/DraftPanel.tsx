import {useMemo, useState} from "react";
import {Button, Card, Tag, Textarea} from "@/components/ui";
import CheckRow from "./CheckRow";
import {checkBrief, useApp} from "@/lib/core/store";
import type {MyCampaign} from "@/lib/core/store";
import type {Campaign} from "@/lib/core/types";
import {draftSeed} from "@/lib/core/draftSeed";
import {type Dict, useT} from "@/lib/i18n";

/**
 * 초안 초기값. 뷰티 예시는 비건 표기 규칙이 있는 캠페인에서만 쓴다 (`draftSeed`) —
 * 거기선 광고 표기를 일부러 빼 뒀다. 검수가 이걸 잡아낸다
 */
export function seedDraft(t: Dict, c: Campaign) {
  const s = draftSeed(c.rules, c.discountCode);
  if (s.kind === "plain") return s.text;
  const d = t.me.campaign.draft;
  return d.seed(c.discountCode || d.seedCode, c.product || d.seedProduct);
}

/* ─────────────────────── 지금 할 일 ─────────────────────── */

/** 초안을 쓰고 검수받는 곳. 처음 쓸 때와 되돌아왔을 때 같은 화면을 쓴다 */
export default function DraftPanel({row}: {row: MyCampaign}) {
  const t = useT();
  const D = t.me.campaign.draft;
  const {dispatch} = useApp();
  const c = row.campaign;
  const [draft, setDraft] = useState(() => row.submission?.body ?? seedDraft(t, c));

  const checks = useMemo(() => checkBrief(draft, c), [draft, c]);
  const failing = checks.filter((x) => x.state === "fail").length;
  /* 광고주 승인이 걸린 광고면 이 버튼 다음에 기다림이 온다. 문구가 그걸 미리 말해야 한다 */
  const brandApproves = row.brandApproves;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[14px] font-bold text-fg">
          {brandApproves ? D.title : D.titleAuto}
        </span>
        {/*
          광고주 승인이 남아 있으면 `통과`라고 쓰지 않는다. 여기서 도는 건 기계 검사뿐인데
          통과했다고 쓰면 이 버튼 다음에 오는 대기 화면이 배신으로 읽힌다.
        */}
        <Tag tone={failing ? "bad" : "good"}>
          {failing ? D.toFix(failing) : D.rulesPass}
        </Tag>
      </div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
        {brandApproves ? D.lead : D.leadAuto}
      </p>

      {row.submission?.rejectReason ? (
        <div className="mt-4 rounded-xl border border-alert/30 bg-alert/6 p-3.5 text-[12px] leading-relaxed text-alert">
          {row.submission.rejectReason}
        </div>
      ) : null}

      <Textarea
        rows={9}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="mt-4 text-[13px]"
      />

      <ul className="mt-4 space-y-2 border-t border-line pt-4">
        {checks.map((x) => (
          <CheckRow key={x.ruleId} check={x} />
        ))}
      </ul>

      <Button
        size="lg"
        className="mt-5 w-full"
        disabled={failing > 0}
        onClick={() => dispatch({type: "SUBMIT_DRAFT", campaignId: c.id, body: draft})}
      >
        {failing > 0 ? D.fixFirst(failing) : brandApproves ? D.submit : D.submitAuto}
      </Button>
    </Card>
  );
}
