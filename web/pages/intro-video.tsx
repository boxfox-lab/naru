import Head from "next/head";
import Link from "next/link";
import Header from "@/components/Header";
import {Button} from "@/components/ui";
import {INTRO_POSTER, INTRO_VIDEO, embedUrl} from "@/lib/utils/introVideo";
import {useT} from "@/lib/i18n";

/**
 * 소개 영상.
 *
 * 영상은 `lib/utils/introVideo.ts`의 `INTRO_VIDEO` 한 곳에서 정한다.
 *
 * 아직 없으면 플레이어가 들어올 자리를 그대로 두고 준비 중임을 알린다.
 * 스피너만 두면 새로고침해도 계속 도니까 고장 난 사이트로 읽힌다 —
 * "준비하고 있습니다"를 같이 적어서, 도는 표시가 무엇을 뜻하는지 밝힌다.
 * 없는 걸 있는 척하지 않는다는 규칙(UX.md §8.1)은 그대로 지킨다.
 */

/**
 * 영상 자리 표시.
 * `prefers-reduced-motion`을 켠 사람에게는 돌리지 않는다 — 계속 도는 요소는
 * 어지럼을 유발하고, 여기서는 정보를 더 주지도 않는다.
 */
function Spinner({label}: {label: string}) {
  return (
    <span
      role="status"
      aria-label={label}
      className="block size-9 rounded-full border-2 border-ink/20 border-t-ink motion-safe:animate-spin"
    />
  );
}

export default function IntroVideoPage() {
  const v = useT().landing.misc.intro;
  const frame = INTRO_VIDEO ? embedUrl(INTRO_VIDEO) : null;

  return (
    <>
      <Head>
        <title>{v.pageTitle}</title>
        <meta name="description" content={v.pageDescription} />
      </Head>

      <Header />

      <main className="mx-auto max-w-3xl px-6 pt-12 pb-24 md:pt-16">
        <h1 className="text-[32px] leading-tight font-bold tracking-tight md:text-[40px]">
          {v.title}
        </h1>
        <p className="mt-4 text-[16px] leading-[1.7] text-muted md:text-[18px]">{v.lead}</p>

        {INTRO_VIDEO ? (
          <div className="card mt-8 overflow-hidden">
            {/* 16:9 고정 — 어느 폭에서도 비율이 안 깨진다 */}
            <div className="relative aspect-video w-full bg-fg/5">
              {frame ? (
                <iframe
                  src={frame}
                  title={v.frameTitle}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 size-full"
                />
              ) : (
                <video
                  src={INTRO_VIDEO.kind === "file" ? INTRO_VIDEO.src : undefined}
                  poster={INTRO_POSTER}
                  controls
                  playsInline
                  /* 자동 재생하지 않는다. 소리가 켜진 채로 열리면 발표 중에 사고가 난다.
                     `metadata`만 먼저 받아 두면 재생을 누른 뒤 바로 시작한다 */
                  preload="metadata"
                  className="absolute inset-0 size-full"
                />
              )}
            </div>
          </div>
        ) : (
          <div className="card mt-8 overflow-hidden">
            {/* 실제 플레이어와 같은 16:9 자리. 영상이 붙어도 화면이 안 흔들린다 */}
            <div className="relative grid aspect-video w-full place-items-center bg-fg">
              <Spinner label={v.spinnerLabel} />
            </div>
          </div>
        )}

        <section className="mt-14">
          <h2 className="text-[20px] font-bold tracking-tight">{v.chaptersTitle}</h2>
          <ol className="mt-6 space-y-5">
            {v.chapters.map((c) => (
              <li key={c.at} className="flex gap-4 border-b border-line pb-5 last:border-0">
                <span className="tnum w-12 shrink-0 pt-0.5 text-[13px] font-semibold text-tide">
                  {c.at}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] text-dim">{v.who.brand}</div>
                  <div className="mt-0.5 text-[15px] leading-snug font-semibold text-fg">
                    {c.what}
                  </div>
                  <div className="mt-1 text-[13px] leading-relaxed text-muted">{c.why}</div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-12 flex flex-wrap gap-3">
          <Link href="/start">
            <Button size="lg">{v.ctaTour}</Button>
          </Link>
          <Link href="/influencer">
            <Button size="lg" variant="outline">
              {v.ctaCreator}
            </Button>
          </Link>
        </div>
      </main>
    </>
  );
}
