import Link from "next/link";
import MeShell from "@/components/me/MeShell";
import StageSteps from "@/components/me/StageSteps";
import CountUp from "@/components/landing/CountUp";
import {Button, Card, Tag, cx} from "@/components/ui";
import {useMe, useMyCampaigns} from "@/lib/core/store";
import {amountText, resolveToken, won} from "@/lib/core/tokens";
import type {MyCampaign} from "@/lib/core/store";
import {type Dict, useT} from "@/lib/i18n";
import {stageLabel, stageTodo, termCopy} from "@/lib/i18n/format";

/**
 * 크리에이터 홈.
 *
 * 첫 화면이 답해야 하는 건 두 개다: 지금 내 차례가 뭔가, 얼마 벌었나.
 * 그래서 할 일을 맨 위에 놓고, 그 아래 참여 중인 광고를 깐다.
 * 할 일이 없으면 그 자리를 비운다 — 빈 카드로 자리를 채우지 않는다.
 */

const TONE: Record<string, "good" | "bad" | "mock" | "neutral"> = {
  joined: "mock",
  review: "neutral",
  rejected: "bad",
  approved: "mock",
  posted: "neutral",
  earning: "good",
  done: "neutral",
};

/** 성과에 따라 붙는 단가 — 공유 항목만. 확정분은 따로 크게 쓴다 */
function rateLine(t: Dict, row: MyCampaign) {
  const token = resolveToken(row.campaign.token, row.campaign.tokenRate);
  return row.terms
    .filter((x) => !x.fixed)
    .map((x) => {
      const copy = termCopy(t, x.term.kind);
      return t.me.home.card.rate(copy.label, copy.unitLabel, amountText(x.term.unitPrice, token));
    })
    .join(" · ");
}

function CampaignCard({row}: {row: MyCampaign}) {
  const t = useT();
  const H = t.me.home;
  const {campaign: c} = row;
  /* 광고마다 정산 토큰이 다르다. 이 카드의 금액은 이 광고의 토큰으로 적는다 */
  const token = resolveToken(c.token, c.tokenRate);
  const rates = rateLine(t, row);

  return (
    <Card className={cx("p-5", row.myTurn && "ring-1 ring-tide/25")}>
      <Link href={`/me/c/${c.id}`} className="block">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-dim">{c.brand}</div>
            <div className="mt-0.5 text-[15px] leading-snug font-bold text-fg">{c.title}</div>
          </div>
          <Tag tone={TONE[row.stage]}>{stageLabel(t, row.stage)}</Tag>
        </div>

        <div className="mt-4">
          <StageSteps stage={row.stage} hasReview={row.hasReview} />
        </div>

        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-line pt-3.5">
          <div className="tnum text-[13px]">
            {row.earned > 0 ? (
              <span className="font-semibold text-tide">
                {H.card.earned(amountText(row.earned, token))}
              </span>
            ) : null}
            {row.earned > 0 && row.guaranteed > 0 ? <span className="text-dim"> · </span> : null}
            {row.guaranteed > 0 ? (
              /* 아직 안 받았지만 조건만 채우면 내 몫이다. `남음`이라 쓰면 공유 예산과 헷갈린다 */
              <span className="text-fg">{H.card.guaranteed(amountText(row.guaranteed, token))}</span>
            ) : null}
            {row.earned === 0 && row.guaranteed === 0 ? (
              <span className="text-dim">{H.card.nothingYet}</span>
            ) : null}
          </div>
          <div className="text-[11px] text-dim">
            {row.daysLeft > 0 ? H.card.daysLeft(row.daysLeft) : H.card.closed} ·{" "}
            {H.card.peers(row.peers)}
          </div>
        </div>

        {rates ? <p className="mt-1.5 text-[11px] text-dim">{rates}</p> : null}
      </Link>

      {/* 있고 없고는 셀렉터가, 문장은 사전이 정한다 */}
      {row.myTurn ? (
        <Link href={`/me/c/${c.id}`} className="mt-4 block">
          <Button size="sm" className="w-full">
            {stageTodo(t, row.stage)}
          </Button>
        </Link>
      ) : null}
    </Card>
  );
}

