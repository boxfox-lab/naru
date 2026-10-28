import {useEffect, useState} from "react";
import {Button, Field, Input, Select, cx} from "@/components/ui";
import {getInjectedProvider} from "@/lib/chain";
import {decisionMessage, type SubmissionRow} from "@/lib/core/submission";
import {amountText, resolveToken} from "@/lib/core/tokens";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {safeHttpUrl} from "@/lib/utils/url";
import {decideSubmission, grantMission, readMissionSubmissions} from "@/remotes";
import {useSigner} from "./admin";

type ReviewTab = "pending" | "paid" | "rejected";

/**
 * 프로젝트 확인 미션 검토 (MISSION-GAPS.md C2 · 피그마 N7).
 *
 * 탭 대기 · 지급함 · 넘김. 지급은 그 자리에서(`/api/mission/grant` — 서명 없음, 발급 · 가스는 어테스터).
 * **넘기기를 누른 뒤에만** 사유 판이 열린다 — 늘 열려 있으면 화면이 반려 쪽으로 기운다. 칩은 문장을 채울 뿐이고 고쳐 써도 된다.
 * '이미 받은 계정' 이면 다시 내기를 끈다. 넘김은 프로젝트 지갑 서명으로 색인 서버가 확인한다 — 사유는 참여자 미션 화면에 그대로 보인다.
 * 지급 상태는 체인 적립 건수로 색인 서버가 가른다 (적지 않는다).
 */
