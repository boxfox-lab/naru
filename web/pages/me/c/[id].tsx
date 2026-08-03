import Link from "next/link";
import {useRouter} from "next/router";
import {useMemo, useState} from "react";
import MeShell from "@/components/me/MeShell";
import StageSteps from "@/components/me/StageSteps";
import OnchainPanel from "@/components/me/OnchainPanel";
import {Button, Card, Input, Meter, Tag, Textarea, cx} from "@/components/ui";
import {bindPayoutAddress, bindReason} from "@/lib/creatorSession";
import {checkBrief, useApp, useMe, useMyCampaign} from "@/lib/demo/store";
import {amountText, resolveToken, won} from "@/lib/demo/tokens";
import type {MyCampaign, MyTermStat} from "@/lib/demo/store";
import type {PayToken} from "@/lib/demo/tokens";
import type {Campaign, RuleCheck, TermKind} from "@/lib/demo/types";

/**
 * 광고 한 건을 크리에이터 눈으로 본 화면.
 *
 * 순서가 곧 설계다: 얼마 받나 → 지금 뭘 해야 하나 → 무엇으로 세나 → 무엇을 지켜야 하나.
 * 스키마 문자열·가스·서명은 쓰지 않는다. 그걸 몰라도 돈은 들어온다.
 *
 * 예외가 하나 있다: `OnchainPanel`. 배포된 캠페인일 때만 붙고, 앱이 아니라
 * 컨트랙트에서 읽은 숫자라는 걸 밝힌다. 남이 검증할 수 있다는 게 이 서비스의
 * 핵심 주장이라, 그 근거는 크리에이터에게도 보여준다.
 */

/**
 * 무엇을 기준으로 정산되는지 — 데이터 소스를 사람 말로 옮긴다.
 *
 * `세요`(세다)를 쓰면 안 된다. `-세요` 존댓말 명령형으로 읽혀서
 * "주문 수로 세라"는 지시문이 된다. 무엇을 재는지 명사로 끝낸다.
 */
const HOW: Record<TermKind, string> = {
  post: "올리신 게시물을 직접 확인해요",
  retention: "게시물이 그대로 있는지 주기적으로 확인해요",
  conversion: "받으신 할인코드로 들어온 주문 수예요",
  install: "설치가 확인된 수예요",
  engagement: "X 게시물의 도달 수예요",
  visitors: "링크를 타고 들어온 방문 수예요",
  referral: "새로 생긴 지갑 수예요",
  tvl: "레퍼럴로 들어온 예치 금액이에요",
  volume: "데려오신 분들의 거래 금액이에요",
  follower: "캠페인 기간에 늘고 유지된 팔로워 수예요",
};

const TONE: Record<string, "good" | "bad" | "mock" | "neutral"> = {
  open: "neutral",
  joined: "mock",
  review: "neutral",
  rejected: "bad",
  approved: "mock",
  posted: "neutral",
  earning: "good",
  done: "neutral",
};

/** 초안 초기값 — 일부러 광고 표기를 빼 뒀다. 검수가 이걸 잡아낸다 */
function seedDraft(c: Campaign) {
  const code = c.discountCode || "코드";
  return `${code} 코드로 15% 할인!

한 달 써본 ${c.product || "제품"} 후기예요. 비건 인증 받은 제품이라
민감성 피부인 저도 부담 없이 썼어요.

밤에 3방울씩, 건조한 부위 위주로 발랐습니다.`;
}

function CheckRow({check}: {check: RuleCheck}) {
  const icon = check.state === "pass" ? "✓" : check.state === "fail" ? "✕" : "◷";
  const tone =
    check.state === "pass" ? "text-tide" : check.state === "fail" ? "text-alert" : "text-dim";
  return (
    <li className="flex gap-2.5 text-[12px] leading-relaxed">
      <span className={cx("mt-px shrink-0 font-bold", tone)}>{icon}</span>
      <span className={check.state === "fail" ? "text-fg" : "text-muted"}>
        {check.text}
        {check.note ? <span className="ml-1 text-dim">· {check.note}</span> : null}
      </span>
    </li>
  );
}

/* ─────────────────────── 지금 할 일 ─────────────────────── */

