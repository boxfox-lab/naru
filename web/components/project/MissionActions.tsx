import Link from "next/link";
import {useEffect, useState} from "react";
import {Button, Input} from "@/components/ui";
import {replyTarget, roomLeft, tweetDraft} from "@/lib/core/mission";
import type {Campaign, Mission, Term} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {claimFarcasterMission, claimHoldMission, claimQuizMission, claimTelegram, claimTxMission, joinCampaign, submitMissionWork, prepareClaim, requestPayout, submitClaim, type MissionStatusResponse} from "@/remotes";
import {isV2, switchToGiwa, txUrl} from "@/lib/chain";
import {chainAddressUrl} from "@/lib/chain/evmChains";
import {submissionMessage} from "@/lib/core/submission";
import {ensureWalletProvider} from "@/lib/chain/walletConnect";
import {rawToTokenUnits} from "@/lib/chain/onchain";
import {safeHttpUrl} from "@/lib/utils/url";
import {TelegramLogin, telegramLoginReady} from "./TelegramLogin";

/**
 * 미션 카드의 행동 — 프로젝트 페이지(`/[slug]`)에서 미션을 하나씩 해결한다 (PROJECT-PAGES.md §6.1).
 *
 * 페이지는 공개라 정적으로 그리고, 여기만 로그인한 사람의 상태를 본다. 상태는 체인 값이다
 * (`/api/mission/status`) — 브라우저 저장소의 지급 기록을 쓰지 않는다.
 *
 * 브라우저에 남기는 건 **편의**뿐이다: 초대자 핸들(트윗 초안에 넣으려고) · 제출한 글 주소
 * (게시 유지 보너스를 청구할 때 다시 안 붙여 넣게). 판정 근거가 아니다 — 서버가 체인으로 다시 본다.
 */

export interface Viewer {
  status: MissionStatusResponse | null;
  /** 지갑 세션의 X 핸들 (체인 신원). 없으면 초대 링크를 못 만든다 */
  xHandle: string | null;
  /** 초대 링크로 들어왔으면 그 사람 핸들 */
  inviter: string | null;
  slug: string;
  /** 행동 직후 다시 읽기. 방금 한 항목을 알려 주면 그 항목만 체인에서 다시 읽는다 (나머지는 색인기) */
  refresh: (focus?: {campaignId: number; termId?: number}) => void;
}

const postKey = (campaignId: number, termId: number) => `naru:post:${campaignId}:${termId}`;
const store = {
  get(key: string): string {
    try {
      return localStorage.getItem(key) ?? "";
    } catch {
      return "";
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* 사생활 보호 모드 — 편의를 못 줄 뿐이다 */
    }
  },
};

/** 초대 링크. 핸들이 곧 초대 기록의 근거라(피초대자 글의 @태그) 링크에도 핸들을 쓴다 */
const inviteLink = (viewer: Viewer) => `${typeof window === "undefined" ? "" : window.location.origin}/${viewer.slug}?ref=${viewer.xHandle}`;

