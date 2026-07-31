import Link from "next/link";
import Header, {Logo} from "@/components/Header";
import PhoneFrame from "@/components/PhoneFrame";
import Faq, {type Qa} from "@/components/landing/Faq";
import LeadForm from "@/components/landing/LeadForm";
import EarningsFinder from "@/components/landing/EarningsFinder";
import BriefChecker from "@/components/landing/BriefChecker";
import KpiFlow from "@/components/landing/KpiFlow";
import CountUp from "@/components/landing/CountUp";
import RotatingHeadline, {type Phrase} from "@/components/landing/RotatingHeadline";
import {Button, Tag, cx} from "@/components/ui";
import {CAMPAIGNS, totalLocked, totalSeats} from "@/lib/landing/campaigns";
import {brl, won} from "@/lib/demo/store";

/**
 * 인플루언서 랜딩 — 받는 쪽 관점.
 *
 * 인플루언서가 랜딩에서 확인하려는 건 세 가지다.
 *   ① 여기 내가 넣을 만한 돈이 있나  → 캠페인을 설명문보다 먼저 놓는다
 *   ② 나한테 쉬운가                 → 이메일 한 줄, 지갑·가스·코인은 화면에 없다
 *   ③ 지금 겪는 불편이 없어지나       → 미지급·지연·송금 수수료·게시 후 트집을 한 줄씩 대응한다
 *
 * 시장 규모·사기 통계·수수료 비교처럼 검토자와 지급자를 위한 근거는 /brand가 담는다.
 * 여기서 "가짜 팔로워가 37%"를 꺼내면, 읽는 사람을 용의자로 만드는 것과 같다.
 *
 * 용어 규칙: 랜딩 카피는 업계 용어를 쓴다 — 성과형 광고 / 대금 / 게시료 · 성과 단가 /
 * 검수 / 수락 / 모집 인원. 반대로 인플루언서가 실제로 보는 앱 화면(아래 WalletPeek)에는
 * 쉬운 말만 남긴다 (UX.md §6). 파는 말과 쓰는 말은 같을 필요가 없다.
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
    <section id={id} className={cx("mx-auto max-w-6xl px-6 py-20 md:py-28", className)}>
      {children}
    </section>
  );
}

function Label({children}: {children: React.ReactNode}) {
  return (
    <div className="mb-5 text-[12px] font-semibold tracking-[0.14em] text-tide uppercase">
      {children}
    </div>
  );
}

function H2({children}: {children: React.ReactNode}) {
  return <h2 className="display max-w-3xl text-[30px] text-fg md:text-[44px]">{children}</h2>;
}

function Lead({children}: {children: React.ReactNode}) {
  return (
    <p className="mt-6 max-w-2xl text-[16px] leading-[1.7] text-muted md:text-[19px]">{children}</p>
  );
}

/* ─────────────────────────────── 1. 히어로 ─────────────────────────────── */

/**
 * 히어로 문구 — 첫 번째가 대표 문장이다(스크린리더·SEO가 읽는 건 이것 하나).
 * 뒤의 문장은 같은 약속을 다른 각도로 되풀이할 뿐, 새 주장을 얹지 않는다.
 */
const HEADLINES: Phrase[] = [
  {top: "달성 즉시 정산되는", bottom: "성과형 광고."},
  {top: "대금 걱정 없는", bottom: "안심 정산."},
];

