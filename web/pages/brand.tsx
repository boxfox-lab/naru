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
 * 광고주 랜딩 — 지급자 관점.
 *
 * 인플루언서 랜딩(/influencer)은 "돈을 받게 만든다"를 말하고,
 * 여기는 "안 한 일에 돈이 나가지 않는다"를 말한다. 같은 컨트랙트의 다른 면이다.
 * 시장 규모·스택·팀처럼 검토자가 필요한 근거도 이 페이지가 담는다.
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
          <Tag tone="chain">광고주 · 브랜드</Tag>
          <Tag tone="neutral">GIWA GASOK 2차 지원</Tag>
        </div>

        <h1 className="display mt-8 max-w-3xl text-[40px] text-fg md:text-[64px]">
          안 한 일에는
          <br />
          돈이 나가지 않습니다.
        </h1>

        <p className="mt-7 max-w-2xl text-[17px] leading-[1.6] text-muted md:text-[21px]">
          예산을 미리 넣어두고, 성과가 확인된 만큼만 자동으로 지급합니다. 안 한 일에 대한 돈은 그대로
          환불됩니다.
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
            {k: "선불 리스크", v: "0", s: "자금이 컨트랙트에 묶인다"},
            {k: "설치할 SDK", v: "없음", s: "할인코드와 링크로 시작"},
            {k: "안 한 일", v: "환불", s: "안 쓴 예산은 돌아온다"},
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

/* ─────────────────────────────── 시장 ─────────────────────────────── */

const STATS = [
  {value: "$405.1억", label: "글로벌 인플루언서 마케팅 시장", sub: "2026"},
  {value: "$48억", label: "매년 사기로 증발", sub: "2019년 대비 +269%", alert: true},
  {value: "$128,000", label: "피해 캠페인당 낭비 중간값", sub: "WFA 28개국 1,400명"},
];

function Numbers() {
  return (
    <Section id="market">
      <Label>왜 지금인가</Label>
      <H2>
        $405억 시장에서 매년 <span className="text-alert">12%가 증발</span>합니다.
      </H2>
      <Lead>봇에 낭비되는 예산은 2%의 수수료보다 큽니다. 비교 대상은 수수료가 아니라 손실입니다.</Lead>

      <div className="mt-16 grid gap-12 sm:grid-cols-3">
        {STATS.map((s) => (
          <div key={s.label}>
            <div
              className={cx(
                "tnum display text-[34px] md:text-[44px]",
                s.alert ? "text-alert" : "text-fg",
              )}
            >
              {s.value}
            </div>
            <p className="mt-4 text-[15px] leading-snug font-medium text-fg">{s.label}</p>
            <p className="mt-1.5 text-[13px] text-dim">{s.sub}</p>
          </div>
        ))}
      </div>

      <div className="mt-16 grid max-w-3xl gap-8 border-t border-line-soft pt-10 md:grid-cols-2">
        <p className="text-[14px] leading-[1.75] text-muted">
          한국 중소기업 화장품 수출은 2026 상반기{" "}
          <strong className="text-fg">$50.7억, 전년 대비 +30.7%</strong>로 역대 최대입니다. 인디 브랜드가
          성장을 견인합니다.
        </p>
        <p className="text-[14px] leading-[1.75] text-dim">
          <strong className="text-lantern">SOM은 추정치입니다.</strong> 직거래 지출 통계를 찾지 못해 가정
          두 개를 곱해 연 $2억으로 봤습니다. 숫자를 단정하지 않고 가정을 드러냅니다.
        </p>
      </div>
    </Section>
  );
}

/* ────────────────────────────── 진행 방식 ────────────────────────────── */

function Steps() {
  return (
    <Section id="how">
      <Label>진행 방식</Label>
      <H2>설계부터 정산까지 3단계.</H2>
      <Lead>같은 3단계가 지급자와 수령자에게 어떻게 보이는지 나란히 놓았습니다.</Lead>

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
      <H2>올라간 뒤에 고쳐달라고 하지 않습니다.</H2>
      <Lead>
        요구사항을 캠페인에 등록하면 인플루언서가 쓰는 동안 자동으로 검사합니다. 규칙을 어긴 원고는 애초에
        검토 목록에 올라오지 않습니다.
      </Lead>

      <BriefChecker variant="brand" />

      <div className="mt-14 grid max-w-4xl gap-10 border-t border-line-soft pt-10 md:grid-cols-3">
        <div>
          <p className="text-[16px] leading-snug font-bold text-fg">검토 시간이 줄어듭니다</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            광고 표기 누락, 할인코드 위치, 금지 표현은 기계가 걸러냅니다. 사람은 톤만 봅니다. 같은 피드백을
            열 명에게 반복하지 않습니다.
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
    </Section>
  );
}

/* ──────────────────────────── 지급 구조 ──────────────────────────── */

