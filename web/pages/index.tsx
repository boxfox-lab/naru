import {useEffect, useState} from "react";
import Link from "next/link";
import Header from "@/components/Header";
import CampaignGrid from "@/components/landing/CampaignGrid";
import HowItWorks from "@/components/landing/HowItWorks";
import PartnerCampaigns from "@/components/landing/PartnerCampaigns";
import {Footer, H2 as BaseH2, Section, type H2Props} from "@/components/landing/Page";
import {Button, cx} from "@/components/ui";
import {GIWA_SEPOLIA} from "@/lib/chain";
import {liveMissionCampaigns, MISSIONS_HREF, missionStats, openCampaigns, totalLocked, totalSeats} from "@/lib/landing/campaigns";
import {partnerCampaigns, type PartnerCampaign} from "@/lib/landing/partners";
import {useApp, won} from "@/lib/core/store";
import type {Campaign} from "@/lib/core/types";
import {type Dict, useLocale, useT} from "@/lib/i18n";

/**
 * 메인 랜딩 — 캠페인이 주인공이다.
 *
 * 설득문은 역할별 페이지로 보낸다(/influencer, /brand). 첫 화면은
 * "지금 참여할 수 있는 게 있는지"에 답한다. 그게 이 제품의 유동성 증거다.
 *
 * 레이아웃 조각은 `components/landing/Page.tsx` 에 있다 — 랜딩 세 장이 나눠 쓴다.
 */

/** 이 페이지의 제목은 한 단 작다. 주인공은 캠페인 목록이지 문장이 아니다 */
const H2 = (p: H2Props) => <BaseH2 size="compact" {...p} />;

/* ─────────────────────────────── 미션 띠 ─────────────────────────────── */

/**
 * 미션 캠페인이 진행 중이면 맨 위에 세운다. 미션 캠페인은 광고 목록에서 빠진다(`openCampaigns`) —
 * 원화 예산 · "Content post" 카드로 그리면 NPT 가 원화로, 출석 체크가 게시물로 읽힌다(2026-11-01).
 * 숫자는 체인 값이고, 아직 안 열린 주간 미션은 세지 않는다
 */
function MissionsBand({list, partners, nowSec}: {list: Campaign[]; partners: PartnerCampaign[]; nowSec: number}) {
  const t = useT();
  const M = t.landing.home.missions;
  const {left, open, members} = missionStats(list, nowSec);
  const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
  const stat = (label: string, value: string) => (
    <div>
      <dt className="text-[13px] font-semibold text-fg/60">{label}</dt>
      <dd className="tnum display mt-1 text-[28px] font-extrabold text-fg md:text-[34px]">{value}</dd>
    </div>
  );
  return (
    <div className="mx-auto max-w-6xl px-6 pt-8 pb-12 md:pt-10 md:pb-16">
      <div className="plate-lime flex flex-col gap-6 p-6 md:flex-row md:items-end md:justify-between md:p-8">
        <div className="max-w-xl">
          <div className="flex flex-wrap items-center gap-3">
            {partners.length > 0 && (
              <span className="flex -space-x-2.5" aria-hidden>
                {["/naru-icon-512.png", ...partners.map((p) => p.spec.logo)].map((src) => (
                  <img key={src} src={src} alt="" width={36} height={36} className="size-9 rounded-full object-cover ring-[3px] ring-[#d6f3a8]" />
                ))}
              </span>
            )}
            <p className="inline-flex items-center gap-2 rounded-full bg-fg px-3 py-1.5 text-[12.5px] font-bold text-lime">
              <span className="size-[7px] rounded-full bg-lime" aria-hidden />
              {partners.length > 0 ? M.kickerPartners(partners.length) : M.kicker}
            </p>
          </div>
          {/* 유저가 오는 이유는 "지금 할 게 있나" 다 — 열린 미션 수를 제목으로 (2026-12-03) */}
          <h2 className="mt-4 text-[34px] leading-[1.08] font-black tracking-[-0.035em] whitespace-pre-line text-fg md:text-[52px]">
            {open > 0 ? M.title(open) : M.titleNone}
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed font-medium whitespace-pre-line text-fg/75 md:text-[16px]">{M.lead}</p>
          <Link href={MISSIONS_HREF} className="mt-5 inline-flex rounded-full bg-fg px-6 py-3 text-[15px] font-bold text-ink transition-opacity hover:opacity-85">
            {M.cta} →
          </Link>
        </div>
        <dl className="flex flex-wrap gap-x-10 gap-y-4">
          {stat(M.left, fmt(left))}
          {stat(M.open, String(open))}
          {members !== undefined && stat(M.members, fmt(members))}
        </dl>
      </div>
    </div>
  );
}