/** 초안을 쓰고 검수받는 곳. 처음 쓸 때와 되돌아왔을 때 같은 화면을 쓴다 */
function DraftPanel({row}: {row: MyCampaign}) {
  const {dispatch} = useApp();
  const c = row.campaign;
  const [draft, setDraft] = useState(() => row.submission?.body ?? seedDraft(c));

  const checks = useMemo(() => checkBrief(draft, c), [draft, c]);
  const failing = checks.filter((x) => x.state === "fail").length;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[14px] font-bold text-fg">올리기 전에 검수받기</span>
        <Tag tone={failing ? "bad" : "good"}>
          {failing ? `${failing}곳 고쳐주세요` : "이대로 보내도 됩니다"}
        </Tag>
      </div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
        여기서 통과한 내용대로 올리면 대금을 받으십니다. 올린 뒤에 말이 바뀌는 일이 없습니다.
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
        {failing > 0 ? `${failing}곳 고치면 보낼 수 있어요` : "검수 요청 보내기"}
      </Button>
    </Card>
  );
}

/** 어디에 올리는 광고인지에 맞춰 예시 주소를 바꾼다 */
const PLACEHOLDER: Record<string, string> = {
  Instagram: "https://instagram.com/p/…",
  TikTok: "https://tiktok.com/@…",
  X: "https://x.com/…",
  YouTube: "https://youtube.com/watch?v=…",
};

/**
 * 검수를 통과했다. 올리고 주소만 넣으면 된다.
 *
 * 주소를 넣으면 서버가 그 게시물을 실제로 읽고 규칙을 다시 돌린다 (`/api/observe`).
 * 통과하면 광고주를 기다리지 않고 그 자리에서 게시 대금이 들어온다.
 *
 * X만 읽을 수 있다. 다른 플랫폼은 아직 관측 경로가 없어서 예전처럼 광고주가
 * 눈으로 확인한다 — 못 하는 걸 하는 척하지 않는다 (UX.md §8.1).
 */
