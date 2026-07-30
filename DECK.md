# Naru 피치덱 — 작업 인계 문서

> GASOK 2차 제출용 · 마감 2026-07-31
> 다른 세션에서 이어서 작업할 때 이 문서를 먼저 읽을 것

---

## 0. 산출물 위치

| | |
|---|---|
| Figma Slides | https://www.figma.com/slides/ruf7ecaazc1WdYv3iJ7PdK |
| fileKey | `ruf7ecaazc1WdYv3iJ7PdK` |
| 이미지 에셋 | `deck/assets/*.png` (Imagen 4 생성, 합성 인물이라 초상권 이슈 없음) |

**Figma 작업 시 필수 절차**

1. `ToolSearch`로 `mcp__figma__use_figma`, `mcp__figma__upload_assets` 로드
2. `ReadMcpResourceTool`로 `skill://figma/figma-use/SKILL.md` + `skill://figma/figma-use-slides/SKILL.md` 읽기 (필수 선행)
3. `use_figma` 호출 시 `skillNames: "resource:figma-use,resource:figma-use-slides"` 전달
4. **`appendChild` 먼저, `x`/`y` 나중** — 순서 어기면 좌표가 (−240, −240) 밀림

### 슬라이드 노드 ID

| 슬라이드 | node id | 상태 |
|---|---|---|
| 1 타이틀 | `3:2` | 디자인·카피 거의 확정 |
| 2 인과사슬 | `3:13` | Fynix 톤으로 그려는 뒀으나 **내용 재설계 필요** (§4 참조) |
| 3 시장 | `3:36` | 구 다크 디자인 — 폐기 후 재작업 |
| 4 타이밍 | `3:52` | 구 다크 디자인 — 폐기 후 재작업 |

### 업로드된 이미지 해시 (재업로드 불필요)

| 파일 | imageHash |
|---|---|
| `b_creator_filming_1.png` | `f193ea1937cc8f4b4c4a5040703f1d6f9e2b1509` |
| `c_portrait_0.png` | `f141ab015fe04762ffba97d383a78f2b230eccbe` |

Figma에서 재사용: `fills = [{ type: "IMAGE", imageHash: "...", scaleMode: "FILL" }]`

---

## 1. 디자인 시스템 (확정)

