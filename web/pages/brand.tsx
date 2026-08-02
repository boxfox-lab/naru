import Link from "next/link";
import Header, {Logo} from "@/components/Header";
import Faq from "@/components/landing/Faq";
import LeadForm from "@/components/landing/LeadForm";
import BriefChecker from "@/components/landing/BriefChecker";
import Pricing from "@/components/landing/Pricing";
import {Button, Tag, cx} from "@/components/ui";
import {CHAIN_ENABLED, ESCROW_ADDRESS, GIWA_SEPOLIA, addressUrl, shortHash} from "@/lib/chain";
import {TERM_PRESETS} from "@/lib/demo/seed";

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
 * 숫자는 피치덱과 같은 것만 쓴다. `DECK.md`에서 1차 출처를 못 찾아 강등된 값
 * ($48억 · $128,000 · 81% · 33% · 12.4% · $214,000)은 여기에도 쓰지 않는다.
 */

function Section({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={cx("mx-auto max-w-5xl px-6 py-24 md:py-36", className)}>
      {children}
    </section>
  );
}

function Label({children}: {children: React.ReactNode}) {
  return (
    <div className="mb-5 text-[12px] font-semibold tracking-[0.14em] text-tide uppercase">{children}</div>
  );
}

function H2({children}: {children: React.ReactNode}) {
  return <h2 className="display max-w-3xl text-[30px] text-fg md:text-[46px]">{children}</h2>;
}

function Lead({children}: {children: React.ReactNode}) {
  return (
    <p className="mt-6 max-w-2xl text-[16px] leading-[1.7] text-muted md:text-[19px]">{children}</p>
  );
}

/* ─────────────────────────────── 히어로 ─────────────────────────────── */