function PostPanel({campaign}: {campaign: Campaign}) {
  const {dispatch} = useApp();
  const {me} = useMe();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  /** 관측 결과. 통과면 바로 정산되므로 여기 남아 있는 건 실패·보류뿐이다 */
  const [result, setResult] = useState<
    | null
    | {kind: "error"; message: string}
    | {kind: "failed"; checks: RuleCheck[]; author: string}
    | {kind: "pending"; reason: string}
  >(null);

  const platform = campaign.eligibility.platform;
  const observable = platform === "X";

  /** 관측 없이 넣는다. 광고주가 눈으로 확인하는 예전 경로다 */
  const submitPlain = () => dispatch({type: "SUBMIT_POST", campaignId: campaign.id, url: url.trim()});

  const submit = async () => {
    if (!observable) return submitPlain();

    setBusy(true);
    setResult(null);
    let data: ObserveResponse;
    try {
      const res = await fetch("/api/observe", {
        method: "POST",
        headers: {"content-type": "application/json"},
        body: JSON.stringify({url: url.trim()}),
      });
      data = (await res.json()) as ObserveResponse;
    } catch {
      /* 우리 서버에 닿지 못한 것이다. 크리에이터 잘못이 아니니 접수는 받는다 */
      setBusy(false);
      setResult({kind: "pending", reason: "확인 서버에 연결하지 못했어요"});
      return;
    }
    setBusy(false);

    if ("error" in data && data.error) return setResult({kind: "error", message: data.error});
    if (data.status === "deleted") {
      return setResult({kind: "error", message: "그 주소에 게시물이 없어요. 주소를 확인해 주세요."});
    }
    if (data.status !== "ok" || !data.observation) {
      return setResult({kind: "pending", reason: data.reason ?? "지금은 확인할 수 없어요"});
    }

    const o = data.observation;

    /*
     * 연결한 계정이 올린 글인가.
     * 이게 없으면 남의 글 주소를 넣어도 규칙만 맞으면 통과한다.
     */
    if (me?.xHandle && o.authorHandle.toLowerCase() !== me.xHandle.toLowerCase()) {
      return setResult({
        kind: "error",
        message: `@${o.authorHandle} 이 올린 글이에요. 연결한 계정(@${me.xHandle})으로 올린 글의 주소를 넣어주세요.`,
      });
    }

    /* 초안 검수에 쓴 그 함수를 게시본에 다시 돌린다. 사전·사후가 같아야 말이 맞는다 */
    const checks = checkBrief(o.restored, campaign);
    const verified = checks.every((c) => c.state !== "fail");

    if (!verified) return setResult({kind: "failed", checks, author: o.authorHandle});

    /*
     * 온체인 캠페인이면 진짜로 지급한다.
     * 서버가 주소를 다시 관측하고, 어테스테이션을 발급하고, `pay()`를 부른다.
     * 크리에이터는 서명하지 않는다 — 지갑을 모르는 채로 돈을 받는 게 §6 철칙이다.
     * 실패해도 화면 정산은 그대로 간다. 이유는 광고주 화면에 남는다.
     */
    let payTx: string | undefined;
    if (campaign.onchainId != null && me) {
      /*
       * 받을 주소와 X 계정은 본문으로 보내지 않는다 — 서버가 세션에서 꺼낸다.
       * 보내면 아무 주소나 적어서 남의 성과를 가로챌 수 있다 (`/api/payout`).
       * 주소를 세션에 묶는 서명만 여기서 미리 해 둔다.
       */
      const bound = await bindPayoutAddress(me.id);
      if (!bound.ok) {
        setResult({kind: "error", message: bindReason(bound)});
        return;
      }
      if (me.address !== bound.address) {
        dispatch({type: "SET_CREATOR_ADDRESS", address: bound.address});
      }
      setBusy(true);
      try {
        const res = await fetch("/api/payout", {
          method: "POST",
          headers: {"content-type": "application/json"},
          body: JSON.stringify({
            url: url.trim(),
            campaignId: campaign.onchainId,
            termId: campaign.terms.findIndex((t) => t.kind === "post"),
            units: 1,
            credential: {
              score: me.temp,
              followers: me.followers,
              category: campaign.eligibility.category,
              platform: campaign.eligibility.platform,
            },
          }),
        });
        const paid = await res.json();
        if (paid.status === "paid") payTx = paid.payTx;
        else if (paid.status === "failed") setResult({kind: "error", message: paid.reason});
        else if (paid.status === "awaiting_approval") {
          setResult({
            kind: "error",
            message: "광고주 승인이 아직 체인에 기록되지 않았어요. 승인되면 대금이 나갑니다.",
          });
        } else if (paid.status === "no_x_link") {
          setResult({
            kind: "error",
            message: "X 계정 연결을 다시 해주세요. 내 정보에서 코드를 올린 글 주소를 넣으면 됩니다.",
          });
        }
      } catch {
        /* 온체인이 안 됐다고 화면 정산까지 막지 않는다 */
      }
      setBusy(false);
    }

    dispatch({
      type: "SUBMIT_POST",
      campaignId: campaign.id,
      url: url.trim(),
      payTx,
      observation: {
        postId: o.postId,
        authorHandle: o.authorHandle,
        text: o.restored,
        createdAt: o.createdAt,
        metrics: o.metrics,
        snapshotHash: o.snapshotHash,
        fetchedAt: o.fetchedAt,
        checks,
        verified: true,
      },
    });
  };

  return (
    <Card className="border border-tide/25 p-5">
      <div className="text-[14px] font-bold text-tide">검수를 통과했어요</div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
        검수받은 그대로 올린 다음, 게시물 주소를 넣어주세요.
        {observable ? " 주소를 넣으면 바로 확인하고, 통과하면 게시 대금이 들어옵니다." : null}
      </p>
      {/* 계정을 안 묶으면 "이 사람이 올렸다"를 말할 수 없다. 한 번만 하면 된다 */}
      {observable && !me?.xHandle ? (
        <div className="mt-4 rounded-lg border border-lantern/30 bg-lantern/6 p-3">
          <div className="text-[12px] font-semibold text-fg">X 계정을 먼저 연결해 주세요</div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            내 계정으로 올린 글이라는 걸 확인해야 대금이 나갑니다. 한 번만 하면 됩니다.
          </p>
          <Link href="/me/profile" className="mt-2 inline-block text-[12px] text-tide underline-offset-2 hover:underline">
            내 기록 → 계정에서 연결하기
          </Link>
        </div>
      ) : null}

      <Input
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setResult(null);
        }}
        placeholder={PLACEHOLDER[platform] ?? "https://…"}
        className="mt-4"
        inputMode="url"
      />

      {result?.kind === "error" ? (
        <p className="mt-3 text-[12px] text-alert">{result.message}</p>
      ) : null}

      {/* 규칙이 깨졌다. 무엇이 깨졌는지 보여주고 고칠 기회를 준다 — 반려가 아니다 */}
      {result?.kind === "failed" ? (
        <div className="mt-3 rounded-lg border border-alert/30 bg-alert/6 p-3">
          <div className="text-[12px] font-semibold text-alert">
            올라온 글이 검수받은 내용과 달라요
          </div>
          <ul className="mt-2 space-y-1.5">
            {result.checks
              .filter((c) => c.state === "fail")
              .map((c) => (
                <CheckRow key={c.ruleId} check={c} />
              ))}
          </ul>
          <p className="mt-2 text-[11px] text-dim">
            게시물을 고친 뒤 다시 넣어주세요. 확인한 계정은 @{result.author}입니다.
          </p>
        </div>
      ) : null}

      {/* 관측 실패는 미달성이 아니다. 접수는 받고 광고주가 눈으로 확인한다 */}
      {result?.kind === "pending" ? (
        <div className="mt-3 rounded-lg border border-line bg-ink/40 p-3">
          <div className="text-[12px] text-fg">지금은 X에서 게시물을 읽지 못했어요</div>
          <p className="mt-1 text-[11px] leading-relaxed text-dim">
            {result.reason} · 올리신 게 잘못된 게 아닙니다. 그대로 접수하면 광고주가 확인합니다.
          </p>
          <Button size="sm" variant="outline" className="mt-2 w-full" onClick={submitPlain}>
            그대로 접수하기
          </Button>
        </div>
      ) : null}

      <Button size="lg" className="mt-3 w-full" disabled={!url.trim() || busy} onClick={submit}>
        {busy ? "게시물 확인 중…" : observable ? "확인하고 정산받기" : "주소 보내기"}
      </Button>
    </Card>
  );
}