/* ─────────────────────────────── 히어로 ─────────────────────────────── */

function Hero({list}: {list: Campaign[]}) {
  const t = useT();
  const locked = totalLocked(list);
  const seats = totalSeats(list);

  return (
    <div className="tide-bg relative overflow-hidden">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-6xl px-6 pt-10 pb-8 md:pt-12 md:pb-10">
        {/* 화면에는 안 보이지만 문서에는 남긴다 — h1 없는 페이지가 되지 않게 */}
        <h1 className="sr-only">{t.landing.home.srTitle}</h1>

        {/* 설명문 없이 유동성 숫자부터 보여준다 — 지금 참여할 게 있는지가 먼저다 */}
        <dl className="flex flex-wrap gap-x-12 gap-y-6">
          <div>
            <dt className="text-[14px] text-dim">{t.landing.home.stats.budget}</dt>
            <dd className="tnum display mt-1.5 text-[38px] font-extrabold text-fg md:text-[48px]">
              {won(locked)}
            </dd>
          </div>
          <div>
            <dt className="text-[14px] text-dim">{t.landing.home.stats.openCount}</dt>
            <dd className="tnum display mt-1.5 text-[38px] font-extrabold text-fg md:text-[48px]">
              {list.length}
              <span className="ml-1 text-[22px] font-semibold text-muted">
                {t.landing.home.stats.openUnit}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[14px] text-dim">{t.landing.home.stats.seats}</dt>
            <dd className="tnum display mt-1.5 text-[38px] font-extrabold text-fg md:text-[48px]">
              {seats}
              <span className="ml-1 text-[22px] font-semibold text-muted">
                {t.landing.home.stats.seatsUnit}
              </span>
            </dd>
          </div>
        </dl>

      </div>
    </div>
  );
}

/* ────────────────────────── 캠페인 (본문) ────────────────────────── */

function Campaigns({list}: {list: Campaign[]}) {
  const t = useT();
  return (
    <Section id="campaigns" className="pt-8 pb-16 md:pt-10 md:pb-20">
      {list.length > 0 ? (
        <CampaignGrid list={list} />
      ) : (
        /* 없으면 없다고 적는다. 지어낸 목록으로 채우지 않는다 (UX.md §8.1) */
        <p className="text-[15px] leading-relaxed text-muted">{t.landing.home.stats.empty}</p>
      )}
    </Section>
  );
}

/* ────────────────────────── 무엇을 하는 곳인가 ────────────────────────── */

/** 금고 — 옆에 금액과 라벨이 붙으므로 그림 자체는 읽어주지 않는다 */
function VaultIcon({className}: {className?: string}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <rect x="2.75" y="4.25" width="18.5" height="15.5" rx="2.5" />
      <circle cx="10.5" cy="12" r="3.75" />
      <path d="M10.5 12 12.9 9.6" />
      <path d="M17.3 10.2v3.6" />
    </svg>
  );
}

/**
 * 우리 장점을 말하지 않는다. 양쪽에 누가 서 있는지를 얼굴과 마크로 보여준다.
 * 처음 들어온 사람이 "광고를 주고받는 곳"이라고 이해하면 이 섹션은 성공이다.
 *
 * 원은 나열하지 않고 흩뿌린다. 서로 다른 주기로 떠서 물 위에 뜬 것처럼 보이게 한다.
 * 좌표는 컨테이너 대비 %라 폭이 줄어도 배치가 유지된다.
 */
