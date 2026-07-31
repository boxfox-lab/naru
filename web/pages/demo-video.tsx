import Head from "next/head";
import Link from "next/link";
import Header from "@/components/Header";
import {Button, Card} from "@/components/ui";
import {DEMO_VIDEO, embedUrl} from "@/lib/demoVideo";

/**
 * 데모 영상.
 *
 * 영상은 `lib/demoVideo.ts`의 `DEMO_VIDEO` 한 곳에서 정한다.
 * 아직 없으면 플레이어 자리를 만들지 않고, 없다고 그대로 쓴다.
 *
 * 로딩 스피너나 오류처럼 보이게 하지 않는다 — 새로고침해도 계속 도니까
 * 오히려 고장 난 사이트로 읽힌다. 없는 건 없다고 쓰는 게 낫다 (UX.md §8.1).
 */

/** 영상에서 무엇을 보는지 */
const CHAPTERS = [
  {at: "0:00", who: "광고주", what: "캠페인을 만들고 대금을 예치합니다", why: "지갑으로 서명하고 트랜잭션이 남습니다"},
  {at: "0:20", who: "인플루언서", what: "이메일 한 칸으로 들어옵니다", why: "지갑도 코인도 몰라도 됩니다"},
  {at: "0:28", who: "인플루언서", what: "방금 열린 광고가 목록에 뜨고, 참여합니다", why: "대금이 이미 잠긴 광고만 올라옵니다"},
  {at: "0:40", who: "인플루언서", what: "올리기 전에 검수받습니다", why: "통과한 대로 올리면 광고주가 말을 바꿀 수 없습니다"},
  {at: "0:55", who: "광고주 → 인플루언서", what: "승인하면 게시 차례가 넘어갑니다", why: "조건은 예치와 함께 잠겨 있습니다"},
  {at: "1:05", who: "광고주 → 인플루언서", what: "지급을 누르면 대금이 오릅니다", why: "성과가 확인된 만큼만 나갑니다"},
  {at: "1:18", who: "인플루언서", what: "출금하고, 쌓인 기록을 봅니다", why: "이 기록은 다음 광고의 협상 근거가 됩니다"},
];

export default function DemoVideoPage() {
  const frame = DEMO_VIDEO ? embedUrl(DEMO_VIDEO) : null;

  return (
    <>
      <Head>
        <title>데모 영상 — NARU</title>
        <meta
          name="description"
          content="광고주가 대금을 예치하고, 인플루언서가 검수받아 올리고, 성과가 확인된 만큼 정산되는 과정을 처음부터 끝까지 보여줍니다."
        />
      </Head>

      <Header />

      <main className="mx-auto max-w-3xl px-6 pt-12 pb-24 md:pt-16">
        <h1 className="text-[32px] leading-tight font-bold tracking-tight md:text-[40px]">
          데모 영상
        </h1>
        <p className="mt-4 text-[16px] leading-[1.7] text-muted md:text-[18px]">
          광고주가 대금을 넣는 것부터 인플루언서가 정산받는 것까지, 실제 화면으로 이어서 보여줍니다.
        </p>

        {DEMO_VIDEO ? (
          <div className="card mt-8 overflow-hidden">
            {/* 16:9 고정 — 어느 폭에서도 비율이 안 깨진다 */}
            <div className="relative aspect-video w-full bg-fg/5">
              {frame ? (
                <iframe
                  src={frame}
                  title="NARU 데모 영상"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 size-full"
                />
              ) : (
                <video
                  src={DEMO_VIDEO.kind === "file" ? DEMO_VIDEO.src : undefined}
                  controls
                  playsInline
                  className="absolute inset-0 size-full"
                />
              )}
            </div>
          </div>
        ) : (
          <Card className="mt-8 px-6 py-12 text-center">
            <p className="text-[15px] font-semibold text-fg">영상은 아직 올리지 않았습니다</p>
            <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-muted">
              아래에 무엇을 담을지 적어 뒀습니다. 그동안 직접 눌러보셔도 됩니다 —
              가입 없이 광고주·인플루언서 화면을 둘 다 볼 수 있어요.
            </p>
            <Link href="/demo" className="mt-6 inline-block">
              <Button>둘러보기</Button>
            </Link>
          </Card>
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
          <Link href="/demo">
            <Button size="lg">직접 둘러보기</Button>
          </Link>
          <Link href="/influencer">
            <Button size="lg" variant="outline">
              인플루언서 안내
            </Button>
          </Link>
        </div>
      </main>
    </>
  );
}