export function MissionActions({
  campaign,
  term,
  termId,
  viewer,
  group = [termId],
}: {
  campaign: Campaign;
  term: Term;
  termId: number;
  viewer: Viewer;
  /** 하나로 묶어 보여 주는 초대 항목들 (상한 10 + 무제한). 받은 건수는 합친다 */
  group?: number[];
}) {
  const t = useT();
  const A = t.project.act;
  const mission = term.mission!;
  const id = campaign.onchainId!;
  const st = viewer.status;

  /* 로그인 안내는 시즌 머리에 한 번만 둔다 (`SeasonGate`). 카드마다 되풀이하지 않는다 */
  if (!st?.session) return null;
  const mine = st.campaigns?.[id];
  const claimed = mine?.claimed[termId] ?? 0;
  /* 상한 0 은 무제한이다 — `>=` 로 재면 0 이 언제나 "다 받음" 이 된다 */
  const done = claimed !== null && roomLeft(term.perPerson, claimed) === 0;
  const progress = term.perPerson > 1 ? ` ${A.progress(claimed ?? 0, term.perPerson)}` : "";

  if (done && mission.template !== "referral") {
    return (
      <>
        <p className="mt-3 text-[13px] font-bold text-tide">
          ✓ {isV2(id) ? A.accrued : A.received}
          {progress}
        </p>
        {/* 받은 순간이 공유할 마음이 가장 큰 때다 — 기준 트윗을 받았으면 초대를 권한다 */}
        {mission.template === "tweet" && viewer.xHandle ? (
          <div className="mt-2 text-[12px] text-dim">
            {A.shareAfterPaid} <ShareX title={campaign.title} viewer={viewer} />
          </div>
        ) : null}
      </>
    );
  }
  if (mission.template === "join") return <JoinAction id={id} viewer={viewer} />;
  if (mine?.joined === false) return <p className="mt-3 text-[13px] text-dim">{A.joinFirst}</p>;
  if (mission.template === "tweet") return <TweetAction id={id} termId={termId} mission={mission} viewer={viewer} />;
  if (mission.template === "referral") {
    const count = group.reduce((sum, i) => sum + (mine?.claimed[i] ?? 0), 0);
    const unlimited = group.some((i) => campaign.terms[i]?.perPerson === 0);
    const sourceTpl = campaign.terms[mission.params.source as number]?.mission?.template;
    return (
      <ReferralAction
        viewer={viewer}
        title={campaign.title}
        progress={unlimited ? A.invitedCount(count) : A.progress(count, term.perPerson)}
        how={sourceTpl === "keep_post" ? A.inviteKeepHow : A.inviteHow}
        invites={sourceTpl === "keep_post" ? undefined : (mine?.invites ?? null)?.filter((r) => group.includes(r.termId))}
      />
    );
  }
  if (mission.template === "telegram_join") return <TelegramAction id={id} termId={termId} mission={mission} viewer={viewer} />;
  if (mission.template === "onchain_tx") return <TxAction id={id} termId={termId} mission={mission} viewer={viewer} />;
  if (mission.template === "manual") return <SubmitWork id={id} termId={termId} />;
  if (mission.template === "hold") return <HoldAction id={id} termId={termId} viewer={viewer} />;
  if (mission.template === "discord_join") return <DiscordAction id={id} termId={termId} mission={mission} viewer={viewer} />;
  if (mission.template === "farcaster") return <FarcasterAction id={id} termId={termId} mission={mission} viewer={viewer} />;
  if (mission.template === "quiz") return <QuizAction id={id} termId={termId} mission={mission} viewer={viewer} />;
  if (mission.template === "keep_post") {
    const at = mine?.keepAvailableAt[termId] ?? null;
    if (at === null) return <p className="mt-3 text-[13px] text-dim">{A.keepLocked}</p>;
    if (at * 1000 > Date.now()) {
      return <p className="mt-3 text-[13px] text-dim">{A.keepWait(new Date(at * 1000).toLocaleDateString())}</p>;
    }
    const source = mission.params.source as number;
    return <PostSubmit id={id} termId={termId} initial={store.get(postKey(id, source))} label={A.claimBonus} viewer={viewer} />;
  }
  return null;
}

function JoinAction({id, viewer}: {id: number; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="mt-3">
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          const r = await joinCampaign(id);
          setBusy(false);
          if (r.status === "joined" || r.status === "already" || r.status === "skipped") viewer.refresh({campaignId: id});
          else setError(apiErrorText(t, r));
        }}
      >
        {busy ? A.joining : A.join}
      </Button>
      {error ? <p className="mt-2 text-[12px] text-alert">{error}</p> : null}
    </div>
  );
}