interface Orb {
  /** kind가 "letter"면 비운다 */
  src?: string;
  /**
   * 상호는 번역하지 않는다 — `EIDER`·`LG전자`는 그 회사가 쓰는 표기다.
   * 사람 사진처럼 설명이 필요한 원만 사전 키(`altKey`)를 쓴다.
   */
  alt?: string;
  altKey?: keyof Dict["landing"]["home"]["orbAlt"];
  /**
   * 브랜드 마크는 흰 원 안에 여백을 두고, 얼굴/픽셀아트는 원을 꽉 채운다.
   * "word"는 워드마크 원 — 로고 이미지가 없는 브랜드에 쓴다.
   * 색을 채우지 않는다. BitBake처럼 흰 원에 이름만 얹어야 다른 원들과 한 벌로 보인다.
   * 실존 기업 로고를 광고주 자리에 두면 그 회사가 우리 고객인 것처럼 읽힌다.
   * 그래서 광고주 자리에는 NARU 와 실제로 함께한 파트너(캠페인 · 파트너십 발표)만 둔다 (2026-12-03).
   */
  kind: "mark" | "face" | "pixel";
  /**
   * 원 안쪽 여백(%). 로고 비율에 맞춰 조절한다 —
   * 가로로 긴 워드마크(EIDER 6.6:1)는 여백을 줄여야 읽힌다.
   */
  pad?: number;
  size: number;
  x: string;
  y: string;
  delay: string;
  dur: string;
}

interface Side {
  /** 사전(`t.landing.home.sides`)의 어느 쪽인가 */
  key: "advertiser" | "creator";
  href: string;
  orbs: Orb[];
}

const SIDES: Side[] = [
  {
    key: "advertiser",
    href: "/brand",
    orbs: [
      // 가장 큰 원을 금고 쪽(오른쪽)에 붙여 시선이 가운데로 흐르게 한다
      // NARU 와 캠페인을 돌렸거나 파트너십을 발표한 팀이다 (2026-12-03. Ammora 는 발표만). 전에는 에이전시 고객사 로고(EIDER · LG전자 …)였는데,
      // NARU 캠페인이 아니라 우리 고객처럼 읽힐 위험이 있어 바꿨다. 로고는 각 팀 X 프로필 이미지(원을 꽉 채운다)
      {src: "/partners/vorda.png", alt: "Vorda", kind: "face", size: 104, x: "38%", y: "0%", delay: "0s", dur: "5.2s"},
      {src: "/partners/mergit.png", alt: "Mergit", kind: "face", size: 76, x: "2%", y: "26%", delay: "-1.7s", dur: "6.1s"},
      {src: "/partners/hodlerstation.png", alt: "HodlerStation", kind: "face", size: 68, x: "62%", y: "40%", delay: "-3.4s", dur: "4.6s"},
      {src: "/partners/ammora.png", alt: "Ammora", kind: "face", size: 56, x: "24%", y: "58%", delay: "-2.2s", dur: "5.8s"},
      {src: "/partners/giwa.png", alt: "GIWA", kind: "face", size: 48, x: "66%", y: "76%", delay: "-4.6s", dur: "6.6s"},
    ],
  },
  {
    key: "creator",
    href: "/influencer",
    orbs: [
      // 좌우 대칭 — 큰 원을 금고 쪽(왼쪽)에 붙인다
      {
        src: "/people/kr.webp",
        altKey: "krCreator",
        kind: "face",
        size: 104,
        x: "12%",
        y: "0%",
        delay: "-0.8s",
        dur: "5.6s",
      },
      {
        src: "/people/web3.webp",
        altKey: "web3Kol",
        kind: "face",
        size: 76,
        x: "68%",
        y: "26%",
        delay: "-2.6s",
        dur: "4.9s",
      },
      {
        src: "/people/degen.webp",
        altKey: "degen",
        kind: "face",
        size: 68,
        x: "2%",
        y: "40%",
        delay: "-4.1s",
        dur: "6.3s",
      },
      {
        src: "/people/trader.webp",
        altKey: "trader",
        kind: "face",
        size: 56,
        x: "52%",
        y: "58%",
        delay: "-1.3s",
        dur: "5.4s",
      },
      {
        src: "/people/punk.webp",
        altKey: "punk",
        kind: "pixel",
        size: 60,
        x: "16%",
        y: "74%",
        delay: "-3.8s",
        dur: "6.9s",
      },
    ],
  },
];

