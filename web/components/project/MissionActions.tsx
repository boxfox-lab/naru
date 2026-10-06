import Link from "next/link";
import {useState} from "react";
import {Button, Input} from "@/components/ui";
import {tweetDraft} from "@/lib/core/mission";
import type {Campaign, Mission, Term} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {claimTelegram, joinCampaign, requestPayout, type MissionStatusResponse} from "@/remotes";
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
  refresh: () => void;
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

export function MissionActions({campaign, term, termId, viewer}: {campaign: Campaign; term: Term; termId: number; viewer: Viewer}) {
  const t = useT();
  const A = t.project.act;
  const mission = term.mission!;
  const id = campaign.onchainId!;
  const st = viewer.status;

  /* 로그인 안내는 시즌 머리에 한 번만 둔다 (`SeasonGate`). 카드마다 되풀이하지 않는다 */
  if (!st?.session) return null;
  const mine = st.campaigns?.[id];
  const claimed = mine?.claimed[termId] ?? 0;
  const done = claimed !== null && claimed >= term.perPerson;
  const progress = term.perPerson > 1 ? ` ${A.progress(claimed ?? 0, term.perPerson)}` : "";

  if (done && mission.template !== "referral") {
    return <p className="mt-3 text-[13px] font-bold text-tide">✓ {A.received}{progress}</p>;
  }
  if (mission.template === "join") return <JoinAction id={id} viewer={viewer} />;
  if (mine?.joined === false) return <p className="mt-3 text-[13px] text-dim">{A.joinFirst}</p>;
  if (mission.template === "tweet") return <TweetAction id={id} termId={termId} mission={mission} viewer={viewer} />;
  if (mission.template === "referral") {
    return <ReferralAction viewer={viewer} progress={A.progress(claimed ?? 0, term.perPerson)} />;
  }
  if (mission.template === "telegram_join") return <TelegramAction id={id} termId={termId} mission={mission} viewer={viewer} />;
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
          if (r.status === "joined" || r.status === "already" || r.status === "skipped") viewer.refresh();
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
  return (
    <div className="mt-3 space-y-2">
      <a
        href={`https://x.com/intent/post?text=${encodeURIComponent(draft)}`}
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
              setNote({ok: true, text: A.paid});
              viewer.refresh();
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

function ReferralAction({viewer, progress}: {viewer: Viewer; progress: string}) {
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
  const link = `${typeof window === "undefined" ? "" : window.location.origin}/${viewer.slug}?ref=${viewer.xHandle}`;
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
      <p className="mt-1.5 text-[12px] text-dim">{A.inviteHow}</p>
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
                  viewer.refresh();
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