function TermModel() {
  return (
    <Section id="model">
      <Label>지급 구조</Label>
      <H2>모든 캠페인이 하나의 식으로 계산됩니다.</H2>
      <Lead>조건 충족은 어테스터가 판정하고, 금액은 컨트랙트가 계산합니다.</Lead>

      <div className="mt-14 overflow-x-auto">
        <code className="font-mono text-[16px] whitespace-nowrap text-fg md:text-[24px]">
          지급액 = <span className="text-tide">min</span>(검증된 units, 잔여 상한) ×{" "}
          <span className="text-tide">unitPrice</span>
        </code>
      </div>

      <p className="mt-14 max-w-2xl text-[15px] leading-[1.75] text-muted">
        유형을 늘리는 데 컨트랙트 재배포가 필요 없습니다. EAS 스키마만 등록하면 됩니다.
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

/* ────────────────────────── 포지셔닝 · 무기 ────────────────────────── */

const NOT_BUILDING = [
  {t: "마켓플레이스", why: "거래는 이미 인스타·틱톡에서 일어납니다"},
  {t: "추적 인프라", why: "Shopify 할인코드로 이미 해결됩니다"},
  {t: "사기 탐지 엔진", why: "군비경쟁입니다"},
];

function Scope() {
  return (
    <Section id="scope">
      <Label>포지셔닝</Label>
      <H2>성과를 추적하는 도구는 만들지 않습니다. 그 위에서 돈이 약속대로 나가게 만듭니다.</H2>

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
          <p className="text-[13px] font-semibold tracking-wide text-tide">만드는 것 (무기는 2개뿐)</p>
          <ul className="mt-6 space-y-8">
            <li>
              <p className="text-[19px] font-bold text-fg">이행 보증</p>
              <p className="mt-2 text-[15px] leading-[1.75] text-muted">
                Deel·Stripe는 지급 실행입니다. Refersion은 커미션을 계산할 뿐입니다. 돈이 여전히 브랜드
                지갑에 있기 때문입니다.
              </p>
            </li>
            <li>
              <p className="text-[19px] font-bold text-fg">이식 가능한 성과 이력</p>
              <p className="mt-2 text-[15px] leading-[1.75] text-muted">
                쿠팡파트너스는 계정이 정지되면 실적도 같이 사라집니다. 여기 남는 기록은 우리 서비스와
                무관하게 남습니다.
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
      <H2>기존 인프라를 확장했습니다. 새로 만들지 않았습니다.</H2>
      <Lead>
        브랜드는 웹 대시보드에서 캠페인을 만들고, 인플루언서는 GIWA 월렛에서 돈을 받습니다. 무거운 화면과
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

/* ─────────────────────────────── 수수료 ─────────────────────────────── */

function Fees() {
  return (
    <Section id="pricing">
      <Label>수수료</Label>
      <H2>성사된 거래에서만 받습니다.</H2>
      <Lead>미이행으로 환불된 금액에는 과금하지 않습니다. 인플루언서는 언제나 0원입니다.</Lead>

      <Pricing />
    </Section>
  );
}

/* ─────────────────────────────── 팀 ─────────────────────────────── */

function Team() {
  return (
    <Section id="team">
      <Label>팀</Label>
      <H2>인플루언서 캠페인을 이미 집행해 본 팀입니다.</H2>

      <div className="mt-14 grid gap-12 sm:grid-cols-2 lg:gap-20">
        <div>
          <p className="text-[18px] font-bold text-fg">BitBake</p>
          <p className="mt-3 text-[15px] leading-[1.75] text-muted">
            애드네트워크 7개를 운영합니다. 앱 설치 어트리뷰션과 성과 정산을 실제로 다뤄 왔습니다.
          </p>
        </div>
        <div>
          <p className="text-[18px] font-bold text-fg">YOLO Agency</p>
          <p className="mt-3 text-[15px] leading-[1.75] text-muted">
            브랜드 수요 측 채널입니다. 콜드 세일즈 없이 첫 캠페인을 붙일 수 있습니다.
          </p>
        </div>
      </div>

      <p className="mt-14 max-w-2xl border-t border-line-soft pt-10 text-[14px] leading-[1.8] text-dim">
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
            <span className="text-tide">파일럿으로 붙여보시겠습니까.</span>
          </H2>

          <ul className="mt-12 space-y-6">
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">예치한 예산은 돌아옵니다.</strong> 안 한 일에 대한 돈은 돌아옵니다.
            </li>
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">증빙이 자동으로 쌓입니다.</strong> 거래·성과·지급 기록을 일괄
              출력합니다.
            </li>
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">연동 작업이 없습니다.</strong> 할인코드와 링크로 시작합니다.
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
        <Numbers />
        <Steps />
        <Review />
        <TermModel />
        <Scope />
        <Stack />
        <Fees />
        <Team />
        <Questions />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
