import Link from "next/link";
import Header, {Logo} from "@/components/Header";
import Faq from "@/components/landing/Faq";
import HowItWorks from "@/components/landing/HowItWorks";
import LeadForm from "@/components/landing/LeadForm";
import BriefChecker from "@/components/landing/BriefChecker";
import Pricing from "@/components/landing/Pricing";
import {Button, Tag, cx} from "@/components/ui";
import {DOJANG_SCROLL_ADDRESS, EAS_ADDRESS, GIWA_SEPOLIA, shortHash} from "@/lib/chain";
import {TERM_PRESETS} from "@/lib/demo/seed";

/**
 * 광고주 랜딩 — 대금을 내는 쪽 관점.
 *
 * 인플루언서 랜딩(/influencer)은 "돈을 받게 만든다"를 말하고,
 * 여기는 "확인된 것에만 지불하게 만든다"를 말한다. 같은 컨트랙트의 다른 면이다.
 * 시장·비용·팀처럼 검토자가 필요한 근거도 이 페이지가 담는다.
 *
 * 순서는 피치덱과 같다 — 문제 → 진행 방식 → 검수 → 지급 구조 → 증빙 →
 * 크로스보더 → 수수료 → 시장 → 포지셔닝 → 스택 → 팀 → 질문 → 시작.
 *
 * 숫자는 덱과 같은 것만 쓴다. `DECK.md`에서 출처가 SEO 콘텐츠 사이트로 판정돼
 * 강등된 값($48억 · $128,000 · 81% · 33% · 12.4% · $214,000)은 여기에도 쓰지 않는다.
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

/** 출처는 숫자 밑에 붙여 둔다. 검토자가 물어보기 전에 먼저 밝힌다 */
function Source({children}: {children: React.ReactNode}) {
  return <p className="mt-10 text-[12px] text-dim">{children}</p>;
}

/* ─────────────────────────────── 히어로 ─────────────────────────────── */

