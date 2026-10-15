import {useEffect, useRef, useState} from "react";
import {cx} from "@/components/ui";
import {PROJECT_LIMITS, projectFieldProblem, type Project} from "@/lib/core/project";
import {useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {safeHttpUrl} from "@/lib/utils/url";
import {saveProject} from "@/remotes";
import {Glyph} from "./MissionIcon";

/**
 * 공개 페이지 편집 모드 — `/<slug>?edit` · 소유자 세션일 때만 (SCREENS-PROJECT.md §2.7 · 피그마 `🛠 프로젝트 관리` y=5200).
 *
 * 관리자가 궁금한 건 "고치면 페이지가 어떻게 보이나" 라서 폼을 따로 두지 않고 페이지 머리를 그 자리에서 고친다.
 * 고칠 수 있는 곳(로고 · 이름 · 소개 · 홈페이지 · 텔레그램)만 점선이고, 공식 X 확인 · @핸들은 고정이다.
 *
 * 저장은 다시 발급이다(나중 것이 이긴다). 서버가 같은 규칙으로 다시 보고(`projectProblem`), 바뀐 게 없으면
 * 발급하지 않고, 지갑마다 1분을 쉰다. 화면은 그 셋을 미리 막는다 — 칸 검사 · 바뀐 게 있을 때만 저장 · 쉬는 시간.
 */

export type Field = "name" | "about" | "logo" | "site" | "telegram";
type Draft = Record<Field, string>;

const fromProject = (p: Project): Draft => ({
  name: p.name,
  about: p.about,
  logo: p.logo ?? "",
  site: p.links.site ?? "",
  telegram: p.links.telegram ?? "",
});

/** 서버의 쉬는 시간(`COOLDOWN_MS`)과 같다. 이 브라우저에서 저장한 시각으로 남은 초를 센다 */
const COOLDOWN_S = 60;
const savedKey = (slug: string) => `naru:project-saved:${slug}`;
const readSavedAt = (slug: string) => {
  try {
    return Number(sessionStorage.getItem(savedKey(slug)) ?? 0);
  } catch {
    return 0;
  }
};

export function useProjectEditor(project: Project, onDone: (saved: boolean) => void) {
  const t = useT();
  const [draft, setDraft] = useState<Draft>(() => fromProject(project));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [savedAt, setSavedAt] = useState(0);

  useEffect(() => setSavedAt(readSavedAt(project.slug)), [project.slug]);
  const left = Math.max(0, Math.ceil((savedAt + COOLDOWN_S * 1000 - now) / 1000));
  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [left]);

  const base = fromProject(project);
  const dirty = (Object.keys(draft) as Field[]).some((k) => draft[k].trim() !== base[k].trim());
  const problems = Object.fromEntries((Object.keys(draft) as Field[]).map((k) => [k, projectFieldProblem(k, draft[k])])) as Record<Field, string | null>;
  const valid = Object.values(problems).every((p) => p === null);

  /* 고친 게 남은 채로 떠나면 브라우저 기본 확인만 (`취소` 는 묻지 않고 버린다) */
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const markSaved = () => {
    const at = Date.now();
    setSavedAt(at);
    setNow(at);
    try {
      sessionStorage.setItem(savedKey(project.slug), String(at));
    } catch {
      /* 사생활 보호 모드 — 카운트다운을 못 보일 뿐, 서버가 다시 막는다 */
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const r = await saveProject({
      name: draft.name.trim(),
      about: draft.about.trim(),
      logo: draft.logo.trim() || undefined,
      links: {site: draft.site.trim() || undefined, telegram: draft.telegram.trim() || undefined},
    }).catch(() => ({status: "failed", code: "project_failed"}));
    setBusy(false);
    if (r.status === "updated" || r.status === "created") {
      markSaved();
      return onDone(true);
    }
    if (r.status === "unchanged") return onDone(false);
    /* 다른 탭 · 다른 기기에서 막 저장했다 — 서버가 아는 걸 우리도 센다 */
    if (r.code === "project_cooldown") return markSaved();
    setError(apiErrorText(t, r, t.errors.project_failed));
  };

  return {draft, setDraft, problems, dirty, valid, busy, error, left, save};
}

export function EditBar({editor, onCancel}: {editor: ReturnType<typeof useProjectEditor>; onCancel: () => void}) {
  const E = useT().project.edit;
  const {dirty, valid, busy, left, error, save} = editor;
  return (
    <div className="fixed inset-x-0 top-0 z-[60] bg-fg text-white">
      <div className="mx-auto flex h-[60px] max-w-[1160px] items-center gap-4 px-4 sm:px-6">
        <p className="flex-1 text-[14px] font-bold">{E.bar}</p>
        {error ? (
          <p role="alert" className="hidden truncate text-[13px] text-[#ffb4b4] sm:block">
            {error}
          </p>
        ) : left > 0 ? (
          <p className="hidden text-[13px] text-white/70 sm:block">{E.cooldown(left)}</p>
        ) : null}
        <button onClick={onCancel} className="h-10 px-3 text-[14px] font-bold text-white/85 hover:text-white">
          {E.cancel}
        </button>
        <button
          onClick={save}
          disabled={!dirty || !valid || busy || left > 0}
          className="h-10 rounded-full bg-lime px-5 text-[14px] font-bold text-fg transition-colors disabled:bg-white/85 disabled:text-fg/45"
        >
          {busy ? E.saving : E.save}
        </button>
      </div>
    </div>
  );
}

const DASH = "rounded-[10px] border border-dashed border-fg/30 hover:border-tide";

/** 주소 하나를 고치는 작은 팝오버. 비우면 그 링크를 지운다 */
function UrlPopover({
  label,
  value,
  problem,
  onChange,
  onClose,
  extra,
}: {
  label: string;
  value: string;
  problem: string | null;
  onChange: (v: string) => void;
  onClose: () => void;
  extra?: React.ReactNode;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", away);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  return (
    <div ref={box} className="absolute top-full left-0 z-30 mt-2 w-[min(320px,calc(100vw-32px))] rounded-[18px] bg-surface p-3 shadow-[0_16px_40px_-12px_rgba(13,40,24,0.35)]">
      <p className="px-1 text-[12px] text-muted">{label}</p>
      <input
        autoFocus
        value={value}
        placeholder="https://"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onClose()}
        aria-invalid={problem ? true : undefined}
        className={cx(
          "mt-1.5 w-full rounded-[14px] border px-4 py-2.5 text-base text-fg outline-none sm:text-[14px]",
          problem ? "border-alert/40 bg-alert/8" : "border-tide bg-surface",
        )}
      />
      {problem ? (
        <p className="mt-2 flex items-start gap-1.5 px-1 text-[12px] text-alert">
          <Glyph name="alert" className="mt-px size-3.5" />
          {t.errors[`project_${problem}` as keyof typeof t.errors] as string}
        </p>
      ) : null}
      {extra}
    </div>
  );
}

