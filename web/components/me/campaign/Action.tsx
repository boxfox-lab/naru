import {Card} from "@/components/ui";
import DraftPanel from "./DraftPanel";
import JoinPanel from "./JoinPanel";
import PostPanel from "./PostPanel";
import type {MyCampaign} from "@/lib/core/store";
import {useT} from "@/lib/i18n";

export function WaitPanel({title, body}: {title: string; body: string}) {
  return (
    <Card className="p-5">
      <div className="text-[14px] font-bold text-fg">{title}</div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{body}</p>
    </Card>
  );
}

export default function Action({row}: {row: MyCampaign}) {
  const C = useT().me.campaign;
  if (!row.joined) return <JoinPanel row={row} />;

  switch (row.stage) {
    case "joined":
    case "rejected":
      return <DraftPanel row={row} />;
    case "review":
      return (
        <WaitPanel
          title={C.waitReview.title}
          body={C.waitReview.body}
        />
      );
    case "approved":
    case "ready":
      /* `ready` 는 쓸 원고가 없는 광고(전환·유지)다. 같은 칸을 쓰고 머리글만 다르다 */
      return <PostPanel campaign={row.campaign} reviewed={row.stage === "approved"} />;
    case "posted":
      return (
        <WaitPanel
          title={C.waitPosted.title}
          /* 주소는 페이지 맨 아래 `올린 게시물` 카드가 이미 보여준다. 여기서 또 적지 않는다 */
          body={C.waitPosted.body}
        />
      );
    default:
      return null;
  }
}
