import Head from "next/head";
import Link from "next/link";
import {useEffect, useState} from "react";
import Header from "@/components/Header";
import {Button, Field, Input} from "@/components/ui";
import {loginReason, loginWithWalletFlow} from "@/lib/identity/creatorSession";
import {useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {readMyProject, saveProject, type MyProjectResponse} from "@/remotes";

/**
 * 프로젝트 만들기 · 고치기 — `/app/projects/new` (PROJECT-PAGES.md §6.4 · R-P1 · R-P2).
 *
 * 순서: 지갑 로그인 → 공식 X 연결 확인(없으면 `/me/profile` 로) → 이름 · 소개 · 링크 → 체인 기록.
 * 페이지 주소(slug)와 공식 X 는 입력받지 않는다 — 서버가 체인 신원에서 정한다 (사칭 방지 · 코드 리뷰 H3).
 * 이미 만들었으면 같은 화면이 고치기가 된다.
 */
export default function NewProjectPage() {
  const t = useT();
  const A = t.project.admin;
  const [me, setMe] = useState<MyProjectResponse | null | undefined>(undefined);
  const [form, setForm] = useState({name: "", about: "", logo: "", site: "", telegram: ""});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ok: boolean; text: string; slug?: string} | null>(null);
  /* 로그인이 안 됐을 때 이유 — 전에는 지갑이 없거나 취소해도 버튼만 그대로였다 (2026-10-22 QA) */
  const [loginNote, setLoginNote] = useState<string | null>(null);

  const load = () =>
    void readMyProject().then((r) => {
      setMe(r);
      const p = r?.project;
      if (p) setForm({name: p.name, about: p.about, logo: p.logo ?? "", site: p.links.site ?? "", telegram: p.links.telegram ?? ""});
    });
  useEffect(load, []);

  const signedOut = me === null || (me && !me.project && me.x === undefined);
  const slug = me?.project?.slug ?? me?.x?.slug ?? null;

  return (
    <>
      <Head>
        <title>{A.createTitle} · NARU</title>
      </Head>
      <Header />
      <main className="mx-auto max-w-xl px-6 py-12">
        <h1 className="text-[24px] font-bold text-fg">{me?.project ? A.editInfo : A.createTitle}</h1>
        <p className="mt-2 text-[14px] text-muted">{A.createLead}</p>

        {me === undefined ? null : me?.status === "unreadable" ? (
          <p className="mt-8 text-[14px] text-muted">{t.errors.project_unreadable}</p>
        ) : signedOut || !me ? (
          <div className="mt-8">
            <p className="text-[14px] text-muted">{A.needLogin}</p>
            <Button
              className="mt-3"
              onClick={async () => {
                setLoginNote(null);
                const r = await loginWithWalletFlow();
                if (r.ok) return load();
                setLoginNote(loginReason(t, r));
              }}
            >
              {A.login}
            </Button>
            {loginNote ? <p className="mt-2 text-[12px] text-dim">{loginNote}</p> : null}
          </div>
        ) : !me.project && !me.x ? (
          <div className="mt-8">
            <p className="text-[14px] text-muted">{A.needX}</p>
            <Link href="/me/profile" className="mt-3 inline-block text-[14px] font-bold text-tide">
              {A.linkX} →
            </Link>
          </div>
        ) : !slug ? (
          <p className="mt-8 text-[14px] text-alert">{A.slugUnavailable}</p>
        ) : (
          <form
            className="mt-8 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setNote(null);
              const r = await saveProject({
                name: form.name,
                about: form.about,
                logo: form.logo || undefined,
                links: {site: form.site || undefined, telegram: form.telegram || undefined},
              });
              setBusy(false);
              if (r.status === "created" || r.status === "updated") setNote({ok: true, text: A.saved, slug: r.slug});
              else if (r.status === "unchanged") setNote({ok: true, text: A.unchanged, slug: r.slug});
              else setNote({ok: false, text: apiErrorText(t, r, r.status)});
              load();
            }}
          >
            <p className="text-[13px] text-dim">{A.slugPreview(`narupay.com/${slug}`)}</p>
            <Field label={A.name}>
              <Input value={form.name} maxLength={40} onChange={(e) => setForm({...form, name: e.target.value})} required />
            </Field>
            <Field label={A.about}>
              <Input value={form.about} maxLength={160} onChange={(e) => setForm({...form, about: e.target.value})} />
            </Field>
            <Field label={A.logo}>
              <Input value={form.logo} onChange={(e) => setForm({...form, logo: e.target.value})} placeholder="https://" />
            </Field>
            <Field label={A.site}>
              <Input value={form.site} onChange={(e) => setForm({...form, site: e.target.value})} placeholder="https://" />
            </Field>
            <Field label={A.telegramLink}>
              <Input value={form.telegram} onChange={(e) => setForm({...form, telegram: e.target.value})} placeholder="https://t.me/" />
            </Field>
            <Button type="submit" disabled={busy || !form.name.trim()}>
              {busy ? A.saving : me.project ? A.save : A.create}
            </Button>
            {note ? (
              <p className={`text-[13px] ${note.ok ? "text-tide" : "text-alert"}`}>
                {note.text}{" "}
                {note.ok && note.slug ? (
                  <Link href={`/app/p/${note.slug}`} className="font-bold">
                    {A.toDashboard} →
                  </Link>
                ) : null}
              </p>
            ) : null}
          </form>
        )}
      </main>
    </>
  );
}