function TweetAction({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const A = useT().project.act;
  const draft = tweetDraft(mission, viewer.inviter, viewer.xHandle);
  /* 답글 미션은 작성 창을 그 글의 답글로 연다 — 새 글로 쓰면 답글 판정에서 떨어진다 */
  const reply = replyTarget(mission);
  return (
    <div className="mt-3 space-y-2">
      <a
        href={`https://x.com/intent/post?text=${encodeURIComponent(draft)}${reply ? `&in_reply_to=${reply}` : ""}`}
        target="_blank"
        rel="noreferrer"
        className="inline-block text-[13px] font-bold text-tide"
      >
        {A.writeTweet} ↗
      </a>
      <PostSubmit id={id} termId={termId} initial={store.get(postKey(id, termId))} label={A.submit} viewer={viewer} />
    </div>
  );
}

/** 온체인 tx 미션 — 대상 컨트랙트를 쓰고, 보낸 tx 해시를 낸다. 서버가 GIWA 영수증으로 본다 */
function TxAction({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const [hash, setHash] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  return (
    <div className="mt-3 space-y-2">
      <a href={chainAddressUrl(mission.params.chain, String(mission.params.to))} target="_blank" rel="noreferrer" className="inline-block text-[13px] font-bold text-tide">
        {A.txOpen} ↗
      </a>
      <div className="flex gap-2">
        <Input value={hash} onChange={(e) => setHash(e.target.value)} placeholder={A.txHash} aria-label={A.txHash} />
        <Button
          size="sm"
          disabled={busy || !hash.trim()}
          onClick={async () => {
            setBusy(true);
            setNote(null);
            const r = await claimTxMission({campaignId: id, termId, hash: hash.trim()});
            setBusy(false);
            if (r.status === "paid") {
              setHash("");
              setNote({ok: true, text: isV2(id) ? A.accruedNote : A.paid});
              viewer.refresh({campaignId: id, termId});
            } else {
              setNote({ok: false, text: apiErrorText(t, r, r.status)});
            }
          }}
        >
          {busy ? A.checking : A.submit}
        </Button>
      </div>
      {note ? <p className={`text-[12px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}
    </div>
  );
}

/** 결과 한 줄 — 적립이면 적립 문구, 아니면 서버 코드를 문장으로 */
function useResult(id: number, termId: number, viewer: Viewer) {
  const t = useT();
  const A = t.project.act;
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  const done = (r: {status: string; code?: string}, extra?: string) => {
    if (r.status === "paid") {
      setNote({ok: true, text: isV2(id) ? A.accruedNote : A.paid});
      viewer.refresh({campaignId: id, termId});
      return true;
    }
    setNote({ok: false, text: extra ?? apiErrorText(t, r, r.status)});
    return false;
  };
  const line = note ? <p className={`text-[12px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null;
  return {done, line, setNote};
}

function HoldAction({id, termId, viewer}: {id: number; termId: number; viewer: Viewer}) {
  const A = useT().project.act;
  const [busy, setBusy] = useState(false);
  const {done, line} = useResult(id, termId, viewer);
  return (
    <div className="mt-3 space-y-2">
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          done(await claimHoldMission({campaignId: id, termId}));
          setBusy(false);
        }}
      >
        {busy ? A.checking : A.holdCheck}
      </Button>
      {line}
    </div>
  );
}

/**
 * 디스코드 가입 확인 — 디스코드 로그인으로 갔다가 이 페이지로 돌아온다 (`?dc=<결과>`).
 * 돌아온 결과는 이 항목의 카드에서 읽는다 — 페이지 위에 띄우면 어느 미션 얘기인지 모른다.
 */
function DiscordAction({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const [result, setResult] = useState<{ok: boolean; text: string} | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const dc = q.get("dc");
    if (!dc || q.get("dct") !== `${id}:${termId}`) return;
    setResult(dc === "paid" ? {ok: true, text: isV2(id) ? A.accruedNote : A.paid} : {ok: false, text: apiErrorText(t, {code: dc}, dc)});
    if (dc === "paid") viewer.refresh({campaignId: id, termId});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const url = safeHttpUrl(typeof mission.params.url === "string" ? mission.params.url : null);
  const back = typeof window === "undefined" ? "/" : `${window.location.pathname}?dct=${id}:${termId}`;
  return (
    <div className="mt-3 space-y-2">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" className="inline-block text-[13px] font-bold text-tide">
          {A.dcOpen} ↗
        </a>
      ) : null}
      <div>
        <a href={`/api/discord/start?c=${id}&t=${termId}&back=${encodeURIComponent(back)}`} className="inline-block text-[13px] font-bold text-tide">
          {A.dcVerify} →
        </a>
      </div>
      {result ? <p className={`text-[12px] ${result.ok ? "text-tide" : "text-alert"}`}>{result.text}</p> : null}
    </div>
  );
}

function FarcasterAction({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const A = useT().project.act;
  const [busy, setBusy] = useState(false);
  const {done, line} = useResult(id, termId, viewer);
  const [noLink, setNoLink] = useState(false);
  const label = String(mission.params.label ?? "");
  const href = mission.params.action === "follow" ? `https://farcaster.xyz/${label.replace(/^@/, "")}` : safeHttpUrl(label);
  return (
    <div className="mt-3 space-y-2">
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="inline-block text-[13px] font-bold text-tide">
          {A.fcOpen} ↗
        </a>
      ) : null}
      <div>
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await claimFarcasterMission({campaignId: id, termId});
            setBusy(false);
            setNoLink(!done(r) && r.code === "fc_no_link");
          }}
        >
          {busy ? A.checking : A.fcCheck}
        </Button>
      </div>
      {line}
      {/* 계정 연결은 프로필에서 한다 — 같은 화면이 X · Farcaster · 텔레그램 채널을 다 묶는다 */}
      {noLink ? (
        <Link href="/me/profile" className="inline-block text-[13px] font-bold text-tide">
          {A.fcLink} →
        </Link>
      ) : null}
    </div>
  );
}