function OrbCluster({side, align}: {side: Side; align: "left" | "right"}) {
  const t = useT();
  const copy = t.landing.home.sides[side.key];
  const altOf = (o: Orb) => (o.altKey ? t.landing.home.orbAlt[o.altKey] : (o.alt ?? ""));

  return (
    <div className={align === "right" ? "text-right" : ""}>
      <div className="relative h-[300px]">
        {side.orbs.map((o) => (
          <div
            key={o.src}
            className="bob orb absolute overflow-hidden"
            style={{
              left: o.x,
              top: o.y,
              width: o.size,
              height: o.size,
              animationDelay: o.delay,
              animationDuration: o.dur,
            }}
          >
            <img
              src={o.src}
              alt={altOf(o)}
              width={o.size}
              height={o.size}
              loading="lazy"
              decoding="async"
              style={o.kind === "mark" ? {padding: `${o.pad ?? 22}%`} : undefined}
              className={cx(
                "size-full",
                o.kind === "mark" ? "object-contain" : "object-cover",
                // 픽셀아트는 브라우저 보간을 끄지 않으면 흐려진다
                o.kind === "pixel" && "[image-rendering:pixelated]",
              )}
            />
          </div>
        ))}
      </div>

      <p className="text-[20px] font-bold text-fg">{copy.role}</p>
      <p className="mt-2 text-[14px] leading-snug text-muted">{copy.line}</p>
      <Link
        href={side.href}
        className="mt-4 inline-block text-[14px] font-bold text-tide transition-opacity hover:opacity-70"
      >
        {copy.cta} →
      </Link>
    </div>
  );
}

function WhatItIs({list, missions, nowSec}: {list: Campaign[]; missions: Campaign[]; nowSec: number}) {
  const t = useT();
  const locked = totalLocked(list);
  /* 광고가 없으면 금고에는 미션 보상이 있다 — 그 남은 NPT 를 세운다 */
  const escrow = missionStats(missions, nowSec).left;
  const locale = useLocale();

  return (
    <Section id="how-it-works" className="pt-16 md:pt-24">
      <H2>
        <span className="text-tide">NARU</span>
        {t.landing.home.what.title1}
        {/* 좁은 화면에서는 자연 줄바꿈에 맡긴다 — 강제하면 3행이 된다 */}
        <br className="hidden md:block" />{" "}
        {t.landing.home.what.title2}
      </H2>
      {/*
       * 헤드라인이 "안심"을 주장했으므로 이 문단은 그 근거만 댄다.
       * 투명하게·정확하게 같은 부사를 쓰면 주장 밑에 주장이 또 붙는다.
       * 양쪽이 각각 무엇을 안 겪는지를 왼쪽 열(광고주) → 오른쪽 열(크리에이터) 순으로 적는다.
       */}
      <p className="mt-6 max-w-2xl text-[16px] leading-[1.7] text-muted md:text-[19px]">
        {t.landing.home.what.lead}
      </p>

      {/*
       * 가운데 금고에 이 광고들의 예산 합계를 박는다.
       * "지금 잠겨 있다"고는 쓰지 않는다 — 컨트랙트 배포 전에는 실제로 잠긴 돈이 없다.
       * 양쪽 카드와 선으로 이어서 "이 돈이 둘 사이에 있다"를 레이아웃으로 말한다.
       */}
      <div className="mt-10 grid items-center gap-0 md:grid-cols-[1fr_auto_1fr]">
        <OrbCluster side={SIDES[0]} align="left" />

        <div className="flex flex-col items-center py-8 md:py-0">
          <span className="flow h-16 w-[3px] md:hidden" aria-hidden />

          <div className="flex items-center">
            <span className="flow hidden md:block md:h-[3px] md:w-28" aria-hidden />

            <div className="plate w-[184px] shrink-0 px-5 py-5 text-center">
              <VaultIcon className="mx-auto size-6 text-tide" />
              {/* 모집 중인 광고가 없으면 ₩0 을 세우지 않는다 — 금고 그림만 남긴다 */}
              {locked > 0 ? (
                <>
                  <p className="mt-3 text-[12px] text-dim">{t.landing.home.what.vaultLabel}</p>
                  <p className="tnum display mt-1 text-[19px] font-extrabold text-fg">{won(locked)}</p>
                </>
              ) : escrow > 0 ? (
                <>
                  <p className="mt-3 text-[12px] text-dim">{t.landing.home.what.vaultEscrow}</p>
                  <p className="tnum display mt-1 text-[19px] font-extrabold text-fg">
                    {new Intl.NumberFormat(locale === "ko" ? "ko-KR" : "en-US", {notation: "compact", maximumFractionDigits: 2}).format(escrow)} NPT
                  </p>
                </>
              ) : null}
            </div>

            <span className="flow hidden md:block md:h-[3px] md:w-28" aria-hidden />
          </div>

          <span className="flow h-16 w-[3px] md:hidden" aria-hidden />
        </div>

        <OrbCluster side={SIDES[1]} align="right" />
      </div>
    </Section>
  );
}

