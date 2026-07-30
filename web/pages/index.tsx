import Link from "next/link";
import Header, {Logo} from "@/components/Header";
import StepChain from "@/components/landing/StepChain";
import {Button, Card, Eyebrow, Tag, cx} from "@/components/ui";
import {DOJANG_SCROLL_ADDRESS, EAS_ADDRESS, GIWA_SEPOLIA, shortHash} from "@/lib/chain";
import {TERM_PRESETS} from "@/lib/demo/seed";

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
    <section id={id} className={cx("mx-auto max-w-6xl px-5 py-20 md:py-28", className)}>
      {children}
    </section>
  );
}

function H2({children}: {children: React.ReactNode}) {
  return <h2 className="text-[26px] leading-tight font-bold tracking-tight md:text-[34px]">{children}</h2>;
}

/* ─────────────────────────────── 1. 히어로 ─────────────────────────────── */

function Hero() {
  return (
    <div className="tide-bg relative overflow-hidden border-b border-line">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-6xl px-5 pt-20 pb-24 md:pt-28 md:pb-32">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <Tag tone="chain">GIWA GASOK 2차 지원</Tag>
          <Tag tone="neutral">기와 → 도장 → 나루</Tag>
        </div>

        <h1 className="max-w-4xl text-[32px] leading-[1.18] font-bold tracking-tight md:text-[52px]">
          국경을 넘는 인플루언서 거래에{" "}
          <span className="text-tide">이행 보증</span>을 제공하는
          <br className="hidden md:block" /> 온체인 정산 레이어
        </h1>

        <p className="mt-6 max-w-2xl text-[15px] leading-relaxed text-muted md:text-lg">
          한국 브랜드와 해외 인플루언서의 직거래에서,{" "}
          <strong className="font-semibold text-fg">자금을 온체인에 예치하고 성과 조건이 충족될 때만</strong>{" "}
          자동 지급되도록 보증합니다.
        </p>

        <div className="mt-9 flex flex-wrap items-center gap-3">
          <Link href="/signup">
            <Button size="lg">광고주로 시작하기</Button>
          </Link>
          <Link href="/demo">
            <Button size="lg" variant="outline">
              예시 계정으로 둘러보기
            </Button>
          </Link>
        </div>

        <p className="mt-10 max-w-xl border-l-2 border-line pl-4 text-[13px] leading-relaxed text-dim">
          <strong className="text-muted">나루</strong>(나루터) — 물자와 돈이 강과 국경을 건너던 교역 거점.
          포구의 나루에는 객주가 있어 상인들이 물건을 맡기고 대금을 정산받았다.
        </p>
      </div>
    </div>
  );
}

/* ────────────────────────────── 2. 인과 사슬 ────────────────────────────── */

function Problem() {
  return (
    <Section id="problem">
      <Eyebrow>문제 정의</Eyebrow>
      <H2>
        국경을 넘는 인플루언서 직거래에는
        <br />
        <span className="text-muted">이행 보증 장치가 없다.</span>
      </H2>

      <div className="mt-14 grid gap-14 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16">
        <StepChain />

        <div className="lg:pt-4">
          <Card className="p-6">
            <p className="text-[19px] leading-snug font-bold text-fg md:text-[22px]">
              사기는 원인이 아니라 <span className="text-alert">결과</span>다.
            </p>
            <p className="mt-4 text-[14px] leading-relaxed text-muted">
              이행 보증이 없어서 성과형을 못 하고, 성과형을 못 하니 팔로워 수로 사고, 그래서 가짜 팔로워가
              수익 사업이 됐습니다.
            </p>
            <hr className="my-5 border-line" />
            <p className="text-[14px] leading-relaxed text-muted">
              따라서 우리 해법은 <span className="text-dim line-through">사기를 탐지한다</span>가 아니라{" "}
              <strong className="font-semibold text-tide">
                이행 보증으로 성과형을 가능하게 만든다
              </strong>
              이며, 그 결과 사기의 경제성이 무너집니다.
            </p>
            <p className="mt-4 rounded-lg border border-line-soft bg-ink/50 p-3 text-[13px] leading-relaxed text-dim">
              탐지 도구는 사기꾼과의 군비경쟁입니다. <strong className="text-muted">지불 구조 변경은
              군비경쟁이 아닙니다.</strong>
            </p>
          </Card>
        </div>
      </div>
    </Section>
  );
}