function QuizAction({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const A = useT().project.act;
  const questions = (mission.params.questions as string[]) ?? [];
  const [answers, setAnswers] = useState<string[]>(questions.map(() => ""));
  const [busy, setBusy] = useState(false);
  const {done, line} = useResult(id, termId, viewer);
  return (
    <div className="mt-3 space-y-2">
      {questions.map((q, i) => (
        <label key={i} className="block text-[13px] text-muted">
          {i + 1}. {q}
          <Input className="mt-1" value={answers[i]} aria-label={q} onChange={(e) => setAnswers(answers.map((x, j) => (j === i ? e.target.value : x)))} />
        </label>
      ))}
      <Button
        size="sm"
        disabled={busy || answers.some((a) => !a.trim())}
        onClick={async () => {
          setBusy(true);
          const r = await claimQuizMission({campaignId: id, termId, answers});
          setBusy(false);
          done(r, r.code === "quiz_wrong" ? A.quizWrong(r.left ?? 0) : undefined);
        }}
      >
        {busy ? A.checking : A.quizSubmit}
      </Button>
      {line}
    </div>
  );
}

/**
 * 프로젝트 확인 미션 제출 — 지갑으로 서명해 낸다. 서명은 색인 서버가 직접 확인한다 (`/api/mission/submissions`).
 * 적립은 프로젝트가 관리 화면에서 한다 — 여기서는 "냈다" 까지다.
 */
function SubmitWork({id, termId}: {id: number; termId: number}) {
  const t = useT();
  const A = t.project.act;
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  return (
    <div className="mt-3 space-y-2">
      <p className="text-[13px] text-dim">{A.manualWait}</p>
      <Input value={url} placeholder={A.submitUrl} aria-label={A.submitUrl} onChange={(e) => setUrl(e.target.value)} />
      <Input value={note} maxLength={500} placeholder={A.submitNote} aria-label={A.submitNote} onChange={(e) => setNote(e.target.value)} />
      <Button
        size="sm"
        disabled={busy || !url.trim()}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const provider = await ensureWalletProvider();
            if (!provider) throw Object.assign(new Error("no wallet"), {code: "no_wallet"});
            const [address] = (await provider.request({method: "eth_requestAccounts"})) as string[];
            const issuedAt = Math.floor(Date.now() / 1000);
            const body = {campaignId: id, termId, url: url.trim(), note: note.trim(), issuedAt};
            const signature = (await provider.request({method: "personal_sign", params: [submissionMessage(body), address]})) as string;
            const r = await submitMissionWork({...body, address, signature});
            if (r.ok) {
              setMsg({ok: true, text: r.duplicate ? A.submittedDup : A.submitted});
              setUrl("");
              setNote("");
            } else setMsg({ok: false, text: apiErrorText(t, r, r.code ?? "")});
          } catch (err) {
            const code = (err as {code?: number | string})?.code;
            setMsg({ok: false, text: code === 4001 ? A.claimFailed.rejected : code === "no_wallet" ? A.claimFailed.no_wallet : A.claimFailed.default});
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? A.submitting : A.submitWork}
      </Button>
      {msg ? <p className={`text-[12px] ${msg.ok ? "text-tide" : "text-alert"}`}>{msg.text}</p> : null}
    </div>
  );
}