/* ────────────────────────────── 3단계 ────────────────────────────── */

function Steps() {
  const t = useT();
  return (
    <Section id="how">
      <H2>
        {t.landing.home.steps.title1}
        {/* 좁은 화면에서는 자연 줄바꿈에 맡긴다 — 위 섹션 H2와 같은 처리 */}
        <br className="hidden md:block" />{" "}
        {t.landing.home.steps.title2}
      </H2>
      <HowItWorks />
    </Section>
  );
}

/* ──────────────────────────── 닫는 CTA ──────────────────────────── */

function Start() {
  const t = useT();
  return (
    <Section id="start" className="pt-0 md:pt-0">
      <div className="border-t border-line-soft pt-14">
        <p className="text-[18px] leading-snug font-bold text-fg md:text-[22px]">
          {t.landing.home.start.title}
        </p>

        {/*
         * 페이지 내내 양쪽이 대등했으니 마지막 진입로도 둘이어야 한다.
         * "어느 쪽이든"이라 해놓고 광고주 버튼만 있으면 말과 화면이 어긋난다.
         * 크리에이터 가입은 아직 없어서 안내 페이지로 보낸다.
         */}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link href="/signup">
            <Button size="lg">{t.landing.home.start.asBrand}</Button>
          </Link>
          <Link href="/influencer">
            <Button size="lg" variant="outline">
              {t.landing.home.start.asCreator}
            </Button>
          </Link>
        </div>

      </div>
    </Section>
  );
}

/* ─────────────────────────────── 푸터 ─────────────────────────────── */

/**
 * 목록을 HTML 에 실어 보낸다.
 *
 * 브라우저가 `/api/campaigns` 를 읽어 채우기만 하면, 첫 화면이 잠깐 "모집 중인
 * 광고가 없습니다"로 그려진다 — 검색엔진과 링크 미리보기가 보는 것도 그것이다.
 * 그래서 서버에서 한 번 읽어 넣고, 브라우저는 그 위에 최신값을 덮는다.
 *
 * `revalidate` 30초는 `/api/campaigns` 의 캐시(20초)와 같은 급이다. 예치가
 * 방금 끝난 캠페인은 다음 갱신에 올라온다.
 */
