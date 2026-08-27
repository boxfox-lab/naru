import Head from "next/head";
import DocsShell from "@/components/docs/DocsShell";
import {Blocks, StatusChip} from "@/components/docs/Blocks";
import {useT} from "@/lib/i18n";

/**
 * 기술 문서 (`/docs`).
 *
 * 한 페이지에 전부 두고 사이드바는 앵커로 붙인다. 절을 라우트로 쪼개면 절마다
 * 왕복이 생기고, 무엇보다 **한 화면에서 검색(⌘F)이 안 된다** — 명세를 읽는
 * 사람이 가장 많이 하는 동작이 그거다.
 *
 * ⚠️ 본문은 여기 없다. `lib/i18n/{ko,en}/docs` 에 있고 이 파일은 그리기만 한다.
 *    `Dict = typeof ko` 라서 영어판에 빠진 절이 있으면 컴파일이 막힌다.
 */
export default function DocsPage() {
  const t = useT();
  const d = t.docs;
  return (
    <>
      <Head>
        <title>{d.pageTitle}</title>
        <meta name="description" content={d.pageDescription} />
      </Head>

      <DocsShell groups={d.groups}>
        <header className="border-b border-line pb-10">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status="live" />
            <StatusChip status="next" />
            <StatusChip status="planned" />
            <span className="text-[13px] text-dim">{d.statusHint}</span>
          </div>
          <h1 className="mt-6 text-[40px] leading-[1.12] font-bold tracking-tight text-fg md:text-[52px]">
            {d.title}
          </h1>
          <p className="mt-5 max-w-[640px] text-[17px] leading-[1.75] text-muted">{d.lead}</p>
          <p className="mt-6 font-mono text-[12px] text-dim">
            {d.version} · {d.updated}
          </p>
        </header>

        {d.groups.map((g) =>
          g.sections.map((s) => (
            /* `scroll-mt` — 고정 헤더(4rem)에 제목이 가려지면 앵커가 쓸모없다 */
            <section key={s.id} id={s.id} className="scroll-mt-24 border-b border-line py-14 last:border-0">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-[11px] tracking-[0.12em] text-dim uppercase">{g.label}</span>
                {s.status ? <StatusChip status={s.status} /> : null}
              </div>
              {/* 제목 자체가 앵커 링크다 — 문서를 인용할 때 절 주소가 필요하다 */}
              <h2 className="group mt-3 text-[28px] leading-[1.25] font-bold tracking-tight text-fg md:text-[32px]">
                <a href={`#${s.id}`} className="inline-flex items-baseline gap-2">
                  {s.title}
                  <span className="text-[20px] text-dim opacity-0 transition-opacity group-hover:opacity-100">
                    #
                  </span>
                </a>
              </h2>
              {s.lead ? (
                <p className="mt-4 max-w-[680px] text-[17px] leading-[1.8] text-muted">{s.lead}</p>
              ) : null}
              <Blocks blocks={s.blocks} />
            </section>
          )),
        )}
      </DocsShell>
    </>
  );
}