/** `/api/observe` 응답 */
type ObserveResponse = {
  status?: "ok" | "deleted" | "unavailable";
  reason?: string;
  error?: string;
  observation?: {
    postId: string;
    authorHandle: string;
    restored: string;
    createdAt: number | null;
    metrics: {like?: number; reply?: number};
    snapshotHash: string;
    fetchedAt: number;
  };
};

function WaitPanel({title, body}: {title: string; body: string}) {
  return (
    <Card className="p-5">
      <div className="text-[14px] font-bold text-fg">{title}</div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{body}</p>
    </Card>
  );
}

function JoinPanel({row}: {row: MyCampaign}) {
  const {dispatch} = useApp();
  const {me} = useMe();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const ok = row.eligibility.ok;
  const c = row.campaign;

  /*
   * 참여를 누르면 그 자리에서 체인에 올린다.
   *
   * 전에는 지급할 때가 되어서야 `joinCampaign`이 나갔다. 그래서 광고주가
   * "지금 몇 명이 잡았나"를 체인에서 볼 수 없었다 (TODO §2.3).
   *
   * 온체인 등록이 실패해도 화면 참여는 시킨다. 게시물을 낼 때 서버가 한 번 더
   * 시도하므로 막히지 않는다 — 대신 왜 안 됐는지는 적어 준다.
   */
  const join = async () => {
    if (!me) return;
    setBusy(true);
    setNote(null);

    if (c.onchainId != null) {
      /* 대금 받을 지갑이 없으면 참여를 체인에 기록할 수 없다. 이유를 적고 멈춘다 */
      const bound = await bindPayoutAddress(me.id);
      if (!bound.ok) {
        setBusy(false);
        setNote(bindReason(bound));
        return;
      }
      if (me.address !== bound.address) {
        dispatch({type: "SET_CREATOR_ADDRESS", address: bound.address});
      }
      try {
        const res = await fetch("/api/join", {
          method: "POST",
          headers: {"content-type": "application/json"},
          body: JSON.stringify({
            campaignId: c.onchainId,
            credential: {
              score: me.temp,
              followers: me.followers,
              category: c.eligibility.category,
              platform: c.eligibility.platform,
            },
          }),
        });
        const body = await res.json();
        /*
         * 조건으로 걸린 값을 확인할 수단이 없으면 서버가 서명을 거절한다.
         * 확인하지 않은 값을 확인했다고 선언하지 않기 때문이다 — 참여도 여기서 멈춘다.
         * 화면 참여만 시켜 두면 나중에 지급에서 막혀 헛일이 된다.
         */
        if (body.status === "unverifiable") {
          setBusy(false);
          setNote(body.reason);
          return;
        }
        if (body.status === "failed") setNote(body.reason);
      } catch {
        /* 서버에 못 붙어도 화면 참여는 시킨다 */
      }
    }

    setBusy(false);
    dispatch({type: "JOIN", campaignId: c.id});
  };

  return (
    <Card className="p-5">
      <div className="text-[14px] font-bold text-fg">참여 조건</div>
      <ul className="mt-3 space-y-2.5">
        {row.eligibility.checks.map((x) => (
          <li key={x.label} className="flex items-center justify-between gap-3 text-[12px]">
            <span className="text-muted">{x.label}</span>
            <span className={cx("tnum flex items-center gap-1.5", x.ok ? "text-tide" : "text-alert")}>
              {x.value} <span className="font-bold">{x.ok ? "✓" : "✕"}</span>
            </span>
          </li>
        ))}
      </ul>
      {note ? (
        <p className="mt-4 rounded-lg border border-lantern/30 bg-lantern/6 p-3 text-[11px] leading-relaxed text-muted">
          {note}
        </p>
      ) : null}
      <Button size="lg" className="mt-5 w-full" disabled={!ok || busy} onClick={join}>
        {!ok ? "조건에 맞지 않아요" : busy ? "참여 중…" : "참여하기"}
      </Button>
    </Card>
  );
}