export async function getStaticProps() {
  const {loadChainCampaigns, toCampaigns} = await import("@/lib/server/campaignCache");
  /*
   * 실패를 빈 목록으로 바꾸지 않는다.
   *
   * 한 번이라도 읽힌 뒤라면 `loadChainCampaigns` 가 마지막으로 성공한 목록을
   * 돌려준다 — 그래야 RPC 가 잠깐 흔들렸다고 첫 화면이 "지금 모집 중인 광고가
   * 없습니다" 로 굳지 않는다 (2026-08-07에 실제로 그렇게 됐다).
   *
   * 여기까지 예외가 오는 건 **한 번도 못 읽은 경우**뿐이다 (빌드 중이거나 켠 직후).
   * 그때는 빈 목록으로 내보내되 30초가 아니라 10초 뒤에 다시 만든다. 화면은
   * 브라우저가 `/api/campaigns` 를 읽어 채우므로 사람은 목록을 본다.
   */
  try {
    const campaigns = toCampaigns(await loadChainCampaigns());
    /* `undefined` 는 props 로 못 넘어간다 (`joined` 가 그렇다) */
    return {props: {initial: JSON.parse(JSON.stringify(campaigns)) as Campaign[], now: Math.floor(Date.now() / 1000)}, revalidate: 30};
  } catch (err) {
    /*
     * ⚠️ **조용히 넘기지 않는다.** 전에는 `catch {}` 였다. 그러면 랜딩이 빈
     * 목록으로 생성돼 나간 것을 빌드 로그에서 알 수 없다 — 2026-10-07 배포에서
     * 실제로 그렇게 나갔고, 화면을 직접 긁어 보고서야 알았다.
     */
    console.error("[landing] 캠페인 목록을 못 읽었다. 빈 목록으로 내보낸다", err);
    return {props: {initial: [] as Campaign[], now: Math.floor(Date.now() / 1000)}, revalidate: 10};
  }
}

export default function Home({initial, now}: {initial: Campaign[]; now: number}) {
  const t = useT();
  /*
   * 첫 그림은 페이지를 만든 시각으로 그린다 — ISR 은 몇 시간 묵은 HTML 을 줄 수 있어서, 브라우저 시각으로 그리면
   * 미션 공개 · 마감 경계에서 서버 HTML 과 어긋난다(하이드레이션 불일치). 붙은 뒤에 지금 시각으로 바꾸고 1분마다 다시 본다
   */
  const [nowSec, setNowSec] = useState(now);
  useEffect(() => {
    const tick = () => setNowSec(Math.floor(Date.now() / 1000));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  /*
   * 출처는 체인 하나다. `AppProvider` 가 `/api/campaigns` 를 30초마다 읽어 상태에
   * 넣어 두고, 그게 들어오기 전까지는 서버가 실어 보낸 목록을 쓴다.
   */
  const {state} = useApp();
  const fromStore = openCampaigns(state.campaigns);
  const list = fromStore.length > 0 ? fromStore : openCampaigns(initial);
  const missionsFromStore = liveMissionCampaigns(state.campaigns);
  const missions = missionsFromStore.length > 0 ? missionsFromStore : liveMissionCampaigns(initial);
  /* 미션만 있고 광고가 없으면 원화 통계(₩0 · 0건)와 "모집 중인 광고 없음" 을 세우지 않는다 — 띠가 첫 화면이다 */
  const adsEmptyButMissions = list.length === 0 && missions.length > 0;
  const partners = partnerCampaigns(missions, nowSec);

  return (
    <>
      <Header />
      <main>
        {missions.length > 0 && <MissionsBand list={missions} partners={partners} nowSec={nowSec} />}
        <PartnerCampaigns list={partners} allHref={MISSIONS_HREF} />
        {!adsEmptyButMissions && <Hero list={list} />}
        {!adsEmptyButMissions && <Campaigns list={list} />}
        <WhatItIs list={list} missions={missions} nowSec={nowSec} />
        <Steps />
        <Start />
      </main>
      <Footer
        note={t.landing.home.footer.grant}
        links={[
          {href: "/influencer", label: t.common.nav.creator},
          {href: "/brand", label: t.common.nav.advertiser},
          {href: GIWA_SEPOLIA.explorer, label: "Explorer", external: true},
        ]}
      />
    </>
  );
}
