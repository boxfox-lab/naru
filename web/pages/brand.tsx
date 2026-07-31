import Link from "next/link";
import Header, {Logo} from "@/components/Header";
import Faq from "@/components/landing/Faq";
import HowItWorks from "@/components/landing/HowItWorks";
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
 * 광고주가 실제로 겪는 것만 적는다. 각 항목은 아래 어느 장에서 답하는지가
 * 정해져 있다 — 답이 없는 문제를 늘어놓으면 그냥 하소연이 된다.
 */
const PAIN = [
  {
    t: "성과형으로 걸고 싶은데 인플루언서가 받지 않습니다",
    b: "전환 데이터는 광고주만 봅니다. 줄여서 보고해도 상대는 확인할 방법이 없습니다. 인플루언서 87%가 지연 지급·금액 오류·미지급 중 하나를 겪어 봤으니, 성과형 제안을 받으면 먼저 의심합니다.",
    to: "#model",
    toLabel: "조건과 지급 보기",
  },
  {
    t: "담당자 한 명이 원고를 전부 보고 전부 답합니다",
    b: "검수를 포기하고 그대로 내보내거나, 수정 요청을 주고받다 일정이 밀립니다. 이미 올라간 뒤에 고쳐 달라고 하면 상대는 이미 일한 뒤입니다.",
    to: "#review",
    toLabel: "사전 검수 보기",
  },
  {
    t: "캠페인이 끝나면 증빙을 손으로 모읍니다",
    b: "메신저 캡처, 인보이스 사진, 송금 확인증, 조회수 스크린샷을 캠페인마다 다시 모읍니다. 국내 건은 세금계산서를 언제 받았는지도 따로 챙겨야 합니다.",
    to: "#proof",
    toLabel: "증빙 · 세금 보기",
  },
  {
    t: "해외 인플루언서는 보내는 것부터 비쌉니다",
    b: "$30짜리 한 건을 보내는 데 11%가 수수료로 빠집니다. 문제가 생겨도 국경을 넘으면 소송 비용이 정산금보다 큽니다.",
    to: "#cross",
    toLabel: "해외 정산 보기",
  },
];

function Problem() {
  return (
    <Section id="problem">
      <Label>지금 겪고 계신 것</Label>
      <H2>인플루언서 마케팅은 아직 신뢰로 굴러갑니다.</H2>
      <Lead>계약은 대부분 DM으로 오가고, 이행은 서로의 선의에 맡겨집니다.</Lead>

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

      <div className="mt-20 grid max-w-3xl gap-8 border-t border-line-soft pt-10 md:grid-cols-[1fr_270px] md:gap-16">
        <p className="text-[15px] leading-[1.75] text-muted">
          그래서 성과형 계약이 잘 성사되지 않고, 다시 팔로워 수를 기준으로 집행하게 됩니다. 매출을 성과
          지표로 삼은 캠페인은 넷 중 하나입니다.
        </p>
        <div className="md:text-right">
          <div className="tnum display text-[34px] text-fg md:text-[44px]">25%</div>
          <p className="mt-3 text-[13px] leading-snug text-muted">매출을 성과 지표로 삼은 캠페인</p>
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

/* ──────────────────────────── 조건과 지급 ──────────────────────────── */

function TermModel() {
  return (
    <Section id="model">
      <Label>조건과 지급</Label>
      <H2>무엇을 하면 얼마인지 미리 정해 두시면 됩니다.</H2>
      <Lead>
        조건 하나하나에 예산이 따로 잠깁니다. 게시가 확인되면 게시 몫이 나가고, 구매 전환이 확인되면 전환
        몫이 나갑니다. 30일 유지처럼 달성하지 못한 조건의 몫은 광고주에게 돌아옵니다.
      </Lead>

      <div className="mt-14 overflow-x-auto">
        <code className="font-mono text-[16px] whitespace-nowrap text-fg md:text-[24px]">
          지급액 = <span className="text-tide">min</span>(확인된 수량, 남은 상한) ×{" "}
          <span className="text-tide">단가</span>
        </code>
      </div>

      <p className="mt-14 text-[13px] font-semibold tracking-wide text-dim">지금 거실 수 있는 조건</p>
      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
        {TERM_PRESETS.map((p) => (
          <span key={p.kind} className="text-[15px] text-muted">
            {p.label}
          </span>
        ))}
      </div>
      <p className="mt-5 max-w-2xl text-[14px] leading-[1.8] text-dim">
        조건을 새로 만드는 데 개발이 필요하지 않습니다. 걸고 싶은 지표가 목록에 없으면 말씀해 주세요.
      </p>

      <p className="mt-14 max-w-2xl border-t border-line-soft pt-10 text-[15px] leading-[1.75] text-muted">
        <strong className="text-fg">신뢰도가 낮은 소스에는 돈을 적게 겁니다.</strong> 공개 URL과 온체인
        데이터는 아무도 조작할 수 없으니 예산을 크게 걸고, 저희가 직접 운영하는 링크 서버의 클릭 수에는{" "}
        <strong className="text-alert">걸지 않습니다</strong>. 저희가 조작할 수 있기 때문입니다.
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
      <H2>올라간 뒤에 고쳐달라고 하지 않으셔도 됩니다.</H2>
      <Lead>
        요구사항을 캠페인에 등록해 두시면 인플루언서가 쓰는 동안 기계가 검사합니다. 규칙을 어긴 원고는
        애초에 검토 목록에 올라오지 않습니다.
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
            승인하신 원고와 요구사항이 같은 해시로 묶입니다. 다른 원고로 바꿔치기한 뒤 지급을 요구할 수
            없습니다.
          </p>
        </div>
      </div>

      <p className="mt-10 max-w-2xl text-[15px] leading-[1.75] text-muted">
        광고주가 직접 판단하는 자리는 <strong className="text-fg">게시 전 승인 한 번</strong>입니다. 승인한
        뒤에는 지급을 막을 수 없고, 승인본과 다르게 올라가면 대금이 나가지 않습니다.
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

/* ──────────────────────── 해외 인플루언서 대금 ──────────────────────── */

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
      <Label>해외 정산</Label>
      <H2>해외 인플루언서에게는 보내는 것부터 비쌉니다.</H2>
      <Lead>건당 금액이 작을수록 더 나빠집니다. 마이크로 인플루언서에게 쓸수록 손해가 커집니다.</Lead>

      <div className="mt-16 grid gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <p className="text-[13px] font-semibold tracking-wide text-dim">보낼 때</p>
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

        <div>
          <p className="text-[13px] font-semibold tracking-wide text-dim">문제가 생겼을 때</p>
          <p className="mt-5 text-[19px] leading-snug font-bold text-fg">
            분쟁 해결 비용이 정산 대금보다 큽니다
          </p>
          <p className="mt-3 text-[15px] leading-[1.75] text-muted">
            국경을 넘으면 준거법과 관할권부터 다툽니다. 이겨도 비용이 정산금보다 커서 실제로는 아무도
            소송하지 않습니다. 결국 받은 만큼만 인정하고 넘어가게 됩니다.
          </p>
          <p className="mt-8 text-[15px] leading-[1.75] text-muted">
            NARU는 국경을 따지지 않습니다. 조건이 확인되면 컨트랙트가 지급하고, 확인되지 않으면 대금이
            광고주에게 돌아옵니다. 다툴 자리가 생기지 않습니다.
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
      <H2>성사된 거래에서만 받습니다.</H2>
      <Lead>
        달성하지 못해 환불된 금액에는 수수료가 붙지 않습니다. 인플루언서는 언제나 0원입니다.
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