function Hero() {
  return (
    <div className="tide-bg relative overflow-hidden">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-5xl px-6 pt-20 pb-20 md:pt-28 md:pb-28">
        <div className="flex flex-wrap items-center gap-2">
          <Tag tone="chain">광고주</Tag>
          <Tag tone="neutral">GIWA GASOK 2차 지원</Tag>
        </div>

        <h1 className="display mt-8 max-w-3xl text-[40px] text-fg md:text-[64px]">
          퀄리티가 담보된
          <br />
          결과에만 지불합니다.
        </h1>

        <p className="mt-7 max-w-2xl text-[17px] leading-[1.6] text-muted md:text-[21px]">
          예산을 컨트랙트에 예치하면 캠페인이 열립니다. 조건이 확인되면 컨트랙트가 지급하고, 달성하지 못한
          몫은 그대로 돌아옵니다.
        </p>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/signup">
            <Button size="lg">캠페인 만들기</Button>
          </Link>
          <Link href="/demo">
            <Button size="lg" variant="outline">
              둘러보기
            </Button>
          </Link>
        </div>

        <div className="mt-14 grid max-w-3xl gap-6 sm:grid-cols-3">
          {[
            {k: "수수료", v: "1.5~2.5%", s: "실제로 지급된 금액에만 붙습니다"},
            {k: "정산까지", v: "즉시", s: "조건이 확인되면 바로 나갑니다"},
            {k: "미달성분", v: "환불", s: "예치한 그대로 돌아옵니다"},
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
 * 인플루언서 쪽 숫자로 광고주의 문제를 설명한다.
 * 광고주가 겪는 사기 통계(81% · 33%)는 1차 출처가 없어 덱에서 강등됐다.
 * 살아남은 87 · 56 · 74만 쓰고, 광고주 손해는 그 결과로 잇는다.
 */
const PAIN = [
  {v: "87%", label: "지연 지급·금액 오류·미지급 중 하나를 겪었다"},
  {v: "56%", label: "지연 지급을 겪었다"},
  {v: "74%", label: "제대로 대우받지 못해 광고주와 거래를 끊었다"},
];

function Problem() {
  return (
    <Section id="problem">
      <Label>문제</Label>
      <H2>인플루언서 마케팅은 불안정한 신뢰 위에서 이뤄지고 있습니다.</H2>
      <Lead>계약은 대부분 DM으로 오가고, 이행은 서로의 선의에 맡겨집니다.</Lead>

      <div className="mt-16 grid gap-12 sm:grid-cols-3">
        {PAIN.map((p) => (
          <div key={p.v}>
            <div className="tnum display text-[34px] text-fg md:text-[44px]">{p.v}</div>
            <p className="mt-4 text-[15px] leading-snug text-muted">{p.label}</p>
          </div>
        ))}
      </div>
      <Source>인플루언서 설문 · Business Insider · Tipalti</Source>

      <div className="mt-16 grid max-w-4xl gap-10 border-t border-line-soft pt-10 md:grid-cols-[1fr_260px] md:gap-16">
        <div>
          <p className="text-[16px] leading-snug font-bold text-fg">
            그래서 광고주가 성과형으로 계약하기 어려워집니다
          </p>
          <p className="mt-3 text-[15px] leading-[1.75] text-muted">
            성과 데이터는 광고주만 볼 수 있습니다. 전환을 줄여서 보고해도 인플루언서는 확인할 방법이
            없습니다. 그래서 성과형 계약을 피하고, 광고주는 다시 팔로워 수를 기준으로 집행하게 됩니다.
          </p>
        </div>
        <div className="md:text-right">
          <div className="tnum display text-[34px] text-fg md:text-[44px]">25%</div>
          <p className="mt-3 text-[14px] leading-snug text-muted">매출을 성과 지표로 삼은 캠페인</p>
          <p className="mt-1.5 text-[12px] text-dim">같은 조사에서 브랜드 인지도는 89%였습니다</p>
        </div>
      </div>
    </Section>
  );
}

/* ────────────────────────────── 진행 방식 ────────────────────────────── */

function Steps() {
  return (
    <Section id="how">
      <Label>진행 방식</Label>
      <H2>예치부터 정산까지 세 단계로 진행됩니다.</H2>
      <Lead>같은 세 단계가 광고주와 인플루언서에게 어떻게 보이는지 나란히 놓았습니다.</Lead>

      <HowItWorks />
    </Section>
  );
}

/* ──────────────────────────── 사전 검수 ──────────────────────────── */

/**
 * 같은 검수 기능을 지급자 관점에서 다시 말한다.
 * 인플루언서에게는 "만들고도 못 받는 일이 없다"이고,
 * 광고주에게는 "올라간 뒤에 고쳐달라고 할 일이 없다"이다.
 */
function Review() {
  return (
    <Section id="review">
      <Label>사전 검수</Label>
      <H2>올라간 뒤에 고쳐달라고 하지 않으셔도 됩니다.</H2>
      <Lead>
        담당자 한 명이 인플루언서 여러 명의 원고를 다 보고 다 답해야 합니다. 그래서 검수를 포기하고 그대로
        내보내거나, 수정 요청을 주고받다 일정이 밀립니다.
      </Lead>

      <BriefChecker variant="brand" />

      <div className="mt-14 grid max-w-4xl gap-10 border-t border-line-soft pt-10 md:grid-cols-3">
        <div>
          <p className="text-[16px] leading-snug font-bold text-fg">검토 시간이 줄어듭니다</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            광고 표기 누락, 할인코드 위치, 금지 표현은 기계가 걸러냅니다. 사람은 톤만 봅니다. 같은 피드백을
            열 명에게 반복하지 않으셔도 됩니다.
          </p>
        </div>
        <div>
          <p className="text-[16px] leading-snug font-bold text-fg">분쟁이 게시 전으로 당겨집니다</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            게시 후 수정 요청은 비용이 큽니다. 이미 노출됐고, 상대는 이미 일했습니다. 판단을 앞으로 옮기면
            그 비용이 사라집니다.
          </p>
        </div>
        <div>
          <p className="text-[16px] leading-snug font-bold text-fg">승인이 지급 조건에 묶입니다</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            승인한 원고와 요구사항이 같은 해시로 묶입니다. 다른 원고로 바꿔치기한 뒤 지급을 요구할 수
            없습니다.
          </p>
          <p className="mt-2.5 font-mono text-[12px] text-dim">CampaignEscrow.sol · BriefMismatch()</p>
        </div>
      </div>

      <p className="mt-10 max-w-2xl text-[15px] leading-[1.75] text-muted">
        광고주가 직접 판단하는 자리는 <strong className="text-fg">게시 전 승인 한 번</strong>입니다. 승인한
        뒤에는 마음이 바뀌어도 지급을 막을 수 없고, 승인본과 다르게 올라가면 대금이 나가지 않습니다.
      </p>
    </Section>
  );
}

/* ──────────────────────────── 지급 구조 ──────────────────────────── */

function TermModel() {
  return (
    <Section id="model">
      <Label>지급 구조</Label>
      <H2>모든 캠페인이 하나의 식으로 계산됩니다.</H2>
      <Lead>조건을 채웠는지는 어테스터가 판정하고, 금액은 컨트랙트가 계산합니다.</Lead>

      <div className="mt-14 overflow-x-auto">
        <code className="font-mono text-[16px] whitespace-nowrap text-fg md:text-[24px]">
          지급액 = <span className="text-tide">min</span>(검증된 units, 잔여 상한) ×{" "}
          <span className="text-tide">unitPrice</span>
        </code>
      </div>

      <p className="mt-14 max-w-2xl text-[15px] leading-[1.75] text-muted">
        조건 하나하나에 예산이 따로 잠깁니다. 게시가 확인되면 게시 몫이 나가고, 구매 전환이 확인되면 전환
        몫이 나갑니다. 30일 유지처럼 달성하지 못한 조건의 몫은 광고주에게 돌아옵니다.
      </p>

      <p className="mt-10 max-w-2xl text-[15px] leading-[1.75] text-muted">
        조건 유형을 늘리는 데 컨트랙트를 다시 배포할 필요가 없습니다. EAS 스키마만 등록하면 됩니다.
      </p>

      <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3">
        {TERM_PRESETS.map((p) => (
          <span key={p.kind} className="text-[14px] text-muted">
            {p.label}
            <span className="ml-2 font-mono text-[11px] text-dim">{p.schema}</span>
          </span>
        ))}
      </div>

      <p className="mt-14 max-w-2xl border-t border-line-soft pt-10 text-[15px] leading-[1.75] text-muted">
        <strong className="text-fg">신뢰도가 낮은 소스에는 돈을 적게 겁니다.</strong> 공개 URL과 온체인
        데이터는 아무도 조작할 수 없으니 예산을 크게 걸고, 우리가 직접 운영하는 링크 서버의 클릭 수에는{" "}
        <strong className="text-alert">걸지 않습니다</strong>. 우리가 조작할 수 있기 때문입니다.
      </p>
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
  {k: "건수", v: "캠페인 12건 · 인플루언서 37명"},
  {k: "성과 근거", v: "판정 원본과 해시를 대조하는 링크"},
  {k: "지급 기록", v: "트랜잭션 해시 · 시각 · 주소"},
  {k: "위변조", v: "시각이 찍히고 바꿀 수 없습니다"},
];

const DOMESTIC = [
  {n: "01", t: "KYC 통과", b: "사업자 확인을 통과한 인플루언서만 캠페인에 참여합니다"},
  {n: "02", t: "세금계산서 발행 확인", b: "인플루언서가 발행하면 홈택스 매입 내역에서 자동으로 확인합니다"},
  {n: "03", t: "대금 정산", b: "확인되면 컨트랙트가 지급합니다. 사람이 승인하지 않습니다"},
];

function Proof() {
  return (
    <Section id="proof">
      <Label>증빙 · 세금</Label>
      <H2>정산 증빙은 클릭 한 번으로 받으실 수 있습니다.</H2>
      <Lead>
        해외 인플루언서와의 거래는 내역 파일 하나로 끝나고, 국내 인플루언서와의 거래는 세금계산서 수취까지
        확인합니다.
      </Lead>

      <div className="mt-16 grid gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <p className="text-[13px] font-semibold tracking-wide text-dim">
            지금 · 담당자가 캠페인마다 모읍니다
          </p>
          <ul className="mt-6 space-y-3">
            {SCATTERED.map((s) => (
              <li key={s.what} className="flex items-baseline gap-4 border-b border-line-soft pb-3">
                <span className="text-[15px] text-muted line-through decoration-line">{s.what}</span>
                <span className="ml-auto font-mono text-[12px] text-dim">{s.how}</span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-[13px] font-semibold tracking-wide text-tide">NARU · 파일 하나로 나옵니다</p>
          <p className="mt-6 font-mono text-[14px] text-fg">2026_캠페인_거래명세.csv</p>
          <p className="mt-1.5 font-mono text-[11px] text-dim">sha256 3f9a71c4 … c21b</p>
          <dl className="mt-6 space-y-2.5">
            {PACKAGED.map((row) => (
              <div key={row.k} className="pill-row flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-4">
                <dt className="text-[13px] text-dim">{row.k}</dt>
                <dd className="ml-auto text-[14px] text-fg">{row.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="mt-16 border-t border-line-soft pt-10">
        <p className="text-[16px] leading-snug font-bold text-fg">
          국내 거래는 세금계산서가 발행되어야 대금이 나갑니다
        </p>
        <div className="mt-8 grid gap-10 md:grid-cols-3">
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

/* ──────────────────────────── 크로스보더 ──────────────────────────── */

/**
 * $30 한 건 기준 비용 분해 (PLANNING.md §1.3):
 * PayPal 국제 4.49%($1.35) + 고정 $0.49 + 크로스보더 1.5%($0.45) + 환전 3.5%($1.05) = $3.34.
 * 우리가 유일하게 계산해서 보여줄 수 있는 숫자라 산식을 그대로 편다.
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
      <Label>크로스보더</Label>
      <H2>소액 해외 정산은 소송으로도 송금으로도 풀리지 않습니다.</H2>
      <Lead>
        건당 금액이 작을수록 두 방법 모두 더 나빠집니다. 마이크로 인플루언서가 시장의 42.2%를 차지하는데,
        정작 이 구간이 가장 안 풀립니다.
      </Lead>

      <div className="mt-16 grid gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <p className="text-[13px] font-semibold tracking-wide text-dim">소송</p>
          <p className="mt-5 text-[19px] leading-snug font-bold text-fg">
            분쟁 해결 비용이 정산 대금보다 큽니다
          </p>
          <p className="mt-3 text-[15px] leading-[1.75] text-muted">
            국경을 넘으면 준거법과 관할권부터 다툽니다. 이겨도 비용이 정산금보다 커서 실제로는 아무도
            소송하지 않습니다.
          </p>
          <p className="tnum display mt-8 text-[34px] text-fg md:text-[44px]">—</p>
          <p className="mt-2 text-[13px] text-dim">회수 가능액</p>
        </div>

        <div>
          <p className="text-[13px] font-semibold tracking-wide text-dim">송금</p>
          <p className="mt-5 text-[19px] leading-snug font-bold text-fg">
            보낸 돈의 상당수가 수수료로 빠집니다
          </p>
          <dl className="mt-5 space-y-2">
            {REMIT.map((r) => (
              <div key={r.k} className="flex items-baseline gap-4 border-b border-line-soft pb-2">
                <dt className="text-[14px] text-muted">{r.k}</dt>
                <dd className="tnum ml-auto text-[14px] text-fg">{r.v}</dd>
              </div>
            ))}
          </dl>
          <p className="tnum display mt-8 text-[34px] text-alert md:text-[44px]">11.1%</p>
          <p className="mt-2 text-[13px] text-dim">$30 한 건을 보낼 때 총비용 $3.34</p>
        </div>
      </div>

      <Source>PayPal 국제 결제 고시 요율 · 환전 스프레드 중간값 기준 계산</Source>
    </Section>
  );
}

/* ─────────────────────────────── 수수료 ─────────────────────────────── */

function Fees() {
  return (
    <Section id="pricing">
      <Label>수수료</Label>
      <H2>성사된 거래에서만 받습니다.</H2>
      <Lead>
        달성하지 못해 환불된 금액에는 수수료가 붙지 않습니다. 인플루언서는 언제나 0원입니다.
      </Lead>

      <Pricing />
    </Section>
  );
}

/* ────────────────────────── 시장 · 왜 지금인가 ────────────────────────── */

const AXES = [
  {
    axis: "수요",
    v: "45.5%",
    t: "미국 인플루언서 지출 중 마이크로·나노 비중",
    b: "건당 $150~500짜리 소액 거래가 절반을 차지합니다. 계약서와 국제 송금으로는 정산이 되지 않던 구간입니다.",
    src: "Influencer Marketing Hub · Gigapay (2026)",
  },
  {
    axis: "수단",
    v: "$7.2조",
    t: "스테이블코인 월 온체인 결제량 (2026-02)",
    b: "미국 ACH 결제망 $6.8조를 처음 넘었습니다. 소액을 국경 없이 즉시 보낼 수단이 이제 생겼습니다.",
    src: "Forbes · Artemis (2026-04)",
  },
  {
    axis: "제도",
    v: "2026 하반기",
    t: "디지털자산기본법 입법 · GIWA 메인넷 출범",
    b: "원화 스테이블코인의 제도화와 이를 받칠 체인이 같이 열립니다.",
    src: "입법 추진 일정 기준",
  },
];

const FUNNEL = [
  {k: "TAM", ratio: "100%", v: "$405억", t: "글로벌 인플루언서 마케팅 (2026)", src: "Mordor Intelligence"},
  {k: "SAM", ratio: "4.9%", v: "$20억", t: "크립토·Web3 프로젝트의 KOL 마케팅 예산", src: "추정치"},
  {k: "SOM", ratio: "0.5%", v: "$2,400만", t: "GIWA 및 국내 생태계 · 1차 목표", src: "추정치"},
];

function Market() {
  return (
    <Section id="market">
      <Label>왜 지금인가</Label>
      <H2>수요와 수단과 제도가 2026년에 같이 열렸습니다.</H2>
      <Lead>셋 중 하나만 없어도 되지 않던 사업입니다.</Lead>

      <div className="mt-16 grid gap-12 md:grid-cols-3">
        {AXES.map((a) => (
          <div key={a.axis}>
            <p className="text-[12px] font-semibold tracking-wide text-tide">{a.axis}</p>
            <div className="tnum display mt-4 text-[30px] text-fg md:text-[38px]">{a.v}</div>
            <p className="mt-4 text-[15px] leading-snug font-medium text-fg">{a.t}</p>
            <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">{a.b}</p>
            <p className="mt-3 text-[11px] text-dim">{a.src}</p>
          </div>
        ))}
      </div>

      <div className="mt-20 border-t border-line-soft pt-10">
        <p className="text-[16px] leading-snug font-bold text-fg">
          $2,400만짜리 국내 시장부터 세고, $405억 글로벌 시장으로 넓힙니다
        </p>
        <dl className="mt-8 max-w-3xl space-y-2.5">
          {FUNNEL.map((f) => (
            <div key={f.k} className="pill-row flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-4">
              <dt className="font-mono text-[13px] font-bold text-tide">{f.k}</dt>
              <dd className="text-[14px] text-muted">{f.t}</dd>
              <dd className="tnum ml-auto text-[15px] font-semibold text-fg">{f.v}</dd>
              <dd className="w-full text-[12px] text-dim">
                TAM의 {f.ratio} · {f.src}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 max-w-2xl text-[14px] leading-[1.8] text-dim">
          <strong className="text-lantern">SAM과 SOM은 추정치입니다.</strong> 직거래 지출을 집계한 통계를
          찾지 못해 가정을 곱해서 냈습니다. 숫자를 단정하지 않고 가정을 드러냅니다. TAM은 Mordor
          Intelligence의 2026년 집계를 그대로 씁니다.
        </p>
        <p className="mt-6 max-w-2xl text-[14px] leading-[1.8] text-dim">
          국내 확장의 근거는 수출입니다. 중소기업 화장품 수출은 2026 상반기{" "}
          <strong className="text-fg">$50.7억, 전년 대비 +30.7%</strong>로 역대 최대입니다. 이 브랜드들은
          해외 인플루언서에게 대금을 보내야 하고, 그 순간 위의 크로스보더 문제를 그대로 만납니다.
        </p>
      </div>
    </Section>
  );
}

/* ────────────────────────── 포지셔닝 ────────────────────────── */

const NOT_BUILDING = [
  {t: "마켓플레이스", why: "거래는 이미 인스타·틱톡에서 일어납니다"},
  {t: "추적 인프라", why: "Shopify 할인코드로 이미 해결됩니다"},
  {t: "사기 탐지 엔진", why: "탐지와 우회가 계속 서로를 쫓아갑니다"},
];

function Scope() {
  return (
    <Section id="scope">
      <Label>포지셔닝</Label>
      <H2>성과를 추적하는 도구는 만들지 않습니다.</H2>
      <Lead>이미 있는 데이터 위에서, 돈이 약속대로 나가게 만듭니다.</Lead>

      <div className="mt-16 grid gap-16 lg:grid-cols-2 lg:gap-20">
        <div>
          <p className="text-[13px] font-semibold tracking-wide text-dim">만들지 않는 것</p>
          <ul className="mt-6 space-y-5">
            {NOT_BUILDING.map((s) => (
              <li key={s.t}>
                <p className="text-[16px] font-semibold text-muted line-through decoration-line">{s.t}</p>
                <p className="mt-1 text-[14px] text-dim">{s.why}</p>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-[13px] font-semibold tracking-wide text-tide">만드는 것</p>
          <ul className="mt-6 space-y-8">
            <li>
              <p className="text-[19px] font-bold text-fg">돈을 먼저 잠급니다</p>
              <p className="mt-2 text-[15px] leading-[1.75] text-muted">
                Deel과 Stripe는 보내라고 하면 보내 줍니다. Refersion은 커미션을 계산해 줍니다. 돈은
                여전히 광고주 지갑에 있습니다. 저희는 캠페인이 열리는 순간 돈을 컨트랙트로 옮깁니다.
              </p>
            </li>
            <li>
              <p className="text-[19px] font-bold text-fg">실적이 인플루언서에게 남습니다</p>
              <p className="mt-2 text-[15px] leading-[1.75] text-muted">
                쿠팡파트너스는 계정이 정지되면 실적도 같이 사라집니다. 여기 쌓인 기록은 저희가 문을 닫아도
                인플루언서에게 남고, 다음 광고주에게 그대로 보여줄 수 있습니다.
              </p>
            </li>
          </ul>
        </div>
      </div>
    </Section>
  );
}

/* ──────────────────────────── 월렛 · 스택 ──────────────────────────── */

const STACK = [
  {k: "체인", v: `${GIWA_SEPOLIA.name} · ${GIWA_SEPOLIA.id}`},
  {k: "EAS", v: shortHash(EAS_ADDRESS, 10, 6), note: "OP Stack predeploy"},
  {k: "Dojang", v: shortHash(DOJANG_SCROLL_ADDRESS, 10, 6), note: "업비트 신원 확인 기록"},
  {k: "컨트랙트", v: "CampaignEscrow.sol", note: "Foundry · 테스트 40개 통과"},
];

function Stack() {
  return (
    <Section id="stack">
      <Label>GIWA 위에서</Label>
      <H2>GIWA에 이미 있는 것 위에 올렸습니다.</H2>
      <Lead>
        광고주는 웹 대시보드에서 캠페인을 만들고, 인플루언서는 GIWA 월렛에서 대금을 받습니다. 무거운 화면과
        짧은 탭을 섞지 않았습니다.
      </Lead>

      <dl className="mt-14 max-w-2xl space-y-2.5">
        {STACK.map((row) => (
          <div key={row.k} className="pill-row flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-4">
            <dt className="text-[14px] text-muted">{row.k}</dt>
            <dd className="ml-auto font-mono text-[14px] font-medium text-fg">{row.v}</dd>
            {row.note ? <dd className="w-full text-[12px] text-dim">{row.note}</dd> : null}
          </div>
        ))}
      </dl>

      <p className="mt-12 max-w-2xl text-[14px] leading-[1.8] text-dim">
        EAS는 GIWA에 permissionless로 열려 있습니다. 스키마를 직접 등록해 검증했고, Dojang의 attesterId와
        Attestation 구조체 필드 순서가 실제와 일치하는 것을 fork 테스트로 확인했습니다.
      </p>
    </Section>
  );
}

/* ─────────────────────────────── 팀 ─────────────────────────────── */

const TEAM_NUMBERS = [
  {v: "7개", k: "리워드 앱에 붙여 운영한 애드네트워크"},
  {v: "200억 TVL+", k: "직접 운영한 DEX의 예치 자산"},
  {v: "8년", k: "블록체인 서비스를 만들어온 기간"},
];

const TEAM_AREAS = [
  {t: "결제 · 금융", b: "돈이 실제로 오가는 제품을 만들고 굴려봤습니다"},
  {t: "리워드 · 광고 정산", b: "애드네트워크를 붙이고 CPI·CPA 오퍼를 직접 정산했습니다"},
  {t: "온체인", b: "렌딩 · DEX · 브릿지 · 지갑 · 런치패드를 직접 배포했습니다"},
];

/** YOLO 에이전시가 집행해온 캠페인. 덱 `19 — 실행` 장과 같은 목록이다 */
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
      <Label>팀</Label>
      <H2>리워드앱부터 DeFi 인프라까지 직접 만들어온 팀입니다.</H2>
      <Lead>이력이 아니라 만들어서 굴려본 것으로 말합니다.</Lead>

      <div className="mt-16 grid gap-12 sm:grid-cols-3">
        {TEAM_NUMBERS.map((n) => (
          <div key={n.v}>
            <div className="tnum display text-[30px] text-fg md:text-[38px]">{n.v}</div>
            <p className="mt-4 text-[14px] leading-snug text-muted">{n.k}</p>
          </div>
        ))}
      </div>

      <div className="mt-16 grid gap-10 border-t border-line-soft pt-10 md:grid-cols-3">
        {TEAM_AREAS.map((a) => (
          <div key={a.t}>
            <p className="text-[16px] leading-snug font-bold text-fg">{a.t}</p>
            <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">{a.b}</p>
          </div>
        ))}
      </div>

      <div className="mt-20 border-t border-line-soft pt-10">
        <p className="text-[19px] leading-snug font-bold text-fg">
          수백억 규모의 광고를 집행한 에이전시와 함께합니다
        </p>
        <p className="mt-3 max-w-2xl text-[15px] leading-[1.75] text-muted">
          파트너인 YOLO 에이전시가 집행해온 캠페인입니다. 캠페인 조건을 어떻게 설계하고 무엇을 검수하는지는
          이 경험에서 가져왔고, 첫 광고 물량도 여기서 나옵니다. 영업으로 파일럿을 채우지 않습니다.
        </p>
        <div className="mt-8 flex flex-wrap gap-x-3 gap-y-2.5">
          {YOLO.map((c) => (
            <span key={c} className="pill-row px-4 py-2 text-[13px] text-muted">
              {c}
            </span>
          ))}
        </div>
      </div>

      <p className="mt-16 max-w-2xl border-t border-line-soft pt-10 text-[14px] leading-[1.8] text-dim">
        <strong className="text-lantern">자기 앱에만 쓰면 도그푸딩입니다.</strong> 외부 고객이 최소 1곳은
        있어야 KPI가 설득력을 갖습니다. 숨기지 않고 계획에 반영했습니다.
      </p>
    </Section>
  );
}

/* ─────────────────────────── FAQ · 최종 CTA ─────────────────────────── */

function Questions() {
  return (
    <Section id="faq">
      <Label>자주 묻는 질문</Label>
      <H2>불리한 질문도 그대로 답합니다.</H2>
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
            첫 캠페인은 무료입니다.
            <br />
            <span className="text-tide">파일럿으로 시작해 보세요.</span>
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
        <p className="text-[12px] text-dim">GIWA GASOK 2차 지원 · 2026-07</p>
        <div className="ml-auto flex gap-6 text-[13px]">
          <Link href="/" className="text-muted hover:text-tide">
            캠페인
          </Link>
          <Link href="/influencer" className="text-muted hover:text-tide">
            인플루언서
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
        <Review />
        <TermModel />
        <Proof />
        <CrossBorder />
        <Fees />
        <Market />
        <Scope />
        <Stack />
        <Team />
        <Questions />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