export default function MeHomePage() {
  const t = useT();
  const H = t.me.home;
  const {me, balance} = useMe();
  const {live, done, todos} = useMyCampaigns();

  return (
    <MeShell>
      {/* 대금 — 여기 오는 이유 */}
      {/* 넓은 화면에서는 버튼을 금액 옆으로 보낸다. 아래에 깔면 폭 460px짜리
          버튼 두 개가 되고, 카드 오른쪽 절반이 통째로 빈다 */}
      <Card className="p-6 sm:flex sm:items-end sm:justify-between sm:gap-8">
        <div>
          {/* `/me/earnings`의 같은 숫자와 라벨을 맞춘다. 다르게 부르면 다른 돈으로 읽힌다 */}
          <div className="text-[12px] text-dim">{H.balance}</div>
          <div className="tnum display mt-1 text-[34px] text-fg">
            <CountUp value={balance} format={won} />
          </div>
        </div>
        <div className="mt-4 flex gap-2 sm:mt-0 sm:shrink-0">
          <Link href="/me/earnings" className="flex-1 sm:flex-none">
            <Button size="sm" className="w-full" disabled={balance === 0}>
              {H.withdraw}
            </Button>
          </Link>
          <Link href="/me/earnings" className="flex-1 sm:flex-none">
            <Button size="sm" variant="outline" className="w-full">
              {H.history}
            </Button>
          </Link>
        </div>
      </Card>

      {/* 할 일 목록을 따로 두지 않는다. 내 차례인 광고가 이미 맨 위로 오고
          카드마다 버튼이 붙어 있어서, 위에 한 벌 더 깔면 같은 걸 두 번 읽게 된다 */}
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[13px] font-semibold text-fg">
            {H.live(live.length)}
            {todos.length > 0 ? (
              <span className="ml-1.5 font-semibold text-tide">{H.myTurn(todos.length)}</span>
            ) : null}
          </h2>
          <Link href="/me/find" className="text-[12px] text-muted hover:text-tide">
            {H.findMore}
          </Link>
        </div>

        {live.length === 0 ? (
          <Card className="px-6 py-12 text-center">
            <p className="text-[14px] font-semibold text-fg">{H.emptyTitle}</p>
            <p className="mx-auto mt-2 max-w-xs text-[12px] leading-relaxed text-muted">
              {H.emptyBody}
            </p>
            <Link href="/me/find" className="mt-5 inline-block">
              <Button size="sm">{H.emptyCta}</Button>
            </Link>
          </Card>
        ) : (
          /* 셸이 1024px이라 한 줄에 하나씩 깔면 카드가 통째로 늘어난다 */
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {live.map((row) => (
              <CampaignCard key={row.campaign.id} row={row} />
            ))}
          </div>
        )}
      </section>

      {done.length > 0 ? (
        <section className="mt-8">
          <h2 className="mb-3 text-[13px] font-semibold text-fg">{H.doneSection(done.length)}</h2>
          <Card className="divide-y divide-line">
            {done.map((row) => (
              <Link
                key={row.campaign.id}
                href={`/me/c/${row.campaign.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-fg/3"
              >
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-fg">{row.campaign.title}</div>
                  <div className="text-[11px] text-dim">{row.campaign.brand}</div>
                </div>
                <div className="tnum shrink-0 text-[13px] font-semibold text-tide">
                  {amountText(row.earned, resolveToken(row.campaign.token, row.campaign.tokenRate))}
                </div>
              </Link>
            ))}
          </Card>
        </section>
      ) : null}

      {me ? (
        <p className="mt-8 text-center text-[11px] text-dim">
          {H.footer(me.handle, me.completed + done.length)}
        </p>
      ) : null}
    </MeShell>
  );
}