function PostSubmit({id, termId, initial, label, viewer}: {id: number; termId: number; initial: string; label: string; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={A.postUrl} aria-label={A.postUrl} />
        <Button
          size="sm"
          disabled={busy || !url.trim()}
          onClick={async () => {
            setBusy(true);
            setNote(null);
            const r = await requestPayout({url: url.trim(), campaignId: id, termId});
            setBusy(false);
            if (r.status === "paid") {
              store.set(postKey(id, termId), url.trim());
              setNote({ok: true, text: isV2(id) ? A.accruedNote : A.paid});
              viewer.refresh({campaignId: id, termId});
            } else {
              setNote({ok: false, text: apiErrorText(t, r as {code?: string}, r.status)});
            }
          }}
        >
          {busy ? A.checking : label}
        </Button>
      </div>
      {note ? <p className={`mt-2 text-[12px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}
    </div>
  );
}

function ShareX({title, viewer}: {title: string; viewer: Viewer}) {
  const A = useT().project.act;
  const text = A.shareText(title, inviteLink(viewer));
  return (
    <a
      href={`https://x.com/intent/post?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noreferrer"
      className="font-bold text-tide"
    >
      {A.shareX} ↗
    </a>
  );
}

type InviteRows = NonNullable<NonNullable<MissionStatusResponse["campaigns"]>[number]["invites"]>;

function ReferralAction({
  viewer,
  title,
  progress,
  how,
  invites,
}: {
  viewer: Viewer;
  title: string;
  progress: string;
  how: string;
  /** 이 카드의 초대 목록. undefined 면 목록을 안 그린다, null 이면 못 읽었다 */
  invites?: InviteRows | null;
}) {
  const A = useT().project.act;
  const [copied, setCopied] = useState(false);
  if (!viewer.xHandle) {
    return (
      <p className="mt-3 text-[13px] text-dim">
        {A.inviteNeedsX}{" "}
        <Link href="/me/profile" className="font-bold text-tide">
          {A.linkX} →
        </Link>
      </p>
    );
  }
  const link = inviteLink(viewer);
  return (
    <div className="mt-3">
      <p className="text-[12px] font-bold text-muted">
        {A.inviteLink} · {progress}
      </p>
      <div className="mt-1 flex gap-2">
        <Input readOnly value={link} aria-label={A.inviteLink} />
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void navigator.clipboard?.writeText(link).then(() => setCopied(true));
          }}
        >
          {copied ? A.copied : A.copy}
        </Button>
      </div>
      <p className="mt-2 text-[13px]">
        <ShareX title={title} viewer={viewer} />
      </p>
      <p className="mt-1.5 text-[12px] text-dim">{how}</p>
      {invites !== undefined ? <InviteList rows={invites} /> : null}
    </div>
  );
}

