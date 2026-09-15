import {useRouter} from "next/router";
import MeShell from "@/components/me/MeShell";
import StageSteps from "@/components/me/StageSteps";
import OnchainPanel from "@/components/me/OnchainPanel";
import Action from "@/components/me/campaign/Action";
import {BrandCard, CampaignAboutCard} from "@/components/me/campaign/Cards";
import TermRow from "@/components/me/campaign/TermRow";
import {Card, Tag, cx} from "@/components/ui";
import {RULE_TONE} from "@/lib/core/labels";
import {useApp, useMe, useMyCampaign} from "@/lib/core/store";
import {amountText, resolveToken} from "@/lib/core/tokens";
import type {PayToken} from "@/lib/core/tokens";
import type {Campaign} from "@/lib/core/types";
import {type Dict, useT} from "@/lib/i18n";
import {stageLabel, termCopy} from "@/lib/i18n/format";
import {platformName} from "@/lib/i18n/format";

/**
 * 광고 한 건을 크리에이터 눈으로 본 화면.
 *
 * 좌우로 나눈다: **왼쪽은 이 광고가 뭔지, 오른쪽은 지금 내가 할 일**이다.
 * 한 줄로 쌓아 두면 판단 재료(배경·금액·조건)와 행동(초안·주소 넣기)이 섞여서,
 * 참여를 고민하는 사람과 이미 참여한 사람이 같은 스크롤을 훑어야 한다.
 *
 * ⚠️ 모바일에서는 나뉘지 않는다(텔레그램 인앱이 기본이다). 그래서 DOM 순서는
 * 할 일이 먼저고, 넓어질 때만 `lg:order-*`로 왼쪽·오른쪽을 뒤집는다.
 * 순서를 바꾸면 폭 380px에서 할 일이 스크롤 아래로 밀린다.
 *
 * 스키마 문자열·가스·서명은 쓰지 않는다. 그걸 몰라도 돈은 들어온다. 예외는
 * `OnchainPanel` 하나 — 남이 검증할 수 있다는 게 이 서비스의 주장이라 그 근거는
 * 크리에이터에게도 열어 두되, 접어서 맨 아래에 둔다.
 */

/**
 * 무엇을 기준으로 정산되는지 — 데이터 소스를 사람 말로 옮긴다.
 *
 * `세요`(세다)를 쓰면 안 된다. `-세요` 존댓말 명령형으로 읽혀서
 * "주문 수로 세라"는 지시문이 된다. 무엇을 재는지 명사로 끝낸다.
 *
 * 같은 이유로 주어를 지우면 안 된다. `올리신 게시물을 직접 확인해요`는
 * 누가 확인하는지가 없어서 "네가 확인해라"로 읽힌다 — 세는 쪽은 NARU다.
 */

const TONE: Record<string, "good" | "bad" | "mock" | "neutral"> = {
  open: "neutral",
  joined: "mock",
  review: "neutral",
  rejected: "bad",
  approved: "mock",
  ready: "mock",
  posted: "neutral",
  earning: "good",
  done: "neutral",
};

/**
 * `무엇을 하면 얼마` — 한 줄.
 *
 * 항목 목록·금액 카드를 다 읽어야 알 수 있던 것을 문장 하나로 옮긴다.
 * 지어내지 않는다: 플랫폼은 참여 조건, 건수는 1인 상한, 금액은 단가 그대로다.
 *
 * `goalId`로 만들면 안 된다 — 체인 캠페인에서 실제로 엉뚱한 값(Web3 광고에 `뷰티`)이
 * 들어가 있었다. 여기 쓰는 값은 전부 체인에서 읽히는 것들이다.
 */
function whatToDo(t: Dict, c: Campaign, token: PayToken): string {
  const platform = c.eligibility.platform ? platformName(t, c.eligibility.platform) : "SNS";
  const post = c.terms.find((t) => t.kind === "post");
  if (post) {
    return t.me.campaign.whatToDo(
      platform,
      post.perPerson,
      termCopy(t, post.kind).unitLabel,
      amountText(post.unitPrice, token),
    );
  }
  /* 게시 항목이 없는 광고도 있다(유지·전환만). 그때는 첫 항목의 단가를 말한다 */
  const first = c.terms[0];
  if (!first) return "";
  const copy = termCopy(t, first.kind);
  return t.me.campaign.rate(copy.label, copy.unitLabel, amountText(first.unitPrice, token));
}

/* ─────────────────────── 페이지 ─────────────────────── */