레퍼런스: [AI Finance Management SaaS Dashboard (Fynix)](https://www.behance.net/gallery/234937291/AI-Finance-Management-SaaS-UX-UI-DashboardDesign)

> 이전에 웹사이트 톤(다크 + 모노스페이스)과 matched.compounding.co.kr 톤(오프화이트 에디토리얼)을 시도했으나 **둘 다 폐기됨.**
> 다크는 "SDK 문서처럼 기술적", 오프화이트는 "텍스트·UI만 있어서 밋밋"하다는 피드백.

### 팔레트

| 역할 | HEX | RGB 0–1 |
|---|---|---|
| 배경 | `#F1F2EE` | `{ 0.945, 0.949, 0.933 }` |
| 카드 | `#FFFFFF` | `{ 1, 1, 1 }` |
| 라임 (액센트) | `#B8EC6C` | `{ 0.722, 0.925, 0.424 }` |
| 라임 라이트 | `#D0F496` | `{ 0.816, 0.957, 0.588 }` |
| 딥 포레스트 | `#10261A` | `{ 0.063, 0.149, 0.102 }` |
| 잉크 (본문) | `#101310` | `{ 0.063, 0.075, 0.063 }` |
| 그레이 | `#798073` | `{ 0.475, 0.502, 0.463 }` |
| 그레이 라이트 | `#ADB3A9` | `{ 0.678, 0.702, 0.663 }` |
| 라인 | `#E4E6E0` | `{ 0.894, 0.902, 0.878 }` |

### 타이포

- 국문: **Gothic A1** (Light / Regular / Medium / SemiBold / Bold) — Pretendard가 Figma에 없어 대체
- 라벨·숫자: **JetBrains Mono** (Medium / Regular), `letterSpacing` 8~14%
- **헤드라인은 Light + Bold 혼합** — Fynix의 시그니처 장치. `setRangeFontName`으로 뒷부분만 Bold
- 헤드라인 `letterSpacing: -3%`, `lineHeight` ≈ 폰트 크기 × 1.27

### 레이아웃 규칙

- 카드: `cornerRadius 24~28`, 그림자 `rgba(13,20,13,0.05) 0 6 20`
- 좌우 마진 140, 슬라이드 1920×1080
- 슬라이드마다 **라임 카드는 1개만** — 어디에 두느냐로 리듬을 바꿈
- 페이지 번호: 우하단 mono `NN / 17`

### 재사용 헬퍼

`use_figma` 스크립트 상단에 매번 붙일 것.

```js
function T(p, f, st, size, color, chars, x, y, w, o) {   // 텍스트
  o = o || {}; const t = figma.createText(); p.appendChild(t);
  t.fontName = { family: f, style: st }; t.fontSize = size;
  if (o.lh) t.lineHeight = { unit: "PIXELS", value: o.lh };
  if (o.ls !== undefined) t.letterSpacing = { unit: "PERCENT", value: o.ls };
  t.characters = chars;
  t.fills = [{ type: "SOLID", color, opacity: o.op === undefined ? 1 : o.op }];
  if (o.align) t.textAlignHorizontal = o.align;
  if (w !== undefined) { t.textAutoResize = "HEIGHT"; t.resize(w, t.height); }
  t.x = x; t.y = y; return t;
}
function F(p, x, y, w, h, fill, radius, name, shadow) {   // 카드 프레임
  const f = figma.createFrame(); p.appendChild(f);
  f.resize(w, h); f.fills = [{ type: "SOLID", color: fill }];
  f.cornerRadius = radius; f.clipsContent = true; f.name = name || "card";
  f.effects = shadow === false ? [] : [{ type: "DROP_SHADOW",
    color: { r: 0.05, g: 0.08, b: 0.05, a: 0.05 }, offset: { x: 0, y: 6 },
    radius: 20, spread: 0, visible: true, blendMode: "NORMAL" }];
  f.x = x; f.y = y; return f;
}
```

---

## 2. 방법론

[dkorobtsov/pitch-deck](https://github.com/dkorobtsov/pitch-deck)의 원칙을 수동 적용 중. (플러그인 미설치)

- **Narrative-first** — 헤드라인만 이어 읽어도 논리가 완성될 것. 본문은 헤드라인을 보강만 하고 새 정보 추가 금지
- **Anti-BS** — 입증 없는 수사 금지, 상향식 시장 규모만, 조작 지표 금지
- **CoVe 스트레스 테스트** — 슬라이드 확정 전 4개 관점으로 때릴 것: 회의적 VC / 도메인 전문가 / 스토리텔러 / 일반 독자

### 한국어 교정 (설치 완료)

[DaleSeo/korean-skills](https://github.com/DaleSeo/korean-skills)

- `humanizer` — 번역투, AI 어휘 과용, 구조적 단조로움 40개 패턴
- `grammar-checker` — 맞춤법·띄어쓰기
- `style-guide` — 문서 전체 어조·용어·숫자 형식 일관성 ← 17장 덱에 특히 필요

**모든 카피 확정 후 세 스킬을 순서대로 통과시킬 것.**

---

## 3. 슬라이드 1 — 확정 카피

| 위치 | 문구 |
|---|---|
| 로고 | `N` (라임 사각형) + `Naru` + `나루` |
| 헤드라인 | 신뢰에 기대던 / 인플루언서 정산을 / **온체인으로 옮깁니다** |
| 서브 | 브랜드가 자금을 먼저 예치하고, 성과가 확인되면<br>컨트랙트가 자동으로 지급합니다. 브랜드는 거부할 수 없습니다. |
| 버튼 | `라이브 데모 보기` · `컨트랙트 확인` |
| 라임 카드 | 캠페인 예치금 / 3,000,000 / KRWx · 물결 MULGYEOL / `지급 규칙 봉인 완료` |
| 크리에이터 카드 | 사진(`c_portrait_0`) + `@yuna.skin` |
| 항목 카드 | 지급 항목 — 콘텐츠 게시 150,000 · 구매 전환 1건당 12,000 · 30일 유지 보너스 80,000 |
| 스탯 1 | 브랜드의 지급 거부 가능성 → **0** → 자금이 컨트랙트에 이미 예치되어 있습니다 |
| 스탯 2 | 우리가 받는 수수료 → **1.5–2%** → 성사된 지급에만. 환불분에는 0 |
| 하단 | GIWA GASOK 2차 · 2026.07 |

### 헤드라인 결정 근거

`신뢰에 기대던 인플루언서 정산을 / 온체인으로 옮깁니다`

- **"크리에이터 이코노미"로 넓히지 않기로 결정.** 범위 부풀리기(anti-BS 위반) + 경쟁 링이 Patreon·Meta·Deel로 바뀜 + 고객이 브랜드인데 주체가 크리에이터로 뒤집힘
- **"국경 밖"은 헤드라인에서 뺐음.** 2번 슬라이드에서 받음
- **동사를 "없앤다"가 아니라 "옮긴다"로 고정.** PLANNING.md §9에서 우리는 트러스트리스가 아니라 "검증 가능한 신뢰"이고 Attestor가 단일 신뢰 지점임을 인정했음. 1번에서 "신뢰를 없앤다"고 하면 뒤에서 자기모순

---

## 4. 슬라이드 2 — 재설계안 (미확정)

현행 헤드라인 `사기는 원인이 아니라 결과다`는 CoVe에서 두 가지가 걸림.

1. **회의적 VC**: 인과 주장인데 증거가 없음 → anti-BS "입증 없는 수사 금지" 위반
2. **스토리텔러**: 첫 문제 슬라이드에 "사기"가 나오면 **사기 탐지 회사로 오인** (PLANNING.md §3.1에서 탐지 엔진은 안 만든다고 명시)

### 증거는 이미 문서 안에 있었음

PLANNING.md 33행:

> Instagram·TikTok은 paid-first 고정 수수료가 지배적. **어필리에이트가 자리잡은 YouTube는 52.9%가 성과형.**

같은 산업·같은 크리에이터·같은 브랜드인데, 이행 보증 장치(어필리에이트 네트워크)의 유무만 다르고 그게 있는 쪽에서만 성과형이 살아남음. **자연 실험에 가까운 유일한 실증.**

### A안 (추천)

| 영역 | 내용 |
|---|---|
| 헤드라인 | 이행 보증이 있는 곳에서만, **성과형이 살아남았습니다** |
| 서브 | 같은 산업, 같은 크리에이터. 차이는 어필리에이트 네트워크의 유무 하나였습니다. |
| 좌 카드(라임) | **YouTube** · 성과형 비중 **52.9%** · 어필리에이트가 이행을 보증 |
| 우 카드(흰색) | **Instagram · TikTok** · 선불 고정 수수료 지배 · 보증 장치 없음 |
| 하단 체인 | 보증 없음 → 성과형 불가 → 선불 고정 → 팔로워로 값 매김 → 가짜 37.2% → **$48억** |
| 킥커 | 사기는 원인이 아니라 결과입니다. 그래서 탐지가 아니라 지불 구조를 바꿉니다. |

`사기는 원인이 아니라 결과다`를 헤드라인에서 킥커로 내리면 프레이밍 위험은 사라지고 펀치는 남음.

### B안 (52.9% 출처를 못 찾을 경우)

헤드라인 `국경을 넘으면, 계약은 집행되지 않습니다` + 현행 가로 체인 레이아웃 유지.

---

## 5. 목차 초안 (17장, 미확정)

| # | 슬라이드 | 답하는 질문 | 핵심 |
|---|---|---|---|
| 1 | 타이틀 | 이게 뭐야 | 신뢰에 기대던 인플루언서 정산을 온체인으로 |
| 2 | 인과 사슬 | 왜 필요해 | 이행 보증이 있는 곳에서만 성과형이 살아남았다 |
| 3 | 시장 | 얼마나 큰데 | $405억 중 $48억 증발, 66.3%가 직거래 |
| 4 | 한국 타이밍 | 왜 지금·왜 한국 | K뷰티 인디 수출 급증 + 지급자가 한국 법인 |
| 5 | 타겟 | 누구를 위한 건데 | Deel은 무겁고 Refersion은 보증 안 함 |
| 6 | 스코프 | 뭘 만들고 뭘 안 만드나 | 추적 레이어가 아니라 정산 신뢰 레이어 |
| 7 | Term 모델 | 어떻게 동작해 | `지급액 = min(units, cap) × unitPrice` |
| 8 | 작동 흐름 | 돈이 어떻게 흐르나 | 예치 → 규칙 봉인 → 검증 → 자동 지급 |
| 9 | 성과 검증 | 성과는 누가 판정해 | SDK 없이 Shopify 할인코드 + 온체인 |
| 10 | 구현 현황 | 진짜 돌아가 | 컨트랙트 배포 + 웹 데모 |
| 11 | GIWA 월렛 | 왜 GIWA야 | 에어드랍 헌터가 아니라 돈 받으러 오는 해외 크리에이터 |
| 12 | 무기 2개 | 남들도 하잖아 | 이행 보증 · 이식 가능한 성과 이력 |
| 13 | 경쟁 지형 | Deel·Stripe는 | 결제가 아니라 이행 보증이 제품 |
| 14 | 수익 모델 | 어떻게 버나 | 성사된 지급의 1.5~2% |
| 15 | 팀 | 누가 하는데 | 이미 성과형 광고를 정산해온 팀 |
| 16 | 로드맵·KPI | 5개월에 뭘 | 파일럿 3트랙 · 지갑 수가 1순위 KPI |
| 17 | 클로징 | 그래서 | 한 줄 + 링크 |

**검토 중인 변경**

- 3+4를 한 장으로 합치면 16장
- 9번은 기술 상세 자료로 빼고 8번에 흡수 가능
- "정직한 한계" 장 추가 여부 — 실사 신뢰는 얻지만 덱이 길어짐
- AI 채널 내러티브(PLANNING.md §3.4)는 제외. 강력하지만 논지를 분산시킴 → 부록·Q&A용

---

## 6. 열린 이슈

| # | 이슈 | 영향 |
|---|---|---|
| 1 | **52.9% (YouTube 성과형 비중) 출처 미확인** | 2번 슬라이드 논증 전체가 이 숫자에 의존. 못 찾으면 B안으로 |
| 2 | 슬라이드 1 우하단 `1.5–2%` 카드 유지 여부 | 맥락 없이 던져지는 숫자. 후보: `9종`(캠페인 유형) / `30일`(유지 의무) / 제거 후 `0` 카드 확장 |
| 3 | `deck/assets/*.png` 11MB 커밋 여부 | 미결정 |

---

## 7. 작업 방식

사용자 요청: **슬라이드 한 장씩 논의 → 그리기 → 반복.** 배치로 여러 장 만들지 말 것.

각 장 진행 순서:

1. 그 장이 답하는 질문 하나를 특정
2. 헤드라인 후보 제시 → CoVe 4관점 스트레스 테스트 → 확정
3. 본문·수치 확정 (출처 없는 수치는 표시)
4. Figma로 그리기 → 스크린샷 확인
5. 다음 장

**주의**: 이미지 생성에 Vertex AI(Imagen 4) 사용. API 키는 사용자가 채팅으로 제공했으며 **파일에 저장하지 않음.** 필요 시 사용자에게 다시 요청할 것. (사용자에게 로테이션 권고함)

```
POST https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-generate-001:predict?key=$KEY
{"instances":[{"prompt":"..."}],
 "parameters":{"sampleCount":2,"aspectRatio":"3:4","personGeneration":"allow_adult"}}
```