function Hero() {
  return (
    <div className="tide-bg relative overflow-hidden">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-5xl px-6 pt-20 pb-20 md:pt-28 md:pb-28">
        <div className="flex flex-wrap items-center gap-2">
          <Tag tone="chain">광고주</Tag>
          {/* 서술형 문장보다 칩 하나가 눈에 박힌다. 헤드라인이 이득을 말하니 여기서 통증을 짚는다 */}
          <span className="pill-row px-3.5 py-1.5 text-[13px] text-muted">
            돈은 썼는데 성과는 안 보이던 인플루언서 마케팅
          </span>
        </div>

        <h1 className="display mt-8 max-w-3xl text-[40px] text-fg md:text-[64px]">
          검증된 성과에만
          <br />
          마케팅 예산을 집행하세요.
        </h1>

        <p className="mt-7 max-w-2xl text-[17px] leading-[1.6] text-muted md:text-[21px]">
          원고를 올리기 전에 검수하고, 게시·판매·유지가 확인된 만큼만 지급합니다. 달성되지 않은 예산은
          캠페인이 끝나면 그대로 돌려받으실 수 있습니다.
        </p>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/signup">
            <Button size="lg">첫 캠페인 만들기</Button>
          </Link>
          <Link href="/demo">
            <Button size="lg" variant="outline">
              데모 먼저 보기
            </Button>
          </Link>
        </div>

        <div className="mt-14 grid max-w-3xl gap-6 sm:grid-cols-3">
          {[
            {k: "수수료", v: "1.5~2.5%", s: "정산된 대금에만 붙습니다"},
            {k: "정산까지", v: "즉시", s: "조건이 확인되면 바로 지급됩니다"},
            /* 회수는 광고주가 직접 호출한다 (`refundUnreleased`). "자동 환불"로 쓰면 거짓이 된다 */
            {k: "미달성분", v: "전액", s: "캠페인이 끝나면 돌려받으실 수 있습니다"},
          ].map((x) => (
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
const PAIN = [
  {
    t: "크리에이터도 광고주를 고릅니다",
    b: "크리에이터 87%가 지연 지급·금액 오류·미지급 중 하나를 겪어 봤습니다. 그래서 처음 일하는 브랜드라면 대금이 제때 들어오는지, 떼일 위험은 없는지부터 확인합니다. 그 확인이 안 되면 협의가 길어지거나 그대로 접힙니다.",
    to: "#how",
    toLabel: "대금 예치 보기",
  },
  {
    t: "마케터 한 명이 수십 명의 원고 검수에 묶입니다",
    b: "필수 문구가 빠졌는지, 금지 표현이 들어갔는지를 사람이 하나씩 확인합니다. 검수를 포기하고 그대로 내보내거나, 수정 요청을 주고받다 일정이 밀립니다.",
    to: "#review",
    toLabel: "자동 검수 보기",
  },
  {
    t: "캠페인이 끝날 때마다 증빙을 손으로 다시 모읍니다",
    b: "해외 크리에이터와 거래할 때는 메신저 캡처, 인보이스 사진, 송금 확인증 등 증빙자료를 국내의 경우에는 세금계산서를 손수 챙기고 정리해야 합니다.",
    to: "#proof",
    toLabel: "증빙 · 세금 보기",
  },
  {
    t: "해외 크리에이터는 소액일수록 수수료가 커집니다",
    b: "해외 송금 시 기본으로 수천 원~11%에 달하는 송금 수수료가 발생해 낮은 단가의 거래는 집행하기 어렵습니다. 또 분쟁이 발생해도 소송 비용이 예산보다 커 포기하게 됩니다.",
    to: "#cross",
    toLabel: "해외 정산 보기",
  },
];

function Problem() {
  return (
    <Section id="problem">
      <Label>지금 겪고 계신 것</Label>
      <H2>
        아직 계약부터 송금, 퀄리티 관리까지
        <br />
        손수 챙기고 계신가요?
      </H2>
      <Lead>계약은 DM으로 오가고, 성과 판정도 대금 지급도 서로의 선의에 맡겨집니다.</Lead>

      <div className="mt-16 grid gap-12 md:grid-cols-2 md:gap-x-16">
        {PAIN.map((p) => (
          <div key={p.t}>
            <p className="text-[17px] leading-snug font-bold text-fg">{p.t}</p>
            <p className="mt-3 text-[15px] leading-[1.75] text-muted">{p.b}</p>
            <a href={p.to} className="mt-3 inline-block text-[13px] text-tide hover:underline">
              {p.toLabel} ↓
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
 */
const FLOW = [
  {
    n: "01",
    t: "대금 예치",
    adv: null,
    inf: "대금이 보관돼 있어 미정산 리스크가 없습니다",
  },
  {
    n: "02",
    t: "퀄리티 사전 검사",
    adv: "필수 문구 누락·금지어를 기계가 잡아냅니다",
    inf: null,
  },
  {
    n: "03",
    t: "광고주 승인",
    adv: "게시 전에 초안을 직접 승인하거나 거부합니다 (선택)",
    inf: "승인 후 광고주의 변심으로 정산 거부가 불가능합니다",
    key: true,
  },
  {
    n: "04",
    t: "퀄리티 사후 검수",
    adv: "승인본과 다르면 대금이 지급되지 않습니다",
    inf: null,
  },
  {
    n: "05",
    t: "자동 정산",
    adv: null,
    inf: "광고주의 자금 집행을 기다리지 않고 지갑으로 들어옵니다",
  },
];

function Steps() {
  return (
    <Section id="how">
      <Label>진행 방식</Label>
      <H2>광고주는 퀄리티를, 크리에이터는 정산을 보장받아요</H2>
      <Lead>
        프로세스 전 단계에 걸쳐 광고주의 위험과 크리에이터의 미지급 불안을 동시에 제거합니다.
      </Lead>

      {/* 데스크톱 — 위 보장 · 단계 · 아래 보장 세 줄로 덱 배치를 그대로 쓴다 */}
      <div className="mt-16 hidden grid-cols-[96px_repeat(5,minmax(0,1fr))] gap-x-3 gap-y-4 md:grid">
        <p className="self-end pb-1 text-[12px] leading-snug text-dim">
          광고주가
          <br />
          받는 보장
        </p>
        {FLOW.map((f) => (
          <div key={`a${f.n}`} className="self-end">
            {f.adv ? (
              <p className="rounded-xl border border-line bg-surface p-4 text-[12.5px] leading-[1.6] text-muted">
                {f.adv}
              </p>
            ) : null}
          </div>
        ))}

        <div />
        {FLOW.map((f) => (
          <div
            key={`s${f.n}`}
            className={cx(
              "rounded-xl border p-4 text-center",
              f.key ? "border-fg bg-fg" : "border-line bg-surface",
            )}
          >
            <div className={cx("tnum text-[11px]", f.key ? "text-ink/60" : "text-dim")}>{f.n}</div>
            <div
              className={cx(
                "mt-1 text-[14px] leading-snug font-bold",
                f.key ? "text-ink" : "text-fg",
              )}
            >
              {f.t}
            </div>
          </div>
        ))}

        <p className="pt-1 text-[12px] leading-snug text-dim">
          크리에이터가
          <br />
          받는 보장
        </p>
        {FLOW.map((f) => (
          <div key={`i${f.n}`}>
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
        {FLOW.map((f) => (
          <div
            key={f.n}
            className={cx(
              "rounded-2xl border p-5",
              f.key ? "border-fg/30 bg-surface" : "border-line bg-surface",
            )}
          >
            <div className="flex items-baseline gap-2">
              <span className="tnum text-[11px] text-dim">{f.n}</span>
              <span className="text-[15px] font-bold text-fg">{f.t}</span>
            </div>
            {f.adv ? (
              <p className="mt-3 text-[13px] leading-[1.7] text-muted">
                <span className="text-dim">광고주 </span>
                {f.adv}
              </p>
            ) : null}
            {f.inf ? (
              <p className="mt-2 text-[13px] leading-[1.7] text-muted">
                <span className="text-dim">크리에이터 </span>
                {f.inf}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      <p className="mt-14 max-w-3xl text-[15px] leading-[1.75] text-muted">
        선호에 따라 크리에이터가 콘텐츠를 게시하기 전 콘텐츠를 리뷰하고 승인하는 도구가 있어요
      </p>
    </Section>
  );
}

/* ──────────────────────────── 조건과 지급 ──────────────────────────── */

/**
 * 조건을 그냥 나열하면 광고주가 자기 캠페인을 떠올리지 못한다. 목적별로 묶으면
 * "우리는 전환 쪽이네" 하고 바로 고른다.
 */
const TERM_GROUPS: {label: string; kinds: readonly string[]}[] = [
  {label: "콘텐츠 · 인지도", kinds: ["post", "retention", "engagement", "follower"]},
  {label: "전환 · 매출", kinds: ["conversion", "install", "visitors"]},
  {label: "온체인", kinds: ["referral", "tvl", "volume"]},
];

function TermModel() {
  return (
    <Section id="model">
      <Label>조건과 지급</Label>
      <H2>
        원하는 성과 지표를 설정하면
        <br />
        자동으로 평가하고 정산돼요.
      </H2>
      <Lead>
        크리에이터가 조건을 달성했는지 자동으로 추적하고, 설정된 조건당 단가, 예산만큼 정산돼요.
      </Lead>

      {/* min() 표기는 개발자 문법이라 광고주가 멈춘다. 같은 계산을 말로 편다 */}
      <div className="mt-14 overflow-x-auto">
        <code className="font-mono text-[16px] whitespace-nowrap text-fg md:text-[24px]">
          정산액 = <span className="text-tide">확인된 수량</span>
          <span className="text-dim"> (예산 상한 내) </span>× <span className="text-tide">건당 단가</span>
        </code>
      </div>
      <p className="tnum mt-4 text-[14px] text-dim">
        건당 12,000원 × 확인된 구매 전환 30건 = 360,000원
      </p>

      <p className="mt-14 text-[13px] font-semibold tracking-wide text-dim">걸 수 있는 조건</p>
      <div className="mt-6 grid gap-8 sm:grid-cols-3">
        {TERM_GROUPS.map((g) => (
          <div key={g.label}>
            <p className="text-[13px] font-semibold text-fg">{g.label}</p>
            <ul className="mt-3 space-y-2">
              {TERM_PRESETS.filter((p) => g.kinds.includes(p.kind)).map((p) => (
                <li key={p.kind} className="flex items-baseline gap-2 text-[15px] text-muted">
                  {p.label}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-14 max-w-2xl border-t border-line-soft pt-10 text-[15px] leading-[1.75] text-muted">
        <strong className="text-fg">조작할 수 없는 데이터만 정산 기준으로 씁니다.</strong>
      </p>

      {CHAIN_ENABLED ? (
        <p className="mt-10 max-w-2xl text-[14px] leading-[1.8] text-dim">
          예치한 대금은 이 컨트랙트에 들어갑니다. 저희 계좌를 거치지 않고, 잔액과 지급 기록을 누구나 직접
          확인하실 수 있습니다.{" "}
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
  return (
    <Section id="review">
      <Label>사전 검수</Label>
      <H2>크리에이터도, 광고주도 콘텐츠 퀄리티로 스트레스 받지 않아도 돼요</H2>
      <Lead>
        캠페인에 설정하면 크리에이터가 콘텐츠를 올리기 전 AI가 검수합니다. 퀄리티에 미달된 콘텐츠에는
        정산이 되지 않아요.
      </Lead>

      <BriefChecker variant="brand" />

      <div className="mt-14 grid max-w-3xl gap-10 border-t border-line-soft pt-10 md:grid-cols-2">
        <div>
          <p className="text-[16px] leading-snug font-bold text-fg">검토 시간이 줄어듭니다</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            광고 표기 누락, 할인코드 위치, 금지 표현은 기계가 걸러냅니다. 사람은 톤만 보시면 됩니다. 같은
            피드백을 열 명에게 반복하지 않으셔도 됩니다.
          </p>
        </div>
        <div>
          <p className="text-[16px] leading-snug font-bold text-fg">분쟁이 게시 전으로 당겨집니다</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            게시 후 수정 요청은 비용이 큽니다. 이미 노출됐고, 상대는 일을 마쳤습니다. 판단을 앞으로 옮기면
            그 비용이 사라집니다.
          </p>
        </div>
      </div>
    </Section>
  );
}

/* ──────────────────────────── 증빙 · 세금 ──────────────────────────── */

const SCATTERED = [
  {what: "메신저 대화 캡처", how: "12장"},
  {what: "해외 송금 거래 내역", how: "pdf"},
  {what: "조회수 스크린샷", how: "폴더"},
  {what: "인보이스 사진", how: "jpg"},
  {what: "송금 확인증", how: "png"},
  {what: "계약 메일 스레드", how: "—"},
];

const PACKAGED = [
  {k: "건수", v: "캠페인 12건 · 크리에이터 37명"},
  {k: "성과 근거", v: "판정 원본과 해시를 대조하는 링크"},
  {k: "지급 기록", v: "트랜잭션 해시 · 시각 · 주소"},
  {k: "위변조", v: "시각이 찍히고 바꿀 수 없습니다"},
];

const DOMESTIC = [
  {n: "01", t: "KYC 통과", b: "사업자 확인을 통과한 크리에이터만 캠페인에 참여합니다"},
  {n: "02", t: "세금계산서 발행 확인", b: "크리에이터가 발행하면 홈택스 매입 내역에서 자동으로 확인합니다"},
  {n: "03", t: "대금 정산", b: "확인되면 컨트랙트가 지급합니다. 사람이 승인하지 않습니다"},
];

function Proof() {
  return (
    <Section id="proof">
      <Label>증빙 · 세금</Label>
      <H2>정산 증빙은 클릭 한 번으로 받으실 수 있어요.</H2>
      <Lead>
        해외 크리에이터와의 거래는 내역 파일 하나로 끝나고, 국내 크리에이터와의 거래는 세금계산서 수취까지
        확인합니다.
      </Lead>

      {/* 흩어진 것과 파일 하나를 나란히 두는 게 이 섹션의 논지다.
          lg 에서만 나누면 노트북 폭에서 위아래로 늘어져 대비가 사라진다 */}
      <div className="mt-12 grid items-start gap-6 md:grid-cols-2">
        <div className="card p-7">
          <p className="text-[13px] font-semibold tracking-wide text-dim">
            지금 · 담당자가 캠페인마다 모읍니다
          </p>
          <ul className="mt-4">
            {SCATTERED.map((s) => (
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
          <p className="text-[13px] font-semibold tracking-wide text-tide">NARU · 파일 하나로 나옵니다</p>
          <p className="mt-4 font-mono text-[14px] text-fg">2026_캠페인_거래명세.csv</p>
          <p className="mt-1 font-mono text-[11px] text-dim">sha256 3f9a71c4 … c21b</p>
          <dl className="mt-4 space-y-1.5">
            {PACKAGED.map((row) => (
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
        <p className="text-[16px] leading-snug font-bold text-fg">
          국내 거래는 세금계산서를 받아야 대금이 지급됩니다
        </p>
        <div className="mt-6 grid gap-8 md:grid-cols-3">
          {DOMESTIC.map((d) => (
            <div key={d.n}>
              <p className="font-mono text-[13px] font-bold text-tide">{d.n}</p>
              <p className="mt-2 text-[15px] leading-snug font-semibold text-fg">{d.t}</p>
              <p className="mt-2 text-[14px] leading-[1.75] text-muted">{d.b}</p>
            </div>
          ))}
        </div>
        <p className="mt-10 max-w-2xl text-[14px] leading-[1.8] text-dim">
          인적사항은 단방향 해시로만 대조하고 원문은 보관하지 않습니다. 세법상 무엇에 해당하는지는 광고주와
          세무 대리인이 판단합니다. <strong className="text-lantern">저희가 세무 서류를 발행하지는
          않습니다.</strong>
        </p>
      </div>
    </Section>
  );
}

/* ──────────────────────── 해외 크리에이터 대금 ──────────────────────── */

/**
 * $30 한 건 기준 비용 분해 (PLANNING.md §1.3):
 * PayPal 국제 4.49%($1.35) + 고정 $0.49 + 크로스보더 1.5%($0.45) + 환전 3.5%($1.05) = $3.34.
 * 광고주가 직접 계산해 볼 수 있는 숫자라 산식을 그대로 편다.
 */
const REMIT = [
  {k: "결제 수수료 4.49%", v: "$1.35"},
  {k: "건당 고정비", v: "$0.49"},
  {k: "크로스보더 1.5%", v: "$0.45"},
  {k: "환전 스프레드 3.5%", v: "$1.05"},
];

function CrossBorder() {
  return (
    <Section id="cross">
      <Label>해외 크리에이터</Label>
      <H2>보내는 데만 며칠, 문제가 생기면 방법이 없습니다.</H2>
      <Lead>해외 크리에이터와 처음 일해 보시면 대부분 여기서 막히십니다.</Lead>

      {/* 지금과 NARU를 카드로 갈라 둔다. 한 판에 이어 두면 어디까지가 현행인지 안 보인다 */}
      <div className="mt-12 grid items-start gap-6 md:grid-cols-2">
        <div className="card p-7">
          <p className="text-[13px] font-semibold tracking-wide text-dim">지금</p>

          <p className="mt-5 text-[16px] leading-snug font-bold text-fg">
            계정을 만들고, 본인 확인을 하고, 며칠을 기다립니다
          </p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            $30 한 건을 보내면 <strong className="text-alert">$3.34가 수수료로 빠집니다</strong>. 건당
            금액이 작을수록 비율이 커지니, 마이크로 인플루언서에게 쓸수록 손해가 커집니다.
          </p>
          <p className="mt-3 text-[12px] leading-[1.7] text-dim">
            {REMIT.map((r) => `${r.k} ${r.v}`).join(" · ")}
          </p>

          <p className="mt-7 border-t border-line-soft pt-6 text-[16px] leading-snug font-bold text-fg">
            문제가 생기면 준거법부터 다툽니다
          </p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            이겨도 비용이 정산금보다 커서 실제로는 아무도 소송하지 않습니다. 결국 받은 만큼만 인정하고
            넘어가게 됩니다.
          </p>
        </div>

        <div className="card p-7">
          <p className="text-[13px] font-semibold tracking-wide text-tide">NARU</p>

          <p className="mt-5 text-[16px] leading-snug font-bold text-fg">지갑 주소만 받으시면 됩니다</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            계정을 만들거나 본인 확인을 거치는 절차가 없습니다. 크리에이터는 이메일 한 줄로 시작합니다.
          </p>

          <p className="mt-7 border-t border-line-soft pt-6 text-[16px] leading-snug font-bold text-fg">
            조건이 확인되면 그 자리에서 들어갑니다
          </p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            상대가 서울에 있든 상파울루에 있든 절차가 같습니다. 영업일을 기다리지 않으셔도 됩니다.
          </p>

          <p className="mt-7 border-t border-line-soft pt-6 text-[16px] leading-snug font-bold text-fg">
            달성되지 않으면 대금이 돌아옵니다
          </p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            대금이 이미 컨트랙트에 있으니 상대에게 독촉받을 일도, 상대와 다투실 일도 없습니다.
          </p>
        </div>
      </div>

      <p className="mt-14 text-[12px] text-dim">
        PayPal 국제 결제 고시 요율 · 환전 스프레드 중간값 기준 계산
      </p>
    </Section>
  );
}

/* ─────────────────────────────── 수수료 ─────────────────────────────── */

function Fees() {
  return (
    <Section id="pricing">
      <Label>수수료</Label>
      <H2>지급된 대금에만 붙습니다.</H2>
      <Lead>
        달성되지 않아 돌려받으신 금액에는 수수료가 없습니다. 크리에이터는 언제나 0원입니다.
      </Lead>

      <Pricing />
    </Section>
  );
}

/* ─────────────────────────────── 팀 ─────────────────────────────── */

/** YOLO 에이전시가 집행해온 캠페인. 피치덱 `19 — 실행` 장과 같은 목록이다 */
const YOLO = [
  "마데카솔 × 태연",
  "K2 × 이채민",
  "LG전자 × 신예은",
  "아이더 × 장원영",
  "다이나핏 × 민호",
  "노르디스크 × 카리나",
  "와이드앵글 × 권은비",
  "센시아 × 강지영",
  "마이핏 × 신혜선",
  "오프뷰티 × 신예은",
];

function Team() {
  return (
    <Section id="team">
      <Label>만드는 사람</Label>
      <H2>광고를 집행해 본 사람들이 만듭니다.</H2>
      <Lead>
        캠페인 조건을 어떻게 설계하고 무엇을 검수하는지는 지어낸 게 아니라 집행하면서 배운 것입니다.
      </Lead>

      <div className="mt-16 grid gap-12 sm:grid-cols-2 lg:gap-20">
        <div>
          <p className="text-[18px] font-bold text-fg">YOLO Agency</p>
          <p className="mt-3 text-[15px] leading-[1.75] text-muted">
            파트너 광고 에이전시입니다. 수백억 규모의 광고를 집행해 왔고, 아래 캠페인이 그 결과입니다.
          </p>
        </div>
        <div>
          <p className="text-[18px] font-bold text-fg">BitBake</p>
          <p className="mt-3 text-[15px] leading-[1.75] text-muted">
            애드네트워크 7개를 운영합니다. 설치·구매 어트리뷰션과 성과 정산을 8년 동안 직접 다뤄
            왔습니다.
          </p>
        </div>
      </div>

      <div className="mt-14 flex flex-wrap gap-x-3 gap-y-2.5">
        {YOLO.map((c) => (
          <span key={c} className="pill-row px-4 py-2 text-[13px] text-muted">
            {c}
          </span>
        ))}
      </div>
    </Section>
  );
}

/* ─────────────────────────── FAQ · 최종 CTA ─────────────────────────── */

function Questions() {
  return (
    <Section id="faq">
      <Label>자주 묻는 질문</Label>
      <H2>먼저 확인하고 싶으신 것들을 모았습니다.</H2>
      <Faq />
    </Section>
  );
}

function FinalCta() {
  return (
    <Section id="start">
      <div className="grid gap-16 lg:grid-cols-[1fr_380px] lg:gap-20">
        <div>
          <H2>
            브랜드에 맞는 조건부터
            <br />
            <span className="text-tide">같이 잡아 드립니다.</span>
          </H2>

          <ul className="mt-12 space-y-6">
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">달성하지 못한 몫은 돌아옵니다.</strong> 예치한 그대로 환불됩니다.
            </li>
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">증빙이 자동으로 쌓입니다.</strong> 거래·성과·지급 기록을 한 번에
              내려받으실 수 있습니다.
            </li>
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">연동 작업이 없습니다.</strong> 할인코드와 링크로 시작하시면 됩니다.
            </li>
          </ul>

          <div className="mt-12 flex flex-wrap gap-3">
            <Link href="/signup">
              <Button size="lg">캠페인 만들기</Button>
            </Link>
            <Link href="/demo">
              <Button size="lg" variant="outline">
                둘러보기
              </Button>
            </Link>
          </div>
        </div>

        <LeadForm defaultRole="brand" />
      </div>
    </Section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line-soft">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-8 gap-y-4 px-6 py-12">
        <Logo />
        <div className="ml-auto flex gap-6 text-[13px]">
          <Link href="/" className="text-muted hover:text-tide">
            캠페인
          </Link>
          <Link href="/influencer" className="text-muted hover:text-tide">
            크리에이터
          </Link>
          <a
            href={GIWA_SEPOLIA.explorer}
            target="_blank"
            rel="noreferrer"
            className="text-muted hover:text-tide"
          >
            Explorer ↗
          </a>
        </div>
      </div>
    </footer>
  );
}

export default function BrandLanding() {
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
      <Footer />
    </>
  );
}