export function ReviewPanel({c, initialTerm, owner}: {c: Campaign; initialTerm?: number; owner: string}) {
  const t = useT();
  const A = t.project.admin;
  const R = A.review;
  const manual = c.terms.flatMap((x, i): number[] => (x.mission?.template === "manual" ? [i] : []));
  const [termId, setTermId] = useState(initialTerm ?? manual[0]);
  const [tab, setTab] = useState<ReviewTab>("pending");
  const [subs, setSubs] = useState<SubmissionRow[] | null | "error">(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [again, setAgain] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string; soft?: boolean} | null>(null);
  const [tick, setTick] = useState(0);
  const sign = useSigner(owner);
  const task = String(c.terms[termId]?.mission?.params.task ?? "");
  const token = resolveToken(c.token, c.tokenRate);
  useEffect(() => {
    let live = true;
    readMissionSubmissions(c.onchainId!, termId).then((r) => live && setSubs(r.items ?? "error"));
    return () => {
      live = false;
    };
  }, [c.onchainId, termId, tick]);
  const list = Array.isArray(subs) ? subs : [];
  const of = (k: ReviewTab) => list.filter((x) => (x.status ?? "pending") === k);
  const shown = of(tab);
  const cur = shown.find((x) => x.id === picked) ?? shown[0] ?? null;
  const when = (sec: number) => {
    const d = new Date(sec * 1000);
    return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
  const done = (n: {ok: boolean; text: string; soft?: boolean}) => {
    setBusy(false);
    setNote(n);
    if (n.ok) {
      setRejecting(false);
      setReason("");
      setAgain(true);
      setPicked(null);
      setTick((x) => x + 1);
    }
  };

  const grant = async (who: string, ref: string) => {
    setBusy(true);
    setNote(null);
    const r = await grantMission({campaignId: c.onchainId!, termId, to: who, ref: ref || undefined});
    done(r.status === "paid" && r.recipient ? {ok: true, text: A.granted(r.recipient)} : {ok: false, text: apiErrorText(t, r, r.status)});
  };

  const decide = async (row: SubmissionRow, status: "rejected" | "pending") => {
    setBusy(true);
    setNote(null);
    const s = await sign();
    if ("error" in s) return done({ok: false, text: s.error});
    const body = {id: row.id, status, reason: status === "rejected" ? reason.trim() : "", resubmit: status === "rejected" ? again : true, issuedAt: Math.floor(Date.now() / 1000)};
    let signature: string;
    try {
      signature = (await getInjectedProvider()!.request({method: "personal_sign", params: [decisionMessage(body), s.account]})) as string;
    } catch (err) {
      return done({ok: false, text: A.signRejected, soft: (err as {code?: number})?.code === 4001});
    }
    const r = await decideSubmission({...body, signature});
    done(r.ok ? {ok: true, text: status === "rejected" ? R.rejected : R.restored} : {ok: false, text: apiErrorText(t, r, r.code ?? "")});
  };

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="tnum text-[13px] text-dim">{R.meta(amountText(c.terms[termId]?.unitPrice ?? 0, token), Math.max(0, Math.floor(((c.terms[termId]?.budget ?? 0) - (c.terms[termId]?.spent ?? 0)) / Math.max(1, c.terms[termId]?.unitPrice ?? 1))))}</p>
        {manual.length > 1 ? (
          <Select value={termId} onChange={(e) => setTermId(Number(e.target.value))} className="max-w-[260px]">
            {manual.map((i) => (
              <option key={i} value={i}>
                #{i + 1} {String(c.terms[i]?.mission?.params.task ?? "").slice(0, 30)}
              </option>
            ))}
          </Select>
        ) : null}
      </div>
      {task ? (
        <div className="mt-3 rounded-[18px] bg-surface-2 px-4 py-3">
          <p className="text-[12px] text-dim">{R.task}</p>
          <p className="mt-1 text-[14px] text-fg">{task}</p>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {(["pending", "paid", "rejected"] as const).map((k) => (
          <button
            key={k}
            onClick={() => {
              setTab(k);
              setPicked(null);
              setRejecting(false);
            }}
            className={cx("h-10 rounded-full px-4 text-[14px] font-bold", tab === k ? "bg-fg text-white" : "bg-surface-2 text-fg hover:bg-fg/10")}
          >
            {R.tabs[k](of(k).length)}
          </button>
        ))}
      </div>

      {subs === "error" ? <p className="mt-4 text-[13px] text-dim">{A.submissionsUnreadable}</p> : null}
      {Array.isArray(subs) && shown.length === 0 ? <p className="mt-4 text-[13px] text-dim">{R.empty[tab]}</p> : null}

      {cur ? (
        <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <ul className="max-h-[420px] min-w-0 space-y-1 overflow-y-auto rounded-[18px] border border-line p-2">
            {shown.map((x) => (
              <li key={x.id}>
                <button
                  onClick={() => {
                    setPicked(x.id);
                    setRejecting(false);
                  }}
                  className={cx("flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left", x.id === cur.id ? "bg-lime/40" : "hover:bg-surface-2")}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-[13px] font-bold text-fg">{short(x.address)}</span>
                    <span className="block truncate text-[12px] text-muted">{x.note || x.url.replace(/^https?:\/\//, "")}</span>
                  </span>
                  <span className="tnum shrink-0 text-[12px] text-dim">{when(x.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>

          <div className="min-w-0 rounded-[18px] border border-line p-4">
            <p className="font-mono text-[14px] font-bold break-all text-fg">{cur.address}</p>
            <a href={safeHttpUrl(cur.url) ?? "#"} target="_blank" rel="noreferrer noopener" className="mt-2 block font-mono text-[13px] break-all text-tide hover:underline">
              {cur.url} ↗
            </a>
            {cur.note ? (
              <>
                <p className="mt-3 text-[12px] text-dim">{R.memo}</p>
                <p className="text-[14px] text-fg">{cur.note}</p>
              </>
            ) : null}
            {cur.status === "rejected" && cur.reason ? (
              <p className="mt-3 rounded-[14px] bg-alert/8 px-3 py-2 text-[13px] text-fg">
                {R.reasonShown}: {cur.reason} · {cur.resubmit === false ? R.final : R.canResubmit}
              </p>
            ) : null}

            {tab === "pending" && rejecting ? (
              <div className="mt-4 rounded-[18px] bg-surface-2 p-4">
                <p className="text-[14px] font-bold text-fg">{R.reasonTitle}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {R.presets.map((p, i) => (
                    <button
                      key={p.label}
                      onClick={() => {
                        setReason(p.text);
                        /* 이미 받은 계정이면 다시 낼 일이 없다 */
                        setAgain(i !== R.presets.length - 1);
                      }}
                      className={cx("h-9 rounded-full border px-3.5 text-[13px] font-bold", reason === p.text ? "border-tide text-tide" : "border-transparent bg-surface text-fg")}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[12px] text-dim">{R.presetHint}</p>
                <input
                  value={reason}
                  maxLength={300}
                  onChange={(e) => setReason(e.target.value.replace(/[\r\n]/g, " "))}
                  aria-label={R.reasonTitle}
                  className="mt-2 block w-full rounded-[14px] bg-surface px-4 py-3 text-base text-fg outline-none focus:ring-2 focus:ring-tide sm:text-[14px]"
                />
                <label className="mt-3 flex items-center gap-2 text-[13px] text-fg">
                  <input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} />
                  {R.again}
                </label>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {tab === "pending" && !rejecting ? (
                <>
                  <button disabled={busy} onClick={() => setRejecting(true)} className="h-11 rounded-full bg-surface-2 px-5 text-[14px] font-bold text-fg hover:bg-fg/10">
                    {R.reject}
                  </button>
                  <button disabled={busy} onClick={() => void grant(cur.address, cur.url)} className="h-11 rounded-full bg-fg px-5 text-[14px] font-bold text-white hover:bg-fg/90 disabled:bg-fg/25">
                    {busy ? A.granting : R.pay}
                  </button>
                </>
              ) : null}
              {tab === "pending" && rejecting ? (
                <>
                  <button onClick={() => setRejecting(false)} className="h-11 px-4 text-[14px] font-bold text-fg">
                    {t.project.edit.cancel}
                  </button>
                  <button disabled={busy || !reason.trim()} onClick={() => void decide(cur, "rejected")} className="h-11 rounded-full bg-fg px-5 text-[14px] font-bold text-white hover:bg-fg/90 disabled:bg-fg/25">
                    {busy ? A.saving : R.reject}
                  </button>
                </>
              ) : null}
              {tab === "rejected" ? (
                <button disabled={busy} onClick={() => void decide(cur, "pending")} className="h-11 rounded-full bg-surface-2 px-5 text-[14px] font-bold text-fg hover:bg-fg/10">
                  {busy ? A.saving : R.restore}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      {note ? <p className={cx("mt-3 text-[13px]", note.ok ? "text-tide" : note.soft ? "text-dim" : "text-alert")}>{note.text}</p> : null}

      {/* 제출 없이 직접 지급 — 근거를 따로 적어 둔다 */}
      <details className="mt-6">
        <summary className="cursor-pointer text-[13px] font-bold text-muted">{R.direct}</summary>
        <DirectGrant onGrant={grant} busy={busy} />
      </details>
    </div>
  );
}

function DirectGrant({onGrant, busy}: {onGrant: (to: string, ref: string) => void; busy: boolean}) {
  const A = useT().project.admin;
  const [to, setTo] = useState("");
  const [ref, setRef] = useState("");
  return (
    <div className="mt-3 space-y-3">
      <p className="text-[12px] text-dim">{A.grantHow}</p>
      <Field label={A.grantTo}>
        <Input value={to} placeholder="0x… / @handle" onChange={(e) => setTo(e.target.value)} />
      </Field>
      <Field label={A.grantRef}>
        <Input value={ref} maxLength={200} onChange={(e) => setRef(e.target.value)} />
      </Field>
      <Button size="sm" disabled={busy || !to.trim()} onClick={() => onGrant(to.trim(), ref.trim())}>
        {busy ? A.granting : A.grant}
      </Button>
    </div>
  );
}