function Action({row}: {row: MyCampaign}) {
  const sub = row.submission;

  if (!row.joined) return <JoinPanel row={row} />;

  switch (row.stage) {
    case "joined":
    case "rejected":
      return <DraftPanel row={row} />;
    case "review":
      return (
        <WaitPanel
          title="검수 결과를 기다리는 중이에요"
          body="광고주가 보낸 초안을 보고 있습니다. 결과가 나오면 여기에 표시됩니다."
        />
      );
    case "approved":
      return <PostPanel campaign={row.campaign} />;
    case "posted":
      return (
        <WaitPanel
          title="게시물을 확인하는 중이에요"
          body={sub?.postUrl ?? "확인이 끝나면 게시 대금이 바로 들어옵니다."}
        />
      );
    default:
      return null;
  }
}

/* ─────────────────────── 지급 항목 ─────────────────────── */

function TermRow({stat, token}: {stat: MyTermStat; token: PayToken}) {
  const {term: t} = stat;
  const poolLeft = Math.max(0, t.budget - t.spent);

  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-fg">{t.label}</span>
        <span className="tnum text-[13px] font-semibold text-fg">
          {amountText(t.unitPrice, token)}
          <span className="text-[11px] font-normal text-dim"> / {t.unitLabel}</span>
        </span>
      </div>

      {/* 유지 항목은 남은 날짜가 전부다 */}
      {stat.retention ? (
        <>
          <div className="mt-2">
            <Meter value={stat.retention.passed} max={stat.retention.needed} />
          </div>
          <p className="mt-2 text-[11px] text-dim">
            {stat.myUnits > 0
              ? `${amountText(stat.myAmount, token)} 받음`
              : stat.retention.passed > 0
                ? `${stat.retention.needed}일 중 ${stat.retention.passed}일 지남 · ${stat.retention.needed - stat.retention.passed}일 더 두면 지급`
                : `게시하고 ${stat.retention.needed}일 두면 지급`}
          </p>
        </>
      ) : stat.fixed ? (
        <p className="mt-2 text-[11px] text-dim">
          {stat.myUnits > 0 ? (
            <span className="font-semibold text-tide">{amountText(stat.myAmount, token)} 받음</span>
          ) : (
            "검수받은 대로 올리면 지급되는 확정 대금이에요"
          )}
        </p>
      ) : (
        <>
          <div className="mt-2">
            <Meter value={t.spent} max={t.budget} />
          </div>
          <p className="mt-2 text-[11px] text-dim">
            {stat.myUnits > 0 ? (
              <>
                <span className="font-semibold text-tide">
                  {stat.myUnits}
                  {t.unitLabel} 확인 · {amountText(stat.myAmount, token)} 받음
                </span>
                <span> · </span>
              </>
            ) : null}
            이 광고에 {amountText(poolLeft, token)} 남음
          </p>
        </>
      )}

      <p className="mt-1.5 text-[11px] text-dim">{HOW[t.kind]}</p>
    </div>
  );
}

/* ─────────────────────── 페이지 ─────────────────────── */