/** 내가 데려온 친구 — 지급된 초대만 (체인의 초대 어테스테이션 → 피초대자). 진행 중인 초대는 기록이 없다 */
function InviteList({rows}: {rows: InviteRows | null}) {
  const A = useT().project.act;
  if (rows === null) return null;
  return (
    <div className="mt-3 rounded-lg bg-tide/6 px-3 py-2.5">
      <p className="text-[12px] font-bold text-muted">{A.invitesTitle(rows.length)}</p>
      {rows.length === 0 ? (
        <p className="mt-1 text-[12px] text-dim">{A.invitesEmpty}</p>
      ) : (
        <ul className="mt-1.5 space-y-1 text-[13px]">
          {rows.map((r, i) => (
            <li key={`${r.at}-${i}`} className="flex justify-between gap-3">
              <span className="truncate text-fg">{r.handle ? `@${r.handle}` : A.inviteUnknown}</span>
              <span className="tnum shrink-0 text-dim">{new Date(r.at * 1000).toLocaleDateString()}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 시즌 머리 — 로그인 안 했으면 한 번 안내하고, 초대 링크로 왔으면 누가 초대했는지 알린다 */
export function SeasonGate({viewer}: {viewer: Viewer}) {
  const A = useT().project.act;
  /* 상태를 아직 못 읽었으면(null) 아무것도 안 띄운다 — 로그인한 사람에게 로그인하라고 깜빡이지 않게 */
  const loggedOut = viewer.status !== null && !viewer.status.session;
  if (!loggedOut && !viewer.inviter) return null;
  return (
    <div className="mt-4 rounded-xl bg-tide/6 px-4 py-3 text-[13px]">
      {viewer.inviter ? <p className="text-muted">{A.invitedBy(viewer.inviter)}</p> : null}
      {loggedOut ? (
        <Link href={`/me/login?next=/${viewer.slug}`} className="mt-1 inline-block font-bold text-tide">
          {A.login} →
        </Link>
      ) : null}
    </div>
  );
}

/**
 * 텔레그램 그룹 가입. 그룹에 들어간 뒤 위젯으로 로그인하면 서버가 봇으로 명단을 확인하고 지급한다.
 * 봇 설정이 없으면 버튼을 그리지 않고 그렇다고 말한다 — 눌러도 안 되는 버튼을 두지 않는다.
 */
function TelegramAction({id, termId, mission, viewer}: {id: number; termId: number; mission: Mission; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);
  const group = safeHttpUrl(typeof mission.params.url === "string" ? mission.params.url : undefined);
  return (
    <div className="mt-3 space-y-2">
      {group ? (
        <a href={group} target="_blank" rel="noreferrer" className="inline-block text-[13px] font-bold text-tide">
          {A.tgOpenGroup} ↗
        </a>
      ) : null}
      {telegramLoginReady() ? (
        <div>
          <p className="text-[12px] text-dim">{A.tgVerify}</p>
          {busy ? (
            <p className="mt-1 text-[13px] text-muted">{A.checking}</p>
          ) : (
            <TelegramLogin
              onAuth={async (auth) => {
                setBusy(true);
                setNote(null);
                const r = await claimTelegram({campaignId: id, termId, auth});
                setBusy(false);
                if (r.status === "paid") {
                  setNote({ok: true, text: A.paid});
                  viewer.refresh({campaignId: id, termId});
                } else {
                  setNote({ok: false, text: apiErrorText(t, r, r.status)});
                }
              }}
            />
          )}
        </div>
      ) : (
        <p className="text-[12px] text-dim">{A.tgNotReady}</p>
      )}
      {note ? <p className={`text-[12px] ${note.ok ? "text-tide" : "text-alert"}`}>{note.text}</p> : null}
    </div>
  );
}

/**
 * 받을 수 있는 잔고와 받기 버튼 (v2 · ESCROW-V2.md §3.6).
 *
 * 받는 사람은 EIP-712 서명만 한다. 받을 주소가 서명 안에 있고, 우리 서버가 `claimBySig` 를 대신 내며 가스를 낸다.
 * 토큰 이름 · 자릿수는 이 페이지의 캠페인에서 꺼낸다 — 잔고는 토큰별이다.
 */
export function ClaimBanner({viewer, campaigns}: {viewer: Viewer; campaigns: Campaign[]}) {
  const A = useT().project.act;
  const rows = (viewer.status?.claimable ?? [])
    .filter((c) => c.raw && c.raw !== "0")
    .map((c) => {
      const owner = campaigns.find((x) => (x.chainToken ?? x.tokenAddress ?? "").toLowerCase() === c.token);
      return {token: c.token, raw: BigInt(c.raw!), symbol: owner?.token ?? "", decimals: owner?.tokenDecimals ?? 18};
    });
  /*
   * 받은 결과는 배너가 들고 있는다. 줄(ClaimRow)이 들고 있으면 받은 뒤 잔고가 0 이 되면서 줄이 사라지고,
   * "받았어요 · tx" 도 같이 사라져 받혔는지 알 수 없었다 (2026-10-08 화면 QA).
   */
  const [done, setDone] = useState<{amount: string; tx: string} | null>(null);
  if (!viewer.status?.session || (rows.length === 0 && !done)) return null;
  return (
    <div className="mt-4 space-y-2">
      {rows.map((r) => (
        <ClaimRow key={r.token} viewer={viewer} onClaimed={(amount, tx) => setDone({amount, tx})} {...r} />
      ))}
      {done ? (
        <p className="rounded-xl border border-tide/30 bg-tide/6 px-4 py-3 text-[12px] text-tide">
          {A.claimedAmount(done.amount)}{" "}
          <a href={txUrl(done.tx)} target="_blank" rel="noreferrer" className="font-bold underline">
            tx ↗
          </a>
        </p>
      ) : null}
    </div>
  );
}

function ClaimRow({
  viewer,
  token,
  raw,
  symbol,
  decimals,
  onClaimed,
}: {
  viewer: Viewer;
  token: string;
  raw: bigint;
  symbol: string;
  decimals: number;
  onClaimed: (amount: string, tx: string) => void;
}) {
  const A = useT().project.act;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string; tx?: string} | null>(null);
  const amount = `${rawToTokenUnits(raw, decimals).toLocaleString("en-US", {maximumFractionDigits: 4})} ${symbol}`;
  const fail = (code?: string) => setNote({ok: false, text: A.claimFailed[code ?? ""] ?? A.claimFailed.default});

  const claim = async () => {
    setBusy(true);
    setNote(null);
    try {
      /* 심어진 지갑이 없으면 WalletConnect 모달 — 로그인 때 연결해 뒀으면 그대로 쓴다 */
      const provider = await ensureWalletProvider();
      if (!provider) return fail("no_wallet");
      await switchToGiwa(provider);
      const [address] = (await provider.request({method: "eth_requestAccounts"})) as string[];
      const prep = await prepareClaim(token, address);
      if (!prep || prep.status !== "ready" || !prep.typedData || !prep.deadline) return fail(prep?.code);
      /* 지갑이 도메인 타입을 같이 받아야 한다 (eth_signTypedData_v4) */
      const typed = {
        ...prep.typedData,
        types: {
          EIP712Domain: [
            {name: "name", type: "string"},
            {name: "version", type: "string"},
            {name: "chainId", type: "uint256"},
            {name: "verifyingContract", type: "address"},
          ],
          ...prep.typedData.types,
        },
      };
      const signature = (await provider.request({method: "eth_signTypedData_v4", params: [address, JSON.stringify(typed)]})) as string;
      const r = await submitClaim({token, to: address, deadline: prep.deadline, signature});
      if (r.status !== "claimed") return fail(r.code);
      setNote({ok: true, text: A.claimed, tx: r.txHash});
      if (r.txHash) onClaimed(amount, r.txHash);
      viewer.refresh();
    } catch (err) {
      fail((err as {code?: number})?.code === 4001 ? "rejected" : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-tide/30 bg-tide/6 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="tnum text-[14px] font-bold text-fg">{A.claimTitle(amount)}</p>
          <p className="text-[12px] text-dim">{A.claimHow}</p>
        </div>
        <Button size="sm" disabled={busy} onClick={claim}>
          {busy ? A.claiming : A.claim}
        </Button>
      </div>
      {note ? (
        <p className={`mt-2 text-[12px] ${note.ok ? "text-tide" : "text-alert"}`}>
          {note.text}
          {note.tx ? (
            <>
              {" "}
              <a href={txUrl(note.tx)} target="_blank" rel="noreferrer" className="font-bold underline">
                tx ↗
              </a>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