/* ─────────────────────────────── 3. 숫자 ─────────────────────────────── */

const STATS = [
  {value: "$405.1억", label: "글로벌 인플루언서 마케팅 시장 (2026)", tone: "fg"},
  {value: "$48억", label: "연간 인플루언서 사기 손실 · 2019년 대비 +269%", tone: "alert"},
  {value: "66.3%", label: "프로그램을 사내에서 직접 운영 — 네트워크 밖 직거래", tone: "tide"},
  {value: "37.2%", label: "가짜·구매·비진성 팔로워 비율", tone: "alert"},
  {value: "81%", label: "사기를 경험한 마케터 (WFA, 28개국 1,400명)", tone: "fg"},
  {value: "$128,000", label: "피해 캠페인당 낭비 중간값", tone: "fg"},
];

function Numbers() {
  return (
    <Section id="market" className="border-y border-line">
      <Eyebrow>시장 규모</Eyebrow>
      <H2>
        $405억 시장에서 <span className="text-alert">$48억(약 12%)</span>이 매년 증발합니다.
      </H2>

      <div className="mt-12 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
        {STATS.map((s) => (
          <div key={s.label} className="bg-surface p-6">
            <div
              className={cx(
                "tnum text-[28px] leading-none font-bold tracking-tight md:text-[32px]",
                s.tone === "alert" ? "text-alert" : s.tone === "tide" ? "text-tide" : "text-fg",
              )}
            >
              {s.value}
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <p className="text-[13px] leading-relaxed text-muted">
            <strong className="text-fg">한국 측</strong> — 2026 상반기 중소기업 화장품 수출{" "}
            <span className="tnum font-semibold text-tide">$50.7억, 전년 대비 +30.7%</span>로 역대 최대.
            중남미 +131.9%, 유럽 +62.4%. 인디 브랜드가 성장을 견인하는 구조로 재편됐습니다.
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-[13px] leading-relaxed text-muted">
            <strong className="text-lantern">⚠️ SOM은 추정치</strong> — &ldquo;한국 브랜드의 해외 마이크로
            인플루언서 직거래 지출&rdquo;에 대한 직접 통계는 찾지 못했습니다. 가정 두 개를 곱해 연 $2억으로
            추정하며, <strong className="text-muted">숫자를 단정하지 않고 가정을 드러냅니다.</strong>
          </p>
        </Card>
      </div>
    </Section>
  );
}

/* ─────────────────────── 4. 만드는 것 / 안 만드는 것 ─────────────────────── */

const SCOPE_OUT = [
  {t: "마켓플레이스", why: "거래는 이미 인스타·틱톡에서 일어난다"},
  {t: "추적 인프라", why: "Shopify 할인코드 + Order API로 이미 해결된다"},
  {t: "사기 탐지 엔진", why: "HypeAuditor의 영역이고, 군비경쟁이다"},
];

const SCOPE_IN = [
  {t: "자금 예치 + 규칙 봉인 + 조건부 자동 지급", why: "이행 보증(enforcement)"},
  {t: "이식 가능한 성과 이력", why: "EAS 어테스테이션 — 우리 서비스와 독립적으로 영구 존재"},
];

function Scope() {
  return (
    <Section id="scope">
      <Eyebrow>포지셔닝</Eyebrow>
      <H2>우리는 추적 레이어를 만들지 않습니다. 그 위의 정산 신뢰 레이어입니다.</H2>

      <div className="mt-12 grid gap-5 md:grid-cols-2">
        <Card className="p-6">
          <div className="mb-5 text-[13px] font-semibold tracking-wide text-dim">만들지 않는 것</div>
          <ul className="space-y-4">
            {SCOPE_OUT.map((s) => (
              <li key={s.t} className="flex gap-3">
                <span className="mt-0.5 text-dim">✕</span>
                <div>
                  <p className="text-[15px] font-semibold text-muted line-through decoration-line">{s.t}</p>
                  <p className="mt-0.5 text-[13px] text-dim">{s.why}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="border-tide/25 p-6">
          <div className="mb-5 text-[13px] font-semibold tracking-wide text-tide">만드는 것</div>
          <ul className="space-y-4">
            {SCOPE_IN.map((s) => (
              <li key={s.t} className="flex gap-3">
                <span className="mt-0.5 text-tide">✓</span>
                <div>
                  <p className="text-[15px] leading-snug font-semibold text-fg">{s.t}</p>
                  <p className="mt-1 text-[13px] text-muted">{s.why}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </Section>
  );
}

/* ───────────────────────────── 5. Term 공식 ───────────────────────────── */

function TermModel() {
  return (
    <Section id="model" className="border-y border-line">
      <Eyebrow>지급 구조</Eyebrow>
      <H2>모든 캠페인 유형이 하나의 식으로 계산됩니다.</H2>
      <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted">
        &ldquo;조건 충족 여부&rdquo;는 어테스터가 판정하고, &ldquo;얼마 줄지&rdquo;는 컨트랙트가 계산합니다.
      </p>

      <div className="mt-10 overflow-x-auto">
        <div className="inline-block min-w-full rounded-xl border border-tide/25 bg-surface px-6 py-7 text-center">
          <code className="font-mono text-[15px] whitespace-nowrap text-fg md:text-xl">
            지급액 = <span className="text-tide">min</span>(검증된 units, 잔여 상한) ×{" "}
            <span className="text-tide">unitPrice</span>
          </code>
        </div>
      </div>

      <div className="mt-10">
        <p className="mb-4 text-[13px] text-dim">
          캠페인 유형을 늘리는 데 <strong className="text-muted">컨트랙트 재배포가 필요 없습니다.</strong>{" "}
          EAS 스키마만 등록하면 됩니다.
        </p>
        <div className="flex flex-wrap gap-2">
          {TERM_PRESETS.map((p) => (
            <span
              key={p.kind}
              className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] text-muted"
            >
              {p.label}
              <span className="ml-2 font-mono text-[11px] text-dim">{p.schema}</span>
            </span>
          ))}
        </div>
      </div>

      <Card className="mt-10 p-6">
        <p className="text-[14px] leading-relaxed text-muted">
          <strong className="text-fg">신뢰도가 낮은 소스에는 돈을 적게 겁니다.</strong> 공개 URL과 온체인
          데이터는 아무도 조작할 수 없으므로 예산을 크게 배분하고, 우리가 직접 운영하는 링크 서버의 클릭
          수에는 <strong className="text-alert">예산을 걸지 않습니다</strong> — 우리가 조작할 수 있기
          때문입니다.
        </p>
      </Card>
    </Section>
  );
}

/* ───────────────────────────── 6. 라이브 데모 ───────────────────────────── */

function DemoCta() {
  return (
    <Section id="demo">
      <Eyebrow>라이브 데모</Eyebrow>
      <H2>브랜드는 웹에서 서명하고, 인플루언서는 이메일만 칩니다.</H2>

      <div className="mt-12 grid gap-5 lg:grid-cols-[1fr_320px]">
        <Card className="overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3">
            <span className="size-2.5 rounded-full bg-alert/60" />
            <span className="size-2.5 rounded-full bg-lantern/60" />
            <span className="size-2.5 rounded-full bg-tide/60" />
            <span className="ml-3 font-mono text-[11px] text-dim">naru.xyz/demo</span>
          </div>
          <div className="grid gap-4 p-6 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-ink/40 p-4">
              <div className="mb-2 text-[11px] font-semibold tracking-wide text-dim">브랜드 콘솔</div>
              <p className="text-[13px] leading-relaxed text-muted">
                캠페인 설계 · 브리프 봉인 · <strong className="text-fg">지갑 서명으로 예치</strong> · 사전승인
                검토
              </p>
            </div>
            <div className="rounded-lg border border-line bg-ink/40 p-4">
              <div className="mb-2 text-[11px] font-semibold tracking-wide text-dim">인플루언서</div>
              <p className="text-[13px] leading-relaxed text-muted">
                이메일 한 줄로 진입 · 조건 확인 · 제출 ·{" "}
                <strong className="text-tide">잔액이 오르는 것만 본다</strong>
              </p>
            </div>
          </div>
          <div className="border-t border-line px-6 py-5">
            <p className="text-[13px] leading-relaxed text-dim">
              두 화면을 한 프레임에 나란히 띄웁니다. 브랜드가 승인을 누르는 그 순간 인플루언서의 잔액이
              오르는 걸 <strong className="text-muted">같은 화면에서</strong> 볼 수 있습니다.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/signup">
                <Button>직접 만들어보기</Button>
              </Link>
              <Link href="/demo">
                <Button variant="outline">예시 계정으로 보기</Button>
              </Link>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="mb-4 text-[13px] font-semibold text-fg">라벨 범례</div>
          <ul className="space-y-4 text-[13px]">
            <li>
              <Tag tone="chain">ON-CHAIN</Tag>
              <p className="mt-2 leading-relaxed text-dim">
                GIWA Sepolia 실제 트랜잭션. Explorer 링크가 유효합니다.
              </p>
            </li>
            <li>
              <Tag tone="proto">프로토타입</Tag>
              <p className="mt-2 leading-relaxed text-dim">
                UI만 동작합니다. 제출 직후 실연동 예정입니다.
              </p>
            </li>
            <li>
              <Tag tone="mock">MOCK · M3 실연동</Tag>
              <p className="mt-2 leading-relaxed text-dim">외부 데이터(Shopify 전환 등) 목업입니다.</p>
            </li>
          </ul>
          <p className="mt-5 border-t border-line pt-4 text-[12px] leading-relaxed text-dim">
            무엇이 진짜이고 무엇이 아직 아닌지 화면마다 표기합니다. 숨기지 않습니다.
          </p>
        </Card>
      </div>
    </Section>
  );
}

/* ─────────────────────────── 7. 두 표면 (월렛) ─────────────────────────── */

function WalletFit() {
  return (
    <Section id="wallet" className="border-y border-line">
      <Eyebrow>GIWA 월렛 탑재 구조</Eyebrow>
      <H2>제품을 둘로 쪼갰습니다. 수령자 쪽만 월렛에 올립니다.</H2>
      <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted">
        대부분의 dApp이 월렛에 안 맞는 이유는 한 화면에 모든 역할을 욱여넣기 때문입니다.
      </p>

      <div className="mt-12 grid gap-5 md:grid-cols-2">
        <Card className="p-6">
          <div className="mb-1 text-[13px] font-semibold text-dim">브랜드 콘솔 · 지급자</div>
          <p className="text-[17px] font-bold text-fg">웹 대시보드</p>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            캠페인 설계·브리프 작성·정산 검토는 무겁고 깁니다. 데스크톱 작업입니다.
          </p>
        </Card>
        <Card className="border-tide/25 p-6">
          <div className="mb-1 text-[13px] font-semibold text-tide">인플루언서 · 수령자</div>
          <p className="text-[17px] font-bold text-fg">GIWA 월렛 미니앱</p>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            확인·수락·제출·수령. 전부 짧은 탭 단위입니다. 무거운 화면이 하나도 없습니다.
          </p>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-3">
        <Card className="p-6">
          <p className="text-[15px] font-bold text-fg">해외 유저 유입</p>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            타겟이 해외 마이크로 인플루언서입니다. Naru는 GIWA 월렛의{" "}
            <strong className="text-fg">글로벌 유저 유입 채널</strong>이 됩니다.
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-[15px] font-bold text-fg">설치 동기의 질</p>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            에어드랍 헌터가 아니라 <strong className="text-tide">일해서 번 돈을 받으러</strong> 옵니다.
            캠페인마다 재방문합니다.
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-[15px] font-bold text-fg">이미 있는 개념의 확장</p>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            Dojang이 <em>당신이 누구인가</em>를 보관한다면, Naru는{" "}
            <em className="text-fg">당신이 무엇을 했나</em>를 같은 자리에 보관합니다.
          </p>
        </Card>
      </div>

      <div className="mt-8 rounded-xl border border-tide/25 bg-tide/6 p-6">
        <p className="text-[15px] leading-relaxed font-semibold text-fg md:text-[17px]">
          &ldquo;브랜드는 웹에서 캠페인을 만들고, 인플루언서는 GIWA 월렛에서 돈을 받습니다. 우리가 데려오는
          건 에어드랍 헌터가 아니라, 일해서 번 돈을 받으러 오는 해외 크리에이터입니다.&rdquo;
        </p>
      </div>
    </Section>
  );
}

/* ───────────────────────────── 8. GIWA 스택 ───────────────────────────── */

const STACK = [
  {k: "체인", v: `${GIWA_SEPOLIA.name} · chainId ${GIWA_SEPOLIA.id}`},
  {k: "EAS", v: shortHash(EAS_ADDRESS, 10, 6), note: "OP Stack predeploy"},
  {k: "Dojang", v: shortHash(DOJANG_SCROLL_ADDRESS, 10, 6), note: "업비트 발급 신원 어테스테이션"},
  {k: "컨트랙트", v: "CampaignEscrow.sol", note: "Foundry · 테스트 40개 통과"},
];

function Stack() {
  return (
    <Section id="stack">
      <Eyebrow>GIWA 위에서</Eyebrow>
      <H2>기존 인프라를 확장했습니다. 새로 만들지 않았습니다.</H2>

      <div className="mt-10 overflow-hidden rounded-xl border border-line">
        {STACK.map((row, i) => (
          <div
            key={row.k}
            className={cx(
              "flex flex-wrap items-baseline gap-x-4 gap-y-1 bg-surface px-5 py-4",
              i > 0 && "border-t border-line",
            )}
          >
            <span className="w-24 shrink-0 text-[13px] font-semibold text-muted">{row.k}</span>
            <span className="font-mono text-[13px] text-fg">{row.v}</span>
            {row.note ? <span className="text-[12px] text-dim">{row.note}</span> : null}
          </div>
        ))}
      </div>

      <p className="mt-6 max-w-3xl text-[13px] leading-relaxed text-dim">
        EAS는 GIWA에 permissionless로 열려 있습니다. 스키마를 직접 등록해 검증했고, Dojang의 attesterId가
        문서의 <code className="font-mono text-muted">keccak256(&quot;dojang.dojangattesterids.upbitkorea&quot;)</code>와
        일치하는 것, Attestation 구조체 필드 순서가 실제 EAS와 같은 것을 fork 테스트로 확인했습니다.
      </p>
    </Section>
  );
}

/* ───────────────────────────── 9. 무기 2개 ───────────────────────────── */

function Moat() {
  return (
    <Section id="moat" className="border-y border-line">
      <Eyebrow>차별점</Eyebrow>
      <H2>&ldquo;남들도 하지 않나&rdquo;에 대한 답은 두 개뿐입니다.</H2>
      <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted">
        나머지는 다 죽은 가치제안입니다. 지급 수수료는 Stripe·PayPal이 이미 USDC 0.5~1%이고, 스테이블코인
        크로스보더는 Deel이 150개국에서 이미 하고 있습니다. 우리는 그걸로 경쟁하지 않습니다.
      </p>

      <div className="mt-12 grid gap-5 md:grid-cols-2">
        <Card className="border-tide/25 p-7">
          <div className="mb-3 font-mono text-[11px] text-tide">무기 01</div>
          <p className="text-[19px] font-bold text-fg">이행 보증</p>
          <p className="mt-4 text-[14px] leading-relaxed text-muted">
            Deel·Stripe는 지급 <em>실행</em>이지 조건부 <em>강제</em>가 아닙니다. Refersion은 커미션을{" "}
            <em>계산</em>할 뿐 <em>보증</em>하지 않습니다 —{" "}
            <strong className="text-fg">돈이 여전히 브랜드 지갑에 있기 때문입니다.</strong>
          </p>
        </Card>
        <Card className="border-tide/25 p-7">
          <div className="mb-3 font-mono text-[11px] text-tide">무기 02</div>
          <p className="text-[19px] font-bold text-fg">이식 가능한 성과 이력</p>
          <p className="mt-4 text-[14px] leading-relaxed text-muted">
            EAS 어테스테이션은 우리 서비스와 독립적으로 영구 존재합니다. 쿠팡파트너스는 계정이 정지되면
            실적도 함께 사라지지만, <strong className="text-fg">이건 남습니다.</strong>
          </p>
        </Card>
      </div>
    </Section>
  );
}

/* ─────────────────────────────── 10. 팀 ─────────────────────────────── */

function Team() {
  return (
    <Section id="team">
      <Eyebrow>팀 · 보유 자산</Eyebrow>
      <H2>인플루언서 캠페인을 이미 집행해 본 팀입니다.</H2>

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <Card className="p-6">
          <p className="text-[15px] font-bold text-fg">BitBake — 리워드 앱</p>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            애드네트워크 7개를 운영 중입니다. 앱 설치 어트리뷰션과 성과 정산을 실제로 다뤄 왔습니다. 파일럿
            트랙 C를 <strong className="text-fg">우리가 직접 통제</strong>할 수 있는 이유입니다.
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-[15px] font-bold text-fg">YOLO Agency — 마케팅 에이전시 협업</p>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            브랜드 수요 측 채널입니다. 콜드 세일즈 없이 첫 캠페인을 붙일 수 있습니다.
          </p>
        </Card>
      </div>

      <Card className="mt-5 border-lantern/25 p-6">
        <p className="text-[13px] leading-relaxed text-muted">
          <strong className="text-lantern">⚠️ 자기 앱에만 쓰면 도그푸딩입니다.</strong> 트랙 C는 초기 볼륨과
          평판 데이터 축적용이고, 외부 고객이 최소 1곳은 반드시 있어야 KPI가 설득력을 갖습니다. 이 점을
          숨기지 않고 계획에 반영했습니다.
        </p>
      </Card>
    </Section>
  );
}

/* ─────────────────────────────── 푸터 ─────────────────────────────── */

function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-4 px-5 py-10">
        <Logo />
        <p className="text-[12px] text-dim">
          GIWA GASOK 2차 지원 · 2026-07
        </p>
        <div className="ml-auto flex gap-5 text-[13px]">
          <Link href="/demo" className="text-muted hover:text-tide">
            데모
          </Link>
          <Link href="/tech" className="text-muted hover:text-tide">
            기술 상세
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

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Problem />
        <Numbers />
        <Scope />
        <TermModel />
        <DemoCta />
        <WalletFit />
        <Stack />
        <Moat />
        <Team />
      </main>
      <Footer />
    </>
  );
}