export default function MyCampaignPage() {
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";
  const {ready} = useApp();
  const {me} = useMe();
  const row = useMyCampaign(id);

  /* router.query는 첫 페인트에 비어 있다. 그때 "없는 광고"를 띄우면 안 된다 */
  if (!ready || !router.isReady) return <MeShell>{null}</MeShell>;

  if (!row) {
    return (
      <MeShell title="광고를 찾을 수 없어요" back={{href: "/me", label: "내 광고"}}>
        <Card className="p-8 text-center text-[13px] text-muted">주소를 확인해 주세요.</Card>
      </MeShell>
    );
  }

  const c = row.campaign;
  /* 컨트랙트가 세는 단위. 원화는 예치 시점 기준값으로 환산한 표시다 */
  const token = resolveToken(c.token, c.tokenRate);

  return (
    <MeShell back={{href: "/me", label: "내 광고"}}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] text-dim">{c.brand}</span>
        <Tag tone={TONE[row.stage]}>{row.stageLabel}</Tag>
      </div>
      <h1 className="mt-1.5 text-[24px] leading-snug font-bold tracking-tight">{c.title}</h1>

      {/* 내 대금 */}
      <Card className="mt-5 p-5">
        {/* 참여 전에는 내 실적이 없다. 받은 금액 자리에 0을 두 개 세우지 않는다 */}
        <div className="grid grid-cols-2 gap-5">
          {row.joined ? (
            <div>
              <div className="text-[11px] text-dim">받은 대금</div>
              <div className="tnum mt-0.5 text-[22px] font-bold text-tide">{amountText(row.earned, token)}</div>
            </div>
          ) : (
            <div>
              <div className="text-[11px] text-dim">성과에 따라</div>
              <div className="tnum mt-0.5 text-[22px] font-bold text-fg">{amountText(row.pool, token)}</div>
            </div>
          )}
          <div>
            <div className="text-[11px] text-dim">
              {row.joined ? "받을 확정 대금" : "조건 채우면 확정"}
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
          <StageSteps stage={row.stage} />
        </div>

        <div className="mt-4 flex flex-wrap justify-between gap-2 text-[11px] text-dim">
          <span>
            {c.status === "closed"
              ? "끝난 광고예요"
              : row.daysLeft > 0
                ? `모집 마감까지 ${row.daysLeft}일`
                : "모집이 마감됐어요"}
          </span>
          <span>
            모집 {c.seats}명 · {row.peers}명 참여 중
          </span>
        </div>
      </Card>

      <div className="mt-4">
        <Action row={row} />
      </div>

      {/* 체인에 적힌 것 — 다리(onchainId)가 있을 때만 그린다 */}
      <OnchainPanel campaign={c} me={me} />

      {/* 지급 항목 */}
      <Card className="mt-4 divide-y divide-line">
        <div className="px-5 py-3.5">
          <div className="text-[14px] font-bold text-fg">무엇을 하면 얼마</div>
          <p className="mt-1 text-[11px] leading-relaxed text-dim">
            조건은 광고가 열릴 때 확정됐습니다. 지금은 바뀌지 않습니다.
          </p>
        </div>
        {row.terms.map((t) => (
          <TermRow key={t.term.id} stat={t} token={token} />
        ))}
      </Card>

      {/* 요청사항 */}
      <Card className="mt-4 p-5">
        <div className="text-[14px] font-bold text-fg">지켜야 할 것</div>
        <p className="mt-1 text-[11px] leading-relaxed text-dim">
          이 목록에 없는 이유로 대금을 못 받는 일은 없습니다.
        </p>
        <ul className="mt-4 space-y-2.5">
          {c.rules.map((r) => (
            <li key={r.id} className="flex items-start gap-2.5 text-[12px] leading-relaxed">
              <Tag tone={r.kind === "forbid" ? "bad" : r.kind === "must" ? "good" : "neutral"}>
                {r.kind === "forbid" ? "금지" : r.kind === "must" ? "필수" : r.kind === "tone" ? "톤" : "유지"}
              </Tag>
              <span className="text-muted">{r.text}</span>
            </li>
          ))}
        </ul>
      </Card>

      {/* 올린 게시물 */}
      {row.submission?.postUrl ? (
        <a
          href={row.submission.postUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-5 py-4 transition-colors hover:border-fg/25"
        >
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-fg">올린 게시물</div>
            <div className="truncate text-[11px] text-dim">{row.submission.postUrl}</div>
          </div>
          <span className="shrink-0 text-[12px] text-dim">열기 ↗</span>
        </a>
      ) : null}
    </MeShell>
  );
}
