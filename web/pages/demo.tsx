import Head from "next/head";
import Link from "next/link";
import Header from "@/components/Header";
import {Button} from "@/components/ui";
import {useT} from "@/lib/i18n";

/**
 * GASOK Phase 4 최종 피치 (2026-12-02).
 *
 * 최종 평가 폼에 피치 영상 주소로 `narupay.com/demo` 를 냈다. 처음엔 제출한 영상(v7)으로 바로 넘겼는데,
 * 마감 뒤에 소리와 자막을 다듬은 판(v8)이 생겨 둘을 한 화면에 따로 둔다.
 *
 * ⚠️ 제출본이 위다. 평가 대상은 제출한 영상이고, 수정본은 "마감 뒤에 손봤다" 는 말과 함께 아래에 둔다 —
 * 수정본만 보이게 하면 마감 뒤에 제출물을 바꾼 것이 된다.
 * 이 주소는 심사가 끝날 때까지 살아 있어야 한다. 영상을 바꿀 때는 아래 id 만 고친다 (YouTube 일부 공개).
 */
const PITCH = {submitted: "nf0YXBv_flE", revised: "XBiJ5Q_Sauo"} as const;

function Film({id, tag, title, note, frameTitle}: {id: string; tag: string; title: string; note: string; frameTitle: string}) {
  return (
    <section className="mt-12">
      <div className="text-[12px] font-semibold tracking-wide text-tide uppercase">{tag}</div>
      <h2 className="mt-1 text-[22px] font-bold tracking-tight">{title}</h2>
      <p className="mt-2 text-[14px] leading-relaxed text-muted">{note}</p>
      <div className="card mt-5 overflow-hidden">
        {/* 16:9 고정 — 어느 폭에서도 비율이 안 깨진다. 자동 재생하지 않는다 */}
        <div className="relative aspect-video w-full bg-fg/5">
          <iframe
            src={`https://www.youtube.com/embed/${id}`}
            title={frameTitle}
            loading="lazy"
            allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 size-full"
          />
        </div>
      </div>
    </section>
  );
}

export default function PitchPage() {
  const v = useT().landing.misc.pitch;
  return (
    <>
      <Head>
        <title>{v.pageTitle}</title>
        <meta name="description" content={v.pageDescription} />
      </Head>

      <Header />

      <main className="mx-auto max-w-3xl px-6 pt-12 pb-24 md:pt-16">
        <h1 className="text-[32px] leading-tight font-bold tracking-tight md:text-[40px]">{v.title}</h1>
        <p className="mt-4 text-[16px] leading-[1.7] text-muted md:text-[18px]">{v.lead}</p>

        <Film id={PITCH.submitted} {...v.submitted} />
        <Film id={PITCH.revised} {...v.revised} />

        <div className="mt-12 flex flex-wrap gap-3">
          <Link href="/">
            <Button size="lg">{v.ctaSite}</Button>
          </Link>
          <a href="https://github.com/boxfox-lab/naru" target="_blank" rel="noreferrer">
            <Button size="lg" variant="outline">
              {v.ctaCode}
            </Button>
          </a>
        </div>
      </main>
    </>
  );
}
