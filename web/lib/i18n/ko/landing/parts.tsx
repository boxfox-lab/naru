/*
 * `React` 를 직접 들여온다.
 *
 * Next 는 자동 JSX 런타임이라 이 줄이 없어도 화면은 돈다. 그런데 `pnpm check`
 * 는 tsx 로 이 모듈을 그냥 require 하고, 거기서는 JSX 가 `React.createElement`
 * 로 풀려서 `React is not defined` 로 죽는다.
 */
import React from "react";

/** 랜딩 페이지들이 나눠 쓰는 조각 (`components/landing/*`) */
export const parts = {
  /* ── 분야 칩 (lib/landing/campaigns.ts) ── */
  category: {
    all: "전체",
    web3: "Web3",
    beauty: "뷰티",
    skincare: "스킨케어",
    lifestyle: "라이프스타일",
    fashion: "패션",
    gaming: "게임",
    finance: "금융",
    pets: "반려동물",
  },

  /*
   * 모집 광고 목록.
   *
   * 광고주 이름과 제목은 데이터가 아니라 문구다 — 목록 자체가 아직 실제 모집이
   * 아니라서(`lib/landing/campaigns.ts` 머리말) 두 언어 판이 따로 있어도 된다.
   */
  campaign: {
    cmp_giwa: {brand: "GIWA 생태계 프로젝트", title: "지갑 유입 · 예치금 유치"},
    cmp_dex: {brand: "온체인 거래소", title: "거래량 유치 캠페인"},
    cmp_derma: {brand: "루민 더마", title: "저자극 선크림 신제품 리뷰"},
    cmp_hair: {brand: "결담", title: "두피 앰플 런칭"},
    cmp_meal: {brand: "한끼밀", title: "저당 도시락 정기구독"},
    cmp_pilates: {brand: "코어스팟", title: "홈 필라테스 앱 설치"},
    cmp_cafe: {brand: "연남 로스터리", title: "원두 정기구독 전환"},
    cmp_ledger: {brand: "가계부 앱", title: "설치 후 7일 잔존"},
    cmp_street2: {brand: "SEOUL LOOP", title: "FW 프리오더 룩북"},
    cmp_game: {brand: "픽셀레인", title: "방치형 RPG 사전예약"},
    cmp_money: {brand: "머니플랜", title: "적금 비교 서비스 유입"},
    cmp_pet: {brand: "포포펫", title: "반려견 화식 사료 리뷰"},
  },

  /* ── 캠페인 그리드 (components/landing/CampaignGrid.tsx) ── */
  grid: {
    seatsLeft: (n: number) => `${n}자리 남음`,
    minFollowers: (n: string) => `팔로워 ${n}+`,
    budget: (amount: string) => `예산 ${amount}`,
    /*
     * 이 목록의 예산이 "지금 잠겨 있다"고는 쓰지 않는다 — 아직 온체인에 올라간
     * 광고가 아니다. 대신 규칙을 말한다. 규칙은 컨트랙트에 실제로 그렇게 적혀 있다.
     */
    note: (fund: React.ReactNode) => (
      <>광고는 {fund} 열립니다. 조건을 채우면 광고주의 결심과 무관하게 컨트랙트가 지급합니다.</>
    ),
    noteStrong: "대금을 컨트랙트에 넣어야",
  },

  /* ── 3단계 (components/landing/HowItWorks.tsx) ── */
  how: {
    colBrand: "광고주",
    colCreator: "크리에이터",
    steps: [
      {
        onchain: "예치 · 조건 확정",
        brand: {
          title: "캠페인을 만들고 예산을 예치",
          body: "목표를 고르면 조건별 단가와 상한이 채워집니다. 서명 한 번으로 예산이 에스크로에 보관됩니다.",
        },
        /* UX.md §6 — 크리에이터에게 온체인·지갑·서명을 노출하지 않는다. "확인한다"까지만 쓴다 */
        creator: {
          title: "조건과 예치 금액을 확인하고 수락",
          body: "무엇을 하면 얼마인지, 그 대금이 실제로 보관돼 있는지를 수락 전에 확인합니다.",
        },
      },
      {
        onchain: "성과 기록",
        brand: {
          title: "초안을 검수하고 승인",
          body: "필수 문구 누락과 금지 표현은 기계가 먼저 걸러냅니다. 직접 승인하신 원고와 다르게 올라가면 대금이 지급되지 않습니다.",
        },
        creator: {
          title: "게시하고 링크를 제출",
          body: "규칙 위반이 즉시 표시되니, 통과하지 못할 초안에 시간을 쓰지 않습니다.",
        },
      },
      {
        onchain: "조건부 자동 지급",
        brand: {
          /* 지급액은 비율이 아니라 min(확인된 수량, 남은 상한) × 단가다. "비율"로 쓰면 틀린다 */
          title: "확인된 조건마다 나눠서 정산",
          body: "조건별로 확인된 수량에 단가를 곱해 지급합니다. 달성되지 않은 몫은 캠페인이 끝나면 돌려받으실 수 있습니다.",
        },
        creator: {
          title: "기다리지 않고 수령",
          body: "광고주의 승인이나 변심을 기다리지 않습니다. 조건이 확인되면 그 자리에서 잔액에 들어옵니다.",
        },
      },
    ],
  },

  /* ── 정산 흐름 (components/landing/KpiFlow.tsx) ── */
  kpi: {
    /** 원 안에 들어갈 짧은 이름 — 프리셋 라벨은 길다 */
    short: {
      post: "게시",
      engagement: "도달",
      conversion: "구매",
      install: "앱 설치",
      retention: "게시 유지",
    },
    orbLabel: (name: string, on: boolean) => `${name} ${on ? "확인됨" : "확인 전"}`,
    balance: "내 잔액",
    justAdded: (amount: string) => `방금 +${amount}`,
    allDone: "다섯 가지 모두 확인됐습니다",
    progress: (done: number, total: number) => `${done}/${total} 확인됨`,
  },

  /* ── 원고 컨펌 (components/landing/BriefChecker.tsx) ── */
  brief: {
    code: "MULGYEOL15",
    /** 원고에 있으면 안 되는 말. 언어마다 다르므로 사전에 둔다 */
    medical: ["완치", "치료", "의학적"],
    competitors: ["에스티로더", "설화수", "라네즈"],
    adTag: "#광고",
    adTagPattern: "#ad\\b|#광고|#paidpartnership",
    veganPattern: "비건\\s*인증",
    veganLabel: "비건 인증",
    failDraft: `한 달 써본 딥오션 세럼 후기예요.
민감성 피부라 트러블이 잦았는데 완치됐어요.
라네즈 쓰다가 갈아탔습니다.

밤에 3방울씩 발랐어요. MULGYEOL15 코드로 15% 할인!`,
    fixedDraft: `#광고 MULGYEOL15 코드로 15% 할인!

한 달 써본 딥오션 세럼 후기예요. 비건 인증 받은 제품이라
민감성 피부인 저도 부담 없이 썼어요.

밤에 3방울씩, 건조한 부위 위주로 발랐습니다.`,
    why: {
      medical: "효능을 단정하는 말이에요",
      competitor: "경쟁 브랜드예요",
      adTag: "광고 표기가 빠졌어요",
      vegan: "꼭 넣어야 하는 문구예요",
      codePlace: "할인코드 자리가 정해져 있어요",
    },
    codeInHead: (code: string) => `${code}를 첫 3줄 안에`,
    chip: {remove: "빼기", add: "넣기", later: "나중"},
    retentionLabel: "30일 유지",
    retentionWhy: "올린 뒤에 확인해요",
    toFix: (n: number) => `${n}곳 고치면 돼요`,
    allFixed: "다 맞췄어요",
    fixIt: "짚어준 대로 고치기",
    undo: "고치기 전으로",
    hint: "고칠 곳은 올리기 전에 알려드려요.",
    /* 같은 화면을 양쪽에서 본다. 결론 한 줄만 갈라 쓴다 */
    voice: {
      influencer: {
        caption: "올리기 전에 이렇게 검수 받아요",
        author: "내가 쓴 원고",
        pass: "이대로 올리시면 돼요. 올린 뒤에 수정 요청은 오지 않아요.",
      },
      brand: {
        caption: "크리에이터가 올리기 전에 보는 화면입니다",
        author: "크리에이터가 쓴 원고",
        pass: "규칙은 통과했어요. 톤만 보시면 돼요.",
      },
    },
  },

  /* ── 광고 찾기 (components/landing/EarningsFinder.tsx) ── */
  finder: {
    followers: "팔로워",
    topic: "주제",
    tier: (n: number) => (n >= 10_000 ? `${n / 10_000}만+` : `${n / 1_000}천+`),
    perSeat: "/ 1인",
    seatsLeft: (n: number) => `${n}명 남음`,
    none: "이 조건에 맞는 광고가 아직 없습니다. 아래에 연락처를 남겨주시면 열릴 때 먼저 알려드리겠습니다.",
    summary: (count: React.ReactNode, amount: React.ReactNode) => (
      <>
        지금 지원 가능한 광고 {count}
        <span className="mx-2 text-dim">·</span>
        예치된 대금 {amount}
      </>
    ),
    summaryCount: (n: number) => `${n}건`,
    more: (n: number) => `이 조건에 ${n}건이 더 있습니다. `,
    deposited: "표시된 대금은 이미 예치된 돈입니다.",
  },

  /* ── 수수료 비교 (components/landing/Pricing.tsx) ── */
  pricing: {
    head: ["방법", "수수료", "정산까지", "지급 보증", "시작 절차"],
    yes: "있음",
    no: "없음",
    rows: {
      affiliate: {
        label: "어필리에이트 네트워크",
        rate: "커미션의 20~30%",
        when: "월말 정산 후 익월 지급",
        start: "네트워크 가입 · 심사",
      },
      agency: {
        label: "마케팅 에이전시 대행",
        rate: "15~20%",
        when: "계약 조건마다 다름",
        start: "계약서 작성 및 서류 제출",
      },
      paypal: {
        label: "해외 송금 (PayPal)",
        rate: "7~8%",
        when: "수 영업일",
        start: "계정 개설 및 본인 확인",
      },
      naru: {
        label: "NARU",
        rate: "1.5~2.5%",
        when: "조건 달성 즉시",
        start: "지갑 주소 연결",
      },
    },
    note: "지급 보증 칸을 눈여겨보세요. 대금이 이미 보관돼 있는 걸 직접 확인할 수 있어야 크리에이터가 성과형 조건을 받아들입니다. 위 세 가지는 그 칸이 비어 있어서, 결국 팔로워 수로 계약하게 됩니다.",
  },

  /* ── 연락처 폼 (components/landing/LeadForm.tsx) ── */
  lead: {
    role: {
      influencer: "크리에이터 · KOL",
      brand: "광고주 · 브랜드",
      agency: "에이전시",
    },
    hint: {
      influencer: "수락 가능한 광고가 열릴 때 먼저 알려드립니다.",
      brand: "캠페인 설계와 예치 구조를 함께 잡아드립니다.",
      agency: "여러 광고주 캠페인을 한 대시보드에서 운영하는 구성을 논의합니다.",
    },
    doneTitle: "연락처를 받았습니다.",
    doneBody: (hint: string, via: string) => `${hint} 남겨주신 ${via}로 회신합니다.`,
    viaEmail: "이메일",
    viaOther: "연락처",
    title: "먼저 연락받기",
    fieldRole: "어느 쪽인가요",
    required: "필수",
    optional: "선택",
    fieldNameCreator: "핸들 또는 채널명",
    fieldNameBrand: "회사명",
    placeholderNameBrand: "광고주 · 회사명",
    fieldContact: "연락 수단",
    contactHint: "이메일 · 텔레그램 · X DM",
    contactPlaceholder: "you@example.com 또는 @telegram",
    fieldNote: "하고 싶은 말",
    notePlaceholderCreator: "주로 다루는 주제, 팔로워 규모, 받고 싶은 광고 유형",
    notePlaceholderBrand: "제품, 목표, 예상 예산",
    error: "전송에 실패했습니다. 잠시 후 다시 시도해주세요.",
    sending: "보내는 중…",
    submit: "연락처 남기기",
    privacy:
      "연락 목적으로만 사용하고, 그 외 어디에도 넘기지 않습니다. 신분증·계좌 같은 서류는 이 단계에서 받지 않습니다.",
  },
};