/**
 * 편집 중인 머리 — 공개 머리(`ProjectHead`)와 같은 자리 · 같은 크기에 점선만 더한다.
 * 칸 문제는 그 칸 바로 아래 한 줄.
 */
export function EditableHead({project, editor}: {project: Project; editor: ReturnType<typeof useProjectEditor>}) {
  const t = useT();
  const P = t.project;
  const E = P.edit;
  const {draft, setDraft, problems} = editor;
  const [open, setOpen] = useState<"logo" | "site" | "telegram" | null>(null);
  const set = (k: Field) => (v: string) => setDraft((d) => ({...d, [k]: v}));
  const logo = safeHttpUrl(draft.logo.trim() || undefined);
  const host = (u: string) => {
    try {
      return new URL(u).host.replace(/^www\./, "");
    } catch {
      return u;
    }
  };
  const err = (k: Field) => (problems[k] ? (t.errors[`project_${problems[k]}` as keyof typeof t.errors] as string) : null);

  return (
    <div className="flex items-start gap-5">
      <div className="relative shrink-0">
        <button onClick={() => setOpen("logo")} aria-label={E.logo} className={cx("relative block size-[72px] rounded-[22px] border border-dashed border-fg/30 hover:border-tide", open === "logo" && "border-solid border-tide")}>
          {logo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={logo} alt="" className="size-full rounded-[21px] object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center rounded-[21px] bg-[#fdeedd] text-[26px] font-bold text-lantern">{(draft.name || project.name).slice(0, 1).toUpperCase()}</span>
          )}
          <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 rounded-full bg-fg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap text-white">{E.change}</span>
        </button>
        {open === "logo" ? (
          <UrlPopover
            label={E.logo}
            value={draft.logo}
            problem={problems.logo}
            onChange={set("logo")}
            onClose={() => setOpen(null)}
            extra={
              draft.logo ? (
                <button onClick={() => set("logo")("")} className="mt-2 px-1 text-[12px] font-bold text-tide">
                  {E.clearLogo}
                </button>
              ) : null
            }
          />
        ) : null}
      </div>

      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            value={draft.name}
            onChange={(e) => set("name")(e.target.value)}
            aria-label={E.name}
            aria-invalid={problems.name ? true : undefined}
            size={Math.max(4, draft.name.length + 1)}
            className={cx("max-w-full bg-transparent px-1.5 text-[26px] leading-tight font-bold text-fg outline-none focus:border-solid focus:border-tide", DASH, problems.name && "border-alert")}
          />
          <span className="inline-flex h-6 items-center rounded-full bg-[#fdeedd] px-2.5 text-[11px] font-bold text-lantern">{P.officialX}</span>
        </div>
        {err("name") ? <p className="mt-1 text-[12px] text-alert">{err("name")}</p> : null}

        <div className="mt-1.5 flex items-center gap-2">
          <input
            value={draft.about}
            onChange={(e) => set("about")(e.target.value)}
            aria-label={E.about}
            aria-invalid={problems.about ? true : undefined}
            className={cx("w-full max-w-[460px] bg-transparent px-1.5 py-1 text-[14px] text-muted outline-none focus:border-solid focus:border-tide focus:text-fg", DASH, problems.about && "border-alert")}
          />
          <span className={cx("tnum shrink-0 text-[12px]", problems.about ? "text-alert" : "text-dim")}>{E.count(draft.about.trim().length, PROJECT_LIMITS.about)}</span>
        </div>
        {err("about") ? <p className="mt-1 text-[12px] text-alert">{err("about")}</p> : null}

        <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-2 text-[13px] text-muted">
          <span>@{project.xHandle}</span>
          {(["site", "telegram"] as const).map((k) => (
            <span key={k} className="relative inline-flex items-center gap-1.5">
              <span className="text-dim">·</span>
              <button
                onClick={() => setOpen(k)}
                className={cx("px-1.5 py-0.5", DASH, open === k && "border-solid border-tide", problems[k] && "border-alert text-alert", !draft[k] && "text-dim")}
              >
                {draft[k] ? (k === "site" ? host(draft[k]) : E.telegram) : k === "site" ? E.addSite : E.addTelegram}
              </button>
              {open === k ? <UrlPopover label={E[k]} value={draft[k]} problem={problems[k]} onChange={set(k)} onClose={() => setOpen(null)} /> : null}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