function Hero() {
  return (
    <div className="tide-bg relative overflow-hidden">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-6xl px-6 pt-16 pb-10 md:pt-20 md:pb-12">
        <Tag tone="chain">인플루언서</Tag>

        <RotatingHeadline
          phrases={HEADLINES}
          className="display mt-7 max-w-3xl text-[40px] text-fg md:text-[64px]"
        />

        <p className="mt-7 max-w-2xl text-[17px] leading-[1.6] text-muted md:text-[21px]">
          광고주가 미리 예치해놓은 대금을 조회수, 방문, 앱설치, 구매 등 제시된 목표를 달성하는 즉시
          정산받아요.
        </p>

        {/* 설득보다 유동성이 먼저다 — 지금 참여할 게 있는지부터 숫자로 답한다 */}
        <dl className="mt-12 flex flex-wrap gap-x-12 gap-y-6">
          <div>
            <dt className="text-[13px] text-dim">모집 중인 광고 예산</dt>
            <dd className="tnum display mt-1.5 text-[34px] font-extrabold text-fg md:text-[44px]">
              <CountUp value={totalLocked()} format={won} />
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-dim">모집 중인 광고</dt>
            <dd className="tnum display mt-1.5 text-[34px] font-extrabold text-fg md:text-[44px]">
              <CountUp value={CAMPAIGNS.length} delay={120} />
              <span className="text-[20px] font-semibold text-muted">건</span>
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-dim">남은 모집 인원</dt>
            <dd className="tnum display mt-1.5 text-[34px] font-extrabold text-fg md:text-[44px]">
              <CountUp value={totalSeats()} delay={240} />
              <span className="text-[20px] font-semibold text-muted">명</span>
            </dd>
          </div>
        </dl>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="#campaigns">
            <Button size="lg">내 조건으로 광고 찾기</Button>
          </Link>
          <Link href="/me">
            <Button size="lg" variant="outline">
              정산 화면 미리보기
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────── 2. 캠페인 (본문) ────────────────────────── */

function Campaigns() {
  return (
    /* py-* 로 덮으면 기본값 py-28이 이긴다. 방향별(pt/pb) 유틸로 눌러야 한다 */
    <Section id="campaigns" className="pt-4 pb-12 md:pt-6 md:pb-14">
      <EarningsFinder />
    </Section>
  );
}

/* ────────────────────────── 3. 정산 기준(KPI) ────────────────────────── */

function Kpis() {
  return (
    <Section id="kpi">
      <Label>정산 기준</Label>
      <H2>캠페인 목표를 달성하는 즉시, 바로 정산받아요</H2>
      <Lead>
        게시, 도달, 구매 발생 등 광고주가 요청한 목표가 달성되면
        {/* 줄바꿈은 주신 원문 그대로. 좁은 화면에서는 자연스럽게 흐르게 둔다 */}
        <br className="hidden md:block" /> 별도의 승인, 대기 절차 없이 실시간으로 바로 정산받아요
      </Lead>

      <KpiFlow />

      <p className="mt-8 max-w-2xl text-[15px] leading-[1.75] text-muted">
        나루에 연동된 SNS 계정과, 광고주가 연동한 지표를 토대로 자동으로 정산이 일어나는 블록체인만의
        방식이에요.
      </p>
    </Section>
  );
}

/* ──────────────────────── 4. 하실수록 오르는 단가 ──────────────────────── */

/**
 * 인플루언서에게 남는 유일한 자산은 실적이다. 그런데 지금은 그게 브랜드 DM과
 * 인사이트 스크린샷 안에만 있어서, 매번 처음부터 증명해야 하고 단가는 팔로워 수로 깎인다.
 * 여기서 파는 건 "쉬움"이 아니라 그 다음 협상의 근거다.
 */
/* 시드의 Ana(@analuiza.skin)와 같은 숫자를 쓴다.
   랜딩에서 본 화면과 /me/profile이 다르면 같은 서비스로 안 보인다 */
const RECORD = [
  {label: "콘텐츠 게시", note: "확인 완료", amount: 150_000},
  {label: "구매 전환", note: "34건 확인", amount: 408_000},
  {label: "게시물 유지", note: "30일 유지 확인", amount: 80_000},
];

/** 내 기록 화면 — 다음 광고주에게 그대로 보여줄 수 있는 것 */
function RecordPeek() {
  const total = RECORD.reduce((s, r) => s + r.amount, 0);

  return (
    <PhoneFrame label="내 기록 화면">
      <div className="flex h-full flex-col">
        <div className="flex-1 px-5 py-6">
          <div className="text-[12px] text-dim">쌓인 실적</div>
          <div className="tnum mt-1 text-[30px] leading-none font-bold text-fg">9건 완주</div>

          <div className="mt-5 grid grid-cols-3 gap-2">
            {[
              {k: "약속 이행", v: "100%"},
              {k: "평균 전환", v: "34건"},
              {k: "재의뢰", v: "3회"},
            ].map((x) => (
              <div key={x.k} className="rounded-lg border border-line bg-surface px-2 py-2.5 text-center">
                <div className="tnum text-[14px] font-bold text-fg">{x.v}</div>
                <div className="mt-1 text-[10px] text-dim">{x.k}</div>
              </div>
            ))}
          </div>

          <div className="mt-6 mb-3 text-[12px] font-semibold text-muted">확인된 성과</div>
          <ul className="space-y-2">
            {RECORD.map((r) => (
              <li
                key={r.label}
                className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2.5"
              >
                <div>
                  <div className="text-[13px] font-medium text-fg">{r.label}</div>
                  <div className="text-[11px] text-dim">{r.note}</div>
                </div>
                <div className="tnum text-[13px] font-semibold text-tide">{won(r.amount)}</div>
              </li>
            ))}
          </ul>

          <p className="mt-4 text-[11px] leading-relaxed text-dim">
            누적 {won(total)} 정산 · 이 기록은 계정이 바뀌어도 남습니다.
          </p>
        </div>

        <nav className="flex shrink-0 border-t border-line bg-surface">
          {["캠페인", "받은 돈", "내 기록"].map((t, i) => (
            <span
              key={t}
              className={cx(
                "flex-1 py-3 text-center text-[12px] font-medium",
                i === 2 ? "text-tide" : "text-dim",
              )}
            >
              {t}
            </span>
          ))}
        </nav>
      </div>
    </PhoneFrame>
  );
}

function Growth() {
  return (
    <Section id="growth">
      <Label>하실수록</Label>
      <H2>다음 광고 단가는 팔로워가 아니라 실적으로 정해집니다.</H2>
      <Lead>
        지금은 매번 처음부터 증명해야 합니다. DM 캡처와 인사이트 스크린샷으로요. 여기서는 한 건 끝낼
        때마다 증명이 대신 쌓입니다.
      </Lead>

      <div className="mt-14 grid items-start gap-14 lg:grid-cols-[1fr_380px] lg:gap-20">
        <div className="space-y-10">
          <div>
            <p className="text-[18px] leading-snug font-bold text-fg">
              &ldquo;전환 38건 나왔습니다&rdquo;를 증명 없이 말하지 않으셔도 됩니다
            </p>
            <p className="mt-2.5 text-[15px] leading-[1.75] text-muted">
              몇 건을 약속했고 몇 건이 확인됐는지가 광고마다 남습니다. 스크린샷은 지울 수도, 고칠 수도
              있지만 이 기록은 그렇지 않아서 상대가 그대로 믿습니다.
            </p>
          </div>

          <div>
            <p className="text-[18px] leading-snug font-bold text-fg">
              팔로워를 늘리지 않아도 단가를 올릴 수 있습니다
            </p>
            <p className="mt-2.5 text-[15px] leading-[1.75] text-muted">
              전환이 잘 나오는 분은 팔로워 3천으로도 3만인 분보다 비싸게 받습니다. 성과형에서는 그 차이가
              숫자로 보이기 때문입니다.
            </p>
          </div>

          <div>
            <p className="text-[18px] leading-snug font-bold text-fg">
              계정이 정지돼도, 저희가 없어져도 남습니다
            </p>
            <p className="mt-2.5 text-[15px] leading-[1.75] text-muted">
              플랫폼 계정 안에 갇힌 실적이 아닙니다. 다른 곳으로 옮기셔도 그대로 가져가시고, 다음 광고주에게
              그대로 보여주실 수 있습니다.
            </p>
          </div>
        </div>

        <RecordPeek />
      </div>
    </Section>
  );
}

/* ────────────────────────────── 5. 검수 ────────────────────────────── */

function Review() {
  return (
    <Section id="review">
      <Label>검수</Label>
      <H2>게시하기 전에 미리 검수받으세요.</H2>
      <Lead>
        대시보드에서 원고를 먼저 확인해 드립니다. 어디를 어떻게 고쳐야 하는지 알려드리고, 검수를 통과한
        원고는 게시하신 뒤에 번복되지 않습니다.
      </Lead>

      <BriefChecker />

      <div className="mt-14 grid max-w-4xl gap-10 border-t border-line-soft pt-10 md:grid-cols-2">
        <div>
          <p className="text-[16px] leading-snug font-bold text-fg">가이드는 광고가 열릴 때 확정됩니다</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            요구사항은 광고가 열리는 순간 확정됩니다. 검수를 통과하신 원고는 그때의 요구사항으로 판단되므로,
            나중에 조건을 바꿔 정산을 막을 수 없습니다.
          </p>
        </div>
        <div>
          <p className="text-[16px] leading-snug font-bold text-fg">만들고도 못 받는 일이 없습니다</p>
          <p className="mt-2.5 text-[14px] leading-[1.75] text-muted">
            통과하지 못할 원고에 시간을 쓰지 않으셔도 되고, 올리신 뒤에 &ldquo;우리 톤이 아니다&rdquo;라는
            말을 듣지 않으셔도 됩니다. 판단이 게시 전으로 당겨졌기 때문입니다.
          </p>
        </div>
      </div>
    </Section>
  );
}

/* ──────────────────────── 6. 수수료 · 남는 것 ──────────────────────── */

function Zero() {
  return (
    <Section id="pricing">
      <Label>수수료</Label>
      <H2>인플루언서 수수료는 0원입니다.</H2>

      <div className="mt-14 grid gap-14 lg:grid-cols-2 lg:gap-20">
        <div>
          <p className="display tnum text-[56px] text-tide md:text-[72px]">0원</p>
          <p className="mt-6 max-w-md text-[15px] leading-[1.75] text-muted">
            가입비도, 이용료도, 정산 수수료도 없습니다. 받으신 금액이 그대로 받으신 금액입니다.
          </p>
        </div>

        <div>
          <p className="text-[19px] leading-snug font-bold text-fg md:text-[23px]">
            대신 <span className="text-tide">광고주에게 받습니다.</span>
          </p>
          <p className="mt-5 text-[15px] leading-[1.75] text-muted">
            실제로 정산된 금액에만 1.5~2.5%를 받고, 미달해서 환불된 금액에는 받지 않습니다. 성사되지 않으면
            저희도 받지 않는 구조입니다.
          </p>
          <p className="mt-5 text-[15px] leading-[1.75] text-muted">
            받으시는 쪽에서 떼면 앞뒤가 맞지 않습니다. 인플루언서분들이 오지 않으면 이 구조 자체가 돌아가지
            않으니까요.
          </p>
        </div>
      </div>
    </Section>
  );
}

/* ─────────────────────────────── 6. FAQ ─────────────────────────────── */

const INFLUENCER_FAQS: Qa[] = [
  {
    q: "대금을 못 받는 일이 정말 없나요?",
    a: (
      <>
        광고가 열릴 때 대금이 별도 계좌로 옮겨지고, 목표를 채우시면 그 계좌에서 자동으로 나갑니다. 광고주는{" "}
        <strong className="text-fg">채워지지 않은 몫만 환불받을 수 있습니다.</strong> 다만 기준은 언제나
        하신 만큼입니다. 하지 않은 부분까지 보장해 드리지는 않습니다.
      </>
    ),
  },
  {
    q: "코인이나 어려운 건 몰라도 되나요?",
    a: (
      <>
        이메일 한 줄이면 시작하실 수 있습니다. 따로 배우실 것도, 설치하실 것도 없습니다.{" "}
        <strong className="text-fg">화면에는 금액과 버튼만 나옵니다.</strong> 어려운 단어는 저희가 뒤에서
        처리합니다.
      </>
    ),
  },
  {
    q: "정산받은 돈은 어떻게 빼나요?",
    a: (
      <>
        화면에서 계좌로 보내시면 됩니다. 다만 나라별로 받는 경로가 다른데,{" "}
        <strong className="text-fg">그 경로를 저희가 대신 처리해 드리지는 않습니다.</strong> 지역을 넓히는
        일은 진행 중이고, 지금 단계에서는 아직 연결 전입니다.
      </>
    ),
  },
  {
    q: "팔로워가 적은데 참여할 수 있나요?",
    a: (
      <>
        팔로워 수는 최소 자격일 뿐이고, 금액은 게시료와 성과 단가로 정해집니다. 팔로워 1,000명부터 지원
        가능한 광고가 있습니다. 규모가 작아도 전환이 잘 나오시면 성과형에서는 오히려 유리합니다.
      </>
    ),
  },
  {
    q: "게시한 뒤에 광고주가 트집을 잡으면요?",
    a: (
      <>
        그래서 게시 전에 검수받는 단계를 넣었습니다. 고쳐야 할 곳은 작성하시는 동안 알려드리고, 검수를
        통과한 원고는 게시하신 뒤에 번복되지 않습니다. 게시 여부도 광고주의 말이 아니라{" "}
        <strong className="text-fg">올라간 게시물</strong>로 확인합니다.
      </>
    ),
  },
  {
    q: "성과 판정은 누가 하나요? 그 판정을 믿어야 하나요?",
    a: (
      <>
        목표를 채웠는지는 저희가 확인하고, 금액은 자동으로 계산됩니다.{" "}
        <strong className="text-fg">지금은 저희가 그 확인을 맡고 있는 것이 사실입니다.</strong> 대신 판단
        근거를 지울 수 없는 기록으로 남기고, 이의를 제기하실 수 있게 해 두었습니다. 다음 단계에서는 확인
        권한을 여러 곳으로 나눕니다. 다만 지금의 대안이 &ldquo;계약서 쓰고, 메일 보내고, 국경 너머라
        소송도 못 하는 것&rdquo;이라는 점도 함께 봐 주시면 좋겠습니다.
      </>
    ),
  },
  {
    q: "게시물을 나중에 지우면 어떻게 되나요?",
    a: (
      <>
        게시 유지 조건이 붙은 광고는 정해진 기간을 지키셔야 잔금이 나갑니다. 며칠인지는 수락하시기 전에
        단가와 함께 적혀 있고, 그 기간이 지나면 지우셔도 정산에 영향이 없습니다.
      </>
    ),
  },
];

function Questions() {
  return (
    <Section id="faq">
      <Label>자주 묻는 질문</Label>
      <H2>불리한 질문도 그대로 답합니다.</H2>
      <Faq items={INFLUENCER_FAQS} />
    </Section>
  );
}

/* ─────────────────────────── 7. 최종 CTA + 리드 ─────────────────────────── */

function FinalCta() {
  return (
    <Section id="start">
      <div className="grid gap-16 lg:grid-cols-[1fr_380px] lg:gap-20">
        <div>
          <H2>
            성과에 따라 바로 지급되는 광고를
            <br />
            <span className="text-tide">지금 경험해보세요.</span>
          </H2>

          <p className="mt-6 max-w-xl text-[16px] leading-[1.7] text-muted">
            모집 중인 광고부터 먼저 보셔도 됩니다. 가입은 그다음에 하셔도 늦지 않습니다.
          </p>

          <ul className="mt-12 space-y-6">
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">수수료를 받지 않습니다.</strong> 받으시는 금액에서 떼지 않습니다.
            </li>
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">이메일 한 줄로 시작합니다.</strong> 따로 준비하실 게 없습니다.
            </li>
            <li className="text-[16px] leading-[1.7] text-muted">
              <strong className="text-fg">일한 기록이 남습니다.</strong> 저희가 없어져도 남습니다.
            </li>
          </ul>

          <div className="mt-12 flex flex-wrap gap-3">
            <Link href="#campaigns">
              <Button size="lg">모집 중인 광고 보기</Button>
            </Link>
            <Link href="/me">
              <Button size="lg" variant="outline">
                정산 화면 미리보기
              </Button>
            </Link>
          </div>

          <p className="mt-8 max-w-md text-[13px] leading-relaxed text-dim">
            광고주 쪽이신가요?{" "}
            <Link href="/brand" className="text-tide hover:underline">
              광고주 안내로 가기 →
            </Link>
          </p>
        </div>

        <LeadForm defaultRole="influencer" />
      </div>
    </Section>
  );
}

/* ─────────────────────────────── 푸터 ─────────────────────────────── */

function Footer() {
  return (
    <footer className="border-t border-line-soft">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-4 px-6 py-12">
        <Logo />
        <div className="ml-auto flex gap-6 text-[13px]">
          <Link href="/" className="text-muted hover:text-tide">
            모집 중인 광고
          </Link>
          <Link href="/brand" className="text-muted hover:text-tide">
            광고주
          </Link>
          <Link href="/demo" className="text-muted hover:text-tide">
            둘러보기
          </Link>
        </div>
      </div>
    </footer>
  );
}

export default function InfluencerLanding() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Campaigns />
        <Kpis />
        <Growth />
        <Review />
        <Zero />
        <Questions />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