export default function MyCampaignPage() {
  const t = useT();
  const C = t.me.campaign;
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";
  const {ready, chainLoaded} = useApp();
  const {me} = useMe();
  const row = useMyCampaign(id);

  /* router.query는 첫 페인트에 비어 있다. 그때 "없는 광고"를 띄우면 안 된다 */
  if (!ready || !router.isReady) return <MeShell>{null}</MeShell>;
  /*
   * 체인 캠페인 주소로 바로 들어온 경우(랜딩에서 광고를 누르고 로그인한 사람이
   * 그렇다) 목록이 도착하기 전까지는 "없는 광고"가 아니라 아직 모르는 것이다.
   */
  if (!row && !chainLoaded && id.startsWith("chain_")) return <MeShell>{null}</MeShell>;

  if (!row) {
    return (
      <MeShell title={C.notFound} back={{href: "/me", label: C.backJoined}}>
        <Card className="p-8 text-center text-[13px] text-muted">{C.notFoundBody}</Card>
      </MeShell>
    );
  }

  const c = row.campaign;
  /* 컨트랙트가 세는 단위. 원화는 예치 시점 기준값으로 환산한 표시다 */
  const token = resolveToken(c.token, c.tokenRate);

  /*
   * 돌아갈 곳은 들어온 곳에 맞춘다.
   * 참여 전이면 `/me`에 이 광고가 없어서, "내가 참여중인 광고"로 보내면 빈손으로 돌아간다.
   */
  const back = row.joined
    ? {href: "/me", label: C.backJoined}
    : {href: "/me/find", label: C.backFind};

  return (
    <MeShell back={back}>
      {/*
        머리글은 **캠페인**만 말한다: 누구의 광고인지 · 제목 · 무엇을 하면 얼마.

        광고주 소개는 아래 `BrandCard`로 내렸다. 여기 한 줄로 얹어 두면 캠페인 제목
        바로 위에 붙어서 캠페인 설명으로 읽힌다 — 회사 소개와 이번 광고 이야기는
        다른 것이다. 이름만 남긴다 (누구 광고인지는 제목보다 먼저 알아야 한다).
      */}
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-[15px] font-bold text-fg">{c.brand}</span>
        {c.product && c.product !== c.brand ? (
          <span className="text-[12px] text-dim">{c.product}</span>
        ) : null}
        {/*
          더 받을 게 남았을 때만 `정산 중`이 맞다. 1인 1건짜리는 지급된 순간
          끝인데도 같은 라벨이 떠서 "아직 안 됐나"로 읽혔다 (2026-08-20).
          확정 지급도 성과 예산도 안 남았으면 끝난 것이다.
        */}
        <Tag tone={TONE[row.stage]}>
          {row.stage === "earning" && row.guaranteed === 0 && row.pool === 0
            ? C.settledTag
            : stageLabel(t, row.stage)}
        </Tag>
      </div>

      <h1 className="mt-1.5 text-[22px] leading-snug font-bold tracking-tight">{c.title}</h1>

      {/*
        무엇을 하면 얼마인지 한 줄. 이 화면에서 제일 먼저 읽혀야 하는 문장이다.
        전에는 금액 카드에 숫자 넷과 단계 막대가 먼저 오고, 정작 할 일은
        스크롤 아래에 있었다.
      */}
      <p className="mt-2 text-[14px] leading-relaxed text-fg">
        {whatToDo(t, c, token)}
        {/*
          성과분에 단가가 없었다. `1,000,000 안에서 더`는 그 예산이 크다는 것만 알려주고
          내가 한 건 만들면 얼마인지는 안 알려준다. 결정에 쓰이는 숫자는 단가다.
        */}
        {row.pool > 0 ? (
          <span className="text-muted">
            {" · "}
            {row.terms
              .filter((t) => !t.fixed)
              .map((x) => {
                const copy = termCopy(t, x.term.kind);
                return C.rate(copy.label, copy.unitLabel, amountText(x.term.unitPrice, token));
              })
              .join(" · ")}{" "}
            {C.poolLeft(amountText(row.pool, token))}
          </span>
        ) : null}
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-dim">
        <li>{platformName(t, c.eligibility.platform)}</li>
        {c.eligibility.category ? <li>{c.eligibility.category}</li> : null}
        {c.eligibility.minFollowers > 0 ? (
          <li>{C.minFollowers(c.eligibility.minFollowers.toLocaleString("en-US"))}</li>
        ) : null}
        <li>
          {C.seats(c.seats, row.peers)}
        </li>
      </ul>

      {/*
        왼쪽 = 이 광고가 뭔지, 오른쪽 = 지금 할 일. 넓은 화면은 항상 이 배치다.

        모바일에서는 한 줄로 쌓이므로 순서를 참여 여부로 가른다:
        - 참여 전 → 설명이 먼저. 아직 무슨 광고인지 모르는 사람에게 `참여하기`를
          먼저 들이밀면 판단할 재료 없이 버튼만 보게 된다. 광고주 소개를 머리글에서
          카드로 내렸기 때문에 더 그렇다
        - 참여 후 → 할 일이 먼저. 설명은 이미 읽었고 지금 궁금한 건 내 차례다

        `items-start` — 두 열 높이가 다르다. 안 주면 짧은 쪽 카드가 늘어난다.
      */}
      <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">
        <div className={cx("space-y-4 lg:order-2", row.joined ? "order-1" : "order-2")}>
          <Action row={row} />

          {/* 올린 게시물 — 내 행동의 결과라 할 일 옆에 둔다 */}
          {row.submission?.postUrl ? (
            <a
              href={row.submission.postUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-5 py-4 transition-colors hover:border-fg/25"
            >
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-fg">{C.postedTitle}</div>
                <div className="truncate text-[11px] text-dim">{row.submission.postUrl}</div>
              </div>
              <span className="shrink-0 text-[12px] text-dim">{C.open}</span>
            </a>
          ) : null}
        </div>

        <div className={cx("space-y-4 lg:order-1", row.joined ? "order-2" : "order-1")}>
          {/* 이 광고 이야기 → 광고주 이야기. 페이지의 주인공이 캠페인이라 그 순서다 */}
          <CampaignAboutCard campaign={c} />
          <BrandCard campaign={c} />

          {/* 내 상태와 내 대금 */}
          <Card className="p-5">
            {/*
              참여 전에는 내 실적이 없다. 받은 금액 자리에 0을 두 개 세우지 않는다.

              ⚠️ 22px은 셸이 5xl(1024px)이라 들어가는 크기다. 3xl일 때는 열이
              356px밖에 안 돼서 `1,272,000 KRWx`가 두 줄로 접혔다 — 금액이 두 줄이면
              금액으로 안 읽힌다. 셸 폭을 줄이면 여기도 같이 줄여야 한다.
            */}
            <div className="grid grid-cols-2 gap-4">
              {row.joined ? (
                <div>
                  <div className="text-[11px] text-dim">{C.earned}</div>
                  <div className="tnum mt-0.5 text-[22px] font-bold text-tide">
                    {amountText(row.earned, token)}
                  </div>
                </div>
              ) : (
                <div>
                  {/* 이건 내 몫이 아니라 여럿이 나눠 갖는 예산이다. 라벨에서 그걸 말한다 */}
                  <div className="text-[11px] text-dim">{C.pool}</div>
                  <div className="tnum mt-0.5 text-[22px] font-bold text-fg">
                    {amountText(row.pool, token)}
                  </div>
                </div>
              )}
              <div>
                <div className="text-[11px] text-dim">
                  {row.joined ? C.guaranteedJoined : C.guaranteedOpen}
                </div>
                <div
                  className={cx(
                    "tnum mt-0.5 text-[22px] font-bold",
                    row.joined ? "text-fg" : "text-tide",
                  )}
                >
                  {amountText(row.guaranteed, token)}
                </div>
              </div>
            </div>

            <div className="mt-5 border-t border-line pt-4">
              <StageSteps stage={row.stage} hasReview={row.hasReview} />
            </div>

            {/* 모집 인원은 헤더 줄에 이미 있다. 여기서는 남은 기간만 말한다 */}
            <div className="mt-4 text-[11px] text-dim">
              {c.status === "closed"
                ? C.closed
                : row.daysLeft > 0
                  ? C.dday(row.daysLeft)
                  : C.recruitClosed}
            </div>
          </Card>

          {/* 지급 항목 */}
          <Card className="divide-y divide-line">
            <div className="px-5 py-3.5">
              <div className="text-[14px] font-bold text-fg">{C.terms.title}</div>
              {/* §8.1.1 — 조건에 쓰는 동사는 `고정되다`다. 돈이 아니라 해시다 */}
              <p className="mt-1 text-[11px] leading-relaxed text-dim">
                {C.terms.lead}
              </p>
            </div>
            {row.terms.map((t) => (
              <TermRow key={t.term.id} stat={t} token={token} />
            ))}
          </Card>
        </div>
      </div>

      {/*
        콘텐츠 작성 규칙 — 좌우 아래에 전체 폭으로 깐다.
        판단(왼쪽)에도 행동(오른쪽)에도 걸리는 내용이라 한쪽에 넣으면 다른 쪽에서 놓친다.
      */}
      <Card className="mt-4 p-5">
        <div className="text-[14px] font-bold text-fg">{C.rules.title}</div>
        {/*
          "모두 지켜야 승인된다"로만 쓰면 이 목록이 조건표가 되고, 우리가 파는 보증이
          사라진다. 목록 밖의 이유로는 못 자른다는 게 이 제품의 약속이다. 둘 다 적는다.
        */}
        <p className="mt-1 text-[11px] leading-relaxed text-dim">
          {C.rules.lead}
        </p>
        {/* 넓은 화면에서 한 줄에 하나씩 쌓으면 오른쪽이 통째로 빈다 */}
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {c.rules.map((r) => (
            <li key={r.id} className="flex items-start gap-2.5 text-[12px] leading-relaxed">
              {/* 라벨·색은 `lib/core/labels.ts` 한 곳에서 정한다. 여기서 또 쓰면 광고주 화면과 갈린다 */}
              <Tag tone={RULE_TONE[r.kind]}>{t.common.rule[r.kind]}</Tag>
              <span className="text-muted">{r.text}</span>
            </li>
          ))}
        </ul>
      </Card>

      {/*
        체인에서 읽은 숫자 — 맨 아래에 접어 둔다.
        검증 근거라 지우지 않지만, 참여를 결정하는 데 쓰이지 않으므로 할 일을 밀어내면 안 된다.
      */}
      <OnchainPanel campaign={c} me={me} />
    </MeShell>
  );
}
