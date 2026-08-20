import Link from "next/link";
import Header from "@/components/Header";
import Faq from "@/components/landing/Faq";
import LeadForm from "@/components/landing/LeadForm";
import BriefChecker from "@/components/landing/BriefChecker";
import Pricing from "@/components/landing/Pricing";
import {
  Footer,
  H2,
  Label,
  Lead,
  Section as BaseSection,
  type SectionProps,
} from "@/components/landing/Page";
import {Button, Tag, cx} from "@/components/ui";
import {CHAIN_ENABLED, ESCROW_ADDRESS, GIWA_SEPOLIA, addressUrl, shortHash} from "@/lib/chain";
import {TERM_PRESETS} from "@/lib/core/presets";
import {useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

/**
 * 광고주 랜딩 — 대금을 내는 쪽만 본다.
 *
 * 이 페이지에는 광고주가 궁금해할 것만 놓는다. 시장 규모·왜 지금인가·경쟁
 * 포지셔닝·체인 스펙은 심사와 투자 검토용이라 피치덱(`/deck`, `/tech-docs`)이
 * 맡는다. 광고를 집행하려고 온 사람에게 TAM을 보여주면 답이 안 되는 자리에
 * 남의 이야기가 끼어든다.
 *
 * 순서는 광고주가 묻는 순서다 — 무엇이 문제인가 → 어떻게 진행되나 →
 * 조건을 어떻게 거나 → 원고는 어떻게 보나 → 증빙은 → 해외는 → 얼마인가 →
 * 누가 만드나 → 질문 → 시작.
 *
 * 레이아웃 조각은 `components/landing/Page.tsx` 에 있다 — 랜딩 세 장이 나눠 쓴다.
 * 이 페이지만 한 단 좁고 여백이 넓다: 읽을 글이 길어서 한 줄이 짧아야 한다.
 *
 * 숫자는 피치덱과 같은 것만 쓴다. `DECK.md`에서 1차 출처를 못 찾아 강등된 값
 * ($48억 · $128,000 · 81% · 33% · 12.4% · $214,000)은 여기에도 쓰지 않는다.
 */

/** 이 페이지의 리듬. 절마다 적지 않고 한 번만 정한다 */
const Section = (p: SectionProps) => <BaseSection width="narrow" space="roomy" {...p} />;


/* ─────────────────────────────── 히어로 ─────────────────────────────── */

function Hero() {
  const h = useT().landing.brandPage.hero;
  return (
    <div className="tide-bg relative overflow-hidden">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-5xl px-6 pt-20 pb-20 md:pt-28 md:pb-28">
        <div className="flex flex-wrap items-center gap-2">
          <Tag tone="chain">{h.tag}</Tag>
          {/* 서술형 문장보다 칩 하나가 눈에 박힌다. 헤드라인이 이득을 말하니 여기서 통증을 짚는다 */}
          <span className="pill-row px-3.5 py-1.5 text-[13px] text-muted">
            {h.pain}
          </span>
        </div>

        <h1 className="display mt-8 max-w-3xl text-[40px] text-fg md:text-[64px]">
          {h.title1}
          <br />
          {h.title2}
        </h1>

        <p className="mt-7 max-w-2xl text-[17px] leading-[1.6] text-muted md:text-[21px]">
          {h.lead}
        </p>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/signup">
            <Button size="lg">{h.ctaPrimary}</Button>
          </Link>
          <Link href="/intro-video">
            <Button size="lg" variant="outline">
              {h.ctaSecondary}
            </Button>
          </Link>
        </div>

        <div className="mt-14 grid max-w-3xl gap-6 sm:grid-cols-3">
          {h.stats.map((x) => (
            <div key={x.k}>
              <p className="text-[12px] text-dim">{x.k}</p>
              <p className="tnum mt-1.5 text-[24px] leading-none font-bold text-fg">{x.v}</p>
              <p className="mt-2 text-[13px] text-muted">{x.s}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────── 문제 ─────────────────────────────── */

/**
 * 광고주가 실제로 겪는 것만 적는다. 각 항목은 아래 어느 장에서 답하는지가
 * 정해져 있다 — 답이 없는 문제를 늘어놓으면 그냥 하소연이 된다.
 */
/** 각 문제가 어느 장에서 답을 받는지. 순서는 사전의 `problem.items`와 같아야 한다 */
const PAIN_ANCHORS = ["#how", "#review", "#proof", "#cross"];

function Problem() {
  const p = useT().landing.brandPage.problem;
  return (
    <Section id="problem">
      <Label>{p.label}</Label>
      <H2>
        {p.title1}
        <br />
        {p.title2}
      </H2>
      <Lead>{p.lead}</Lead>

      <div className="mt-16 grid gap-12 md:grid-cols-2 md:gap-x-16">
        {p.items.map((item, i) => (
          <div key={PAIN_ANCHORS[i]}>
            <p className="text-[17px] leading-snug font-bold text-fg">{item.t}</p>
            <p className="mt-3 text-[15px] leading-[1.75] text-muted">{item.b}</p>
            <a
              href={PAIN_ANCHORS[i]}
              className="mt-3 inline-block text-[13px] text-tide hover:underline"
            >
              {item.toLabel} ↓
            </a>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* ────────────────────────────── 진행 방식 ────────────────────────────── */

/**
 * 덱 `07 — 해결 · 검수` 장을 그대로 옮긴 것이다.
 *
 * 다섯 단계 중 광고주가 직접 판단하는 자리는 03 하나뿐이라는 게 이 장의 논지다.
 * 그래서 03만 채운 칸으로 두고 나머지는 비워 둔다 — 색으로 강조하는 게 아니라
 * 개입하는 자리가 하나뿐이라는 사실 자체를 보이게 한다.
 *
 * 문구는 사전에 있다 (`t.landing.brandPage.steps.flow`). 여기 남은 건 번호와
 * 어느 칸이 광고주 차례인가뿐이다.
 */
const FLOW_NUMBERS = ["01", "02", "03", "04", "05"];
const KEY_STEP = 2;

function Steps() {
  const st = useT().landing.brandPage.steps;
  const flow = st.flow;
  return (
    <Section id="how">
      <Label>{st.label}</Label>
      <H2>{st.title}</H2>
      <Lead>{st.lead}</Lead>

      {/* 데스크톱 — 위 보장 · 단계 · 아래 보장 세 줄로 덱 배치를 그대로 쓴다 */}
      <div className="mt-16 hidden grid-cols-[96px_repeat(5,minmax(0,1fr))] gap-x-3 gap-y-4 md:grid">
        <p className="self-end pb-1 text-[12px] leading-snug text-dim">
          {st.advGuarantee[0]}
          <br />
          {st.advGuarantee[1]}
        </p>
        {flow.map((f, i) => (
          <div key={`a${FLOW_NUMBERS[i]}`} className="self-end">
            {f.adv ? (
              <p className="rounded-xl border border-line bg-surface p-4 text-[12.5px] leading-[1.6] text-muted">
                {f.adv}
              </p>
            ) : null}
          </div>
        ))}

        <div />
        {flow.map((f, i) => (
          <div
            key={`s${FLOW_NUMBERS[i]}`}
            className={cx(
              "rounded-xl border p-4 text-center",
              i === KEY_STEP ? "border-fg bg-fg" : "border-line bg-surface",
            )}
          >
            <div className={cx("tnum text-[11px]", i === KEY_STEP ? "text-ink/60" : "text-dim")}>
              {FLOW_NUMBERS[i]}
            </div>
            <div
              className={cx(
                "mt-1 text-[14px] leading-snug font-bold",
                i === KEY_STEP ? "text-ink" : "text-fg",
              )}
            >
              {f.t}
            </div>
          </div>
        ))}

        <p className="pt-1 text-[12px] leading-snug text-dim">
          {st.infGuarantee[0]}
          <br />
          {st.infGuarantee[1]}
        </p>
        {flow.map((f, i) => (
          <div key={`i${FLOW_NUMBERS[i]}`}>
            {f.inf ? (
              <p className="rounded-xl bg-surface-2 p-4 text-[12.5px] leading-[1.6] text-muted">
                {f.inf}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      {/* 모바일 — 다섯 칸을 가로로 두면 글자가 깨진다. 단계별로 세운다 */}
      <div className="mt-10 space-y-4 md:hidden">
        {flow.map((f, i) => (
          <div
            key={FLOW_NUMBERS[i]}
            className={cx(
              "rounded-2xl border p-5",
              i === KEY_STEP ? "border-fg/30 bg-surface" : "border-line bg-surface",
            )}
          >
            <div className="flex items-baseline gap-2">
              <span className="tnum text-[11px] text-dim">{FLOW_NUMBERS[i]}</span>
              <span className="text-[15px] font-bold text-fg">{f.t}</span>
            </div>
            {f.adv ? (
              <p className="mt-3 text-[13px] leading-[1.7] text-muted">
                <span className="text-dim">{st.advTag}</span>
                {f.adv}
              </p>
            ) : null}
            {f.inf ? (
              <p className="mt-2 text-[13px] leading-[1.7] text-muted">
                <span className="text-dim">{st.infTag}</span>
                {f.inf}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      <p className="mt-14 max-w-3xl text-[15px] leading-[1.75] text-muted">
        {st.note}
      </p>
    </Section>
  );
}

/* ──────────────────────────── 조건과 지급 ──────────────────────────── */

/**
 * 조건을 그냥 나열하면 광고주가 자기 캠페인을 떠올리지 못한다. 목적별로 묶으면
 * "우리는 전환 쪽이네" 하고 바로 고른다.
 */
const TERM_GROUPS = [
  {key: "content", kinds: ["post", "retention", "engagement", "follower"]},
  {key: "conversion", kinds: ["conversion", "install", "visitors"]},
  {key: "onchain", kinds: ["referral", "tvl", "volume"]},
] as const;

function TermModel() {
  const t = useT();
  const m = t.landing.brandPage.model;
  return (
    <Section id="model">
      <Label>{m.label}</Label>
      <H2>
        {m.title1}
        <br />
        {m.title2}
      </H2>
      <Lead>{m.lead}</Lead>

      {/* min() 표기는 개발자 문법이라 광고주가 멈춘다. 같은 계산을 말로 편다 */}
      <div className="mt-14 overflow-x-auto">
        <code className="font-mono text-[16px] whitespace-nowrap text-fg md:text-[24px]">
          {m.formula.lhs}
          <span className="text-tide">{m.formula.qty}</span>
          <span className="text-dim">{m.formula.cap}</span>
          <span className="text-tide">{m.formula.unit}</span>
        </code>
      </div>
      <p className="tnum mt-4 text-[14px] text-dim">{m.example}</p>

      <p className="mt-14 text-[13px] font-semibold tracking-wide text-dim">{m.groupsTitle}</p>
      <div className="mt-6 grid gap-8 sm:grid-cols-3">
        {TERM_GROUPS.map((g) => (
          <div key={g.key}>
            <p className="text-[13px] font-semibold text-fg">{m.groups[g.key]}</p>
            <ul className="mt-3 space-y-2">
              {TERM_PRESETS.filter((p) => (g.kinds as readonly string[]).includes(p.kind)).map((p) => (
                <li key={p.kind} className="flex items-baseline gap-2 text-[15px] text-muted">
                  {termCopy(t, p.kind).label}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-14 max-w-2xl border-t border-line-soft pt-10 text-[15px] leading-[1.75] text-muted">
        <strong className="text-fg">{m.onlyHardData}</strong>
      </p>

      {CHAIN_ENABLED ? (
        <p className="mt-10 max-w-2xl text-[14px] leading-[1.8] text-dim">
          {m.escrowNote}{" "}
          <a
            href={addressUrl(ESCROW_ADDRESS)}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-tide hover:underline"
          >
            {shortHash(ESCROW_ADDRESS, 10, 6)} ↗
          </a>
        </p>
      ) : null}
    </Section>
  );
}

/* ──────────────────────────── 사전 검수 ──────────────────────────── */

function Review() {
  const r = useT().landing.brandPage.review;
  return (
    <Section id="review">
      <Label>{r.label}</Label>
      <H2>{r.title}</H2>
      <Lead>{r.lead}</Lead>

      <BriefChecker variant="brand" />

      <div className="mt-14 grid max-w-3xl gap-10 border-t border-line-soft pt-10 md:grid-cols-2">
        {r.points.map((pt) => (
          <div key={pt.t}>
            <p className="text-[16px] leading-snug font-bold text-fg">{pt.t}</p>
            <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">{pt.b}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* ──────────────────────────── 증빙 · 세금 ──────────────────────────── */

function Proof() {
  const pf = useT().landing.brandPage.proof;
  return (
    <Section id="proof">
      <Label>{pf.label}</Label>
      <H2>{pf.title}</H2>
      <Lead>{pf.lead}</Lead>

      {/* 흩어진 것과 파일 하나를 나란히 두는 게 이 섹션의 논지다.
          lg 에서만 나누면 노트북 폭에서 위아래로 늘어져 대비가 사라진다 */}
      <div className="mt-12 grid items-start gap-6 md:grid-cols-2">
        <div className="card p-7">
          <p className="text-[13px] font-semibold tracking-wide text-dim">{pf.nowTitle}</p>
          <ul className="mt-4">
            {pf.scattered.map((s) => (
              <li
                key={s.what}
                className="flex items-baseline gap-4 border-b border-line-soft py-2.5"
              >
                <span className="text-[14px] text-muted line-through decoration-line">{s.what}</span>
                <span className="ml-auto font-mono text-[11px] text-dim">{s.how}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card p-7">
          <p className="text-[13px] font-semibold tracking-wide text-tide">{pf.naruTitle}</p>
          <p className="mt-4 font-mono text-[14px] text-fg">{pf.fileName}</p>
          <p className="mt-1 font-mono text-[11px] text-dim">sha256 3f9a71c4 … c21b</p>
          <dl className="mt-4 space-y-1.5">
            {pf.packaged.map((row) => (
              <div
                key={row.k}
                className="pill-row flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-2.5"
              >
                <dt className="text-[13px] text-dim">{row.k}</dt>
                <dd className="ml-auto text-[13px] text-fg">{row.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="mt-12 border-t border-line-soft pt-8">
        <p className="text-[16px] leading-snug font-bold text-fg">{pf.domesticTitle}</p>
        <div className="mt-6 grid gap-8 md:grid-cols-3">
          {pf.domestic.map((d, i) => (
            <div key={d.t}>
              <p className="font-mono text-[13px] font-bold text-tide">{`0${i + 1}`}</p>
              <p className="mt-2 text-[15px] leading-snug font-semibold text-fg">{d.t}</p>
              <p className="mt-2 text-[14px] leading-[1.75] text-muted">{d.b}</p>
            </div>
          ))}
        </div>
        <p className="mt-10 max-w-2xl text-[14px] leading-[1.8] text-dim">
          {pf.disclaimer1}
          <strong className="text-lantern">{pf.disclaimer2}</strong>
        </p>
      </div>
    </Section>
  );
}

/* ──────────────────────── 해외 크리에이터 대금 ──────────────────────── */

function CrossBorder() {
  const c = useT().landing.brandPage.cross;
  return (
    <Section id="cross">
      <Label>{c.label}</Label>
      <H2>{c.title}</H2>
      <Lead>{c.lead}</Lead>

      {/* 지금과 NARU를 카드로 갈라 둔다. 한 판에 이어 두면 어디까지가 현행인지 안 보인다 */}
      <div className="mt-12 grid items-start gap-6 md:grid-cols-2">
        <div className="card p-7">
          <p className="text-[13px] font-semibold tracking-wide text-dim">{c.nowLabel}</p>

          <p className="mt-5 text-[16px] leading-snug font-bold text-fg">{c.now.t1}</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            {c.now.b1a}
            <strong className="text-alert">{c.now.b1strong}</strong>
            {c.now.b1b}
          </p>
          <p className="mt-3 text-[12px] leading-[1.7] text-dim">
            {c.remit.map((r) => `${r.k} ${r.v}`).join(" · ")}
          </p>

          <p className="mt-7 border-t border-line-soft pt-6 text-[16px] leading-snug font-bold text-fg">
            {c.now.t2}
          </p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">{c.now.b2}</p>
        </div>

        <div className="card p-7">
          <p className="text-[13px] font-semibold tracking-wide text-tide">NARU</p>

          {c.naru.map((n, i) => (
            <div key={n.t} className={i > 0 ? "mt-7 border-t border-line-soft pt-6" : "mt-5"}>
              <p className="text-[16px] leading-snug font-bold text-fg">{n.t}</p>
              <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">{n.b}</p>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-14 text-[12px] text-dim">
        {c.source}
      </p>
    </Section>
  );
}

/* ─────────────────────────────── 수수료 ─────────────────────────────── */

function Fees() {
  const f = useT().landing.brandPage.fees;
  return (
    <Section id="pricing">
      <Label>{f.label}</Label>
      <H2>
        {f.title1}
        <br />
        {f.title2}
      </H2>
      <Lead>{f.lead}</Lead>

      <Pricing />
    </Section>
  );
}

/* ─────────────────────────────── 팀 ─────────────────────────────── */

/** YOLO 에이전시가 집행해온 캠페인. 피치덱 `19 — 실행` 장과 같은 목록이다 */
/*
 * 로고는 브랜드가 아니라 **그 브랜드를 가진 회사** 것이다. 마데카솔·센시아·마이핏은
 * 셋 다 동국제약이라 같은 로고가 세 번 나온다 — 실수가 아니라 사실이다.
 * 로고를 못 구한 칸은 `logo` 를 비운다. 비슷한 걸 갖다 놓지 않는다 (UX.md §8.1).
 */
const YOLO: {label: string; logo?: string}[] = [
  {label: "마데카솔 × 태연", logo: "/brands/dongkook.png"},
  {label: "K2 × 이채민", logo: "/brands/k2brand.png"},
  {label: "LG전자 × 신예은", logo: "/brands/lg.png"},
  {label: "아이더 × 장원영", logo: "/brands/eider.png"},
  {label: "다이나핏 × 민호", logo: "/brands/dynafit.png"},
  {label: "노르디스크 × 카리나", logo: "/brands/nordisk.png"},
  {label: "와이드앵글 × 권은비", logo: "/brands/wideangle.svg"},
  {label: "센시아 × 강지영", logo: "/brands/dongkook.png"},
  {label: "마이핏 × 신혜선", logo: "/brands/dongkook.png"},
  {label: "오프뷰티 × 신예은", logo: "/brands/offbeauty.png"},
];

function Team() {
  const tm = useT().landing.brandPage.team;
  return (
    <Section id="team">
      <Label>{tm.label}</Label>
      <H2>{tm.title}</H2>
      <Lead>{tm.lead}</Lead>

      <div className="mt-16 grid gap-12 sm:grid-cols-2 lg:gap-20">
        {/*
          이름 대신 로고를 세운다. 아래 고객사 칩에는 로고가 깔려 있는데 정작
          만드는 두 곳만 글자였다.

          ⚠️ 높이를 같이 주면 안 된다. YOLO 는 워드마크 아래 미소가 붙어 있어
          글자가 전체 높이의 절반뿐이고, BitBake 는 글자가 높이를 꽉 채운다.
          같은 h 를 주면 YOLO 만 작아 보인다 — **글자 크기가 맞도록** 따로 잡는다.
          바깥 `h-10` 는 두 열의 설명문 시작 높이를 맞추는 상자다.
        */}
        <div>
          <div className="flex h-10 items-center">
            <img src="/brands/yolo.png" alt="YOLO Agency" className="h-10 w-auto" />
          </div>
          <p className="mt-3 text-[15px] leading-[1.75] text-muted">{tm.yolo}</p>
        </div>
        <div>
          <div className="flex h-10 items-center">
            <img src="/brands/bitbake.png" alt="BitBake" className="h-5 w-auto" />
          </div>
          <p className="mt-3 text-[15px] leading-[1.75] text-muted">{tm.bitbake}</p>
        </div>
      </div>

      <div className="mt-14 flex flex-wrap gap-x-3 gap-y-2.5">
        {YOLO.map((c) => (
          <span
            key={c.label}
            className="pill-row flex items-center gap-2 py-2 pr-4 pl-3 text-[13px] text-muted"
          >
            {/*
              로고는 가로세로비가 제각각이다 (노르디스크 1:1 · 와이드앵글 10:1).
              높이를 고정하고 폭은 `w-auto` 로 두되, 워드마크가 칩을 밀어내지 않게
              `max-w` 로 자른다. `object-contain` 이라 잘리지 않고 줄어든다.
            */}
            {c.logo ? (
              <img
                src={c.logo}
                alt=""
                aria-hidden
                className="h-5 w-auto max-w-[58px] shrink-0 object-contain opacity-80 grayscale"
              />
            ) : null}
            {c.label}
          </span>
        ))}
      </div>
    </Section>
  );
}

/* ─────────────────────────── FAQ · 최종 CTA ─────────────────────────── */

function Questions() {
  const b = useT().landing.brandPage;
  return (
    <Section id="faq">
      <Label>{b.faqTitle.label}</Label>
      <H2>{b.faqTitle.title}</H2>
      <Faq items={b.faq} />
    </Section>
  );
}

function FinalCta() {
  const f = useT().landing.brandPage.final;
  return (
    <Section id="start">
      <div className="grid gap-16 lg:grid-cols-[1fr_380px] lg:gap-20">
        <div>
          <H2>
            {f.title1}
            <br />
            <span className="text-tide">{f.title2}</span>
          </H2>

          <ul className="mt-12 space-y-6">
            {f.points.map((p) => (
              <li key={p.strong} className="text-[16px] leading-[1.7] text-muted">
                <strong className="text-fg">{p.strong}</strong>
                {p.rest}
              </li>
            ))}
          </ul>

          <div className="mt-12 flex flex-wrap gap-3">
            <Link href="/signup">
              <Button size="lg">{f.ctaPrimary}</Button>
            </Link>
            <Link href="/intro-video">
              <Button size="lg" variant="outline">
                {f.ctaSecondary}
              </Button>
            </Link>
          </div>
        </div>

        <LeadForm defaultRole="brand" />
      </div>
    </Section>
  );
}

export default function BrandLanding() {
  const t = useT();
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Problem />
        <Steps />
        <TermModel />
        <Review />
        <Proof />
        <CrossBorder />
        <Fees />
        <Team />
        <Questions />
        <FinalCta />
      </main>
      <Footer
        width="narrow"
        links={[
          {href: "/", label: t.landing.brandPage.footerCampaigns},
          {href: "/influencer", label: t.common.nav.creator},
          {href: GIWA_SEPOLIA.explorer, label: "Explorer", external: true},
        ]}
      />
    </>
  );
}
