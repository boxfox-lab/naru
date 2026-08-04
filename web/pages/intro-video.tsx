import Head from "next/head";
import Link from "next/link";
import Header from "@/components/Header";
import {Button} from "@/components/ui";
import {INTRO_POSTER, INTRO_VIDEO, embedUrl} from "@/lib/introVideo";

/**
 * 소개 영상.
 *
 * 영상은 `lib/introVideo.ts`의 `INTRO_VIDEO` 한 곳에서 정한다.
 *
 * 아직 없으면 플레이어가 들어올 자리를 그대로 두고 준비 중임을 알린다.
 * 스피너만 두면 새로고침해도 계속 도니까 고장 난 사이트로 읽힌다 —
 * "준비하고 있습니다"를 같이 적어서, 도는 표시가 무엇을 뜻하는지 밝힌다.
 * 없는 걸 있는 척하지 않는다는 규칙(UX.md §8.1)은 그대로 지킨다.
 */

/**
 * 영상에서 무엇을 보는지.
 *
 * ⚠️ 시각은 **영상 안의 시각**이다. 2배속으로 붙인 판이라 실제 조작 시간의 절반이고,
 * 영상을 다시 찍으면 여기부터 어긋난다. 화면을 갈아 끼울 때 같이 고친다.
 */
const CHAPTERS = [
  {at: "0:00", who: "광고주", what: "광고주 화면으로 들어옵니다", why: "지갑도 코인도 아직 필요 없습니다"},
  {at: "0:02", who: "광고주", what: "광고주 정보를 채웁니다", why: "이 소개는 크리에이터에게 그대로 보입니다"},
  {at: "0:10", who: "광고주", what: "지갑을 연결합니다", why: "예치도 서명도 이 지갑으로 합니다"},
  {at: "0:14", who: "광고주", what: "무엇을 얻고 싶은지부터 고릅니다", why: "목표가 정해지면 뒤 단계가 그에 맞춰 채워집니다"},
  {at: "0:16", who: "광고주", what: "캠페인 정보를 씁니다", why: "제목과 소개는 체인에 공개돼 누구나 대조할 수 있습니다"},
  {at: "0:28", who: "광고주", what: "타겟 조건을 겁니다", why: "조건에 맞는 크리에이터가 몇 명인지 그 자리에서 보입니다"},
  {at: "0:32", who: "광고주", what: "무엇을 얼마에 살지 정합니다", why: "예치 금액이 여기서 결정됩니다"},
  {at: "0:40", who: "광고주", what: "검수 기준을 못 박습니다", why: "예치와 함께 고정돼 나중에 바꿀 수 없습니다"},
  {at: "0:47", who: "광고주", what: "예치합니다 — 서명 두 번", why: "토큰 승인과 캠페인 생성이 각각 트랜잭션으로 남습니다"},
  {at: "0:54", who: "광고주", what: "150,000 KRWx가 에스크로에 잠깁니다", why: "여기서부터는 성과가 확인된 만큼만 나갑니다"},
];

/**
 * 영상 자리 표시.
 * `prefers-reduced-motion`을 켠 사람에게는 돌리지 않는다 — 계속 도는 요소는
 * 어지럼을 유발하고, 여기서는 정보를 더 주지도 않는다.
 */
function Spinner() {
  return (
    <span
      role="status"
      aria-label="영상 준비 중"
      className="block size-9 rounded-full border-2 border-ink/20 border-t-ink motion-safe:animate-spin"
    />
  );
}

export default function IntroVideoPage() {
  const frame = INTRO_VIDEO ? embedUrl(INTRO_VIDEO) : null;

  return (
    <>
      <Head>
        <title>소개 영상 — NARU</title>
        <meta
          name="description"
          content="광고주가 캠페인을 만들고 대금을 에스크로에 예치하기까지를 실제 화면으로 보여줍니다. GIWA Sepolia에 실제로 나간 트랜잭션입니다."
        />
      </Head>

      <Header />

      <main className="mx-auto max-w-3xl px-6 pt-12 pb-24 md:pt-16">
        <h1 className="text-[32px] leading-tight font-bold tracking-tight md:text-[40px]">
          소개 영상
        </h1>
        <p className="mt-4 text-[16px] leading-[1.7] text-muted md:text-[18px]">
          광고주가 캠페인을 만들고 대금을 예치하기까지, 실제 화면으로 이어서 보여줍니다.
        </p>

        {INTRO_VIDEO ? (
          <div className="card mt-8 overflow-hidden">
            {/* 16:9 고정 — 어느 폭에서도 비율이 안 깨진다 */}
            <div className="relative aspect-video w-full bg-fg/5">
              {frame ? (
                <iframe
                  src={frame}
                  title="NARU 소개 영상"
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
              <Spinner />
            </div>
          </div>
        )}

        <section className="mt-14">
          <h2 className="text-[20px] font-bold tracking-tight">영상에서 보는 것</h2>
          <ol className="mt-6 space-y-5">
            {CHAPTERS.map((c) => (
              <li key={c.at} className="flex gap-4 border-b border-line pb-5 last:border-0">
                <span className="tnum w-12 shrink-0 pt-0.5 text-[13px] font-semibold text-tide">
                  {c.at}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] text-dim">{c.who}</div>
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
          <Link href="/tour">
            <Button size="lg">직접 둘러보기</Button>
          </Link>
          <Link href="/influencer">
            <Button size="lg" variant="outline">
              크리에이터 안내
            </Button>
          </Link>
        </div>
      </main>
    </>
  );
}
