# NARU 디자인 시스템 (2026-10-15)

피그마 `7jLXWav7korEr7AEAhkvx2` 의 **`🎨 NARU Design System`** 페이지가 원본이다. 이 문서는 길잡이다.
기반은 웹 `web/styles/globals.css` (딥 포레스트 그린 + 라임). 새 색을 만들지 않고 거기서 넓혔다.

## 원칙

1. **테두리 대신 여백** — 선은 입력칸 포커스에만. 덩어리는 그림자(Elevation)와 눌린 바탕(`bg/sunken`)으로 나눈다
2. **화면당 주인공 하나** — 큰 숫자 하나(`Number XL`), Primary 버튼 하나(하단 고정)
3. **문장은 한 줄** — 길어지면 "어떻게?" 뒤로 접는다
4. **상태는 칩** — 색 상자를 쌓지 않는다. `Chip` 과 금액 색으로 말한다 (적립 = 초록 금액, 거절 = 회색 금액 + 빨간 칩)
5. **색에는 뜻** — 라임 = 돈이 들어온다(받기 판, 화면당 하나 — **대시보드에만 둔다.** 받기는 토큰 단위라 `/api/claim` 서명 한 번에 모든 캠페인 적립분이 나간다. 미션 모달에는 받기 안내를 두지 않는다 — 금액 색과 `적립됨` 칩으로 충분하다) · 초록 = 확정 · 빨강 = 고칠 것 · `project/*` = 그 프로젝트

## 토큰

| | |
|---|---|
| 변수 `NARU / Color` | `bg/*` · `line/*` · `fg/*` · `brand/*` · `status/*` · `project/*`(프로젝트마다 바뀌는 한 칸) · `social/*` |
| 변수 `NARU / Size` | `space/2~64` · `radius/sm 10 · md 14 · lg 22 · xl 28 · full` |
| 글자 `NARU/*` | Display 30 · Title L 24 · Title M 19 · Heading 16 · Body L/Body/Body S · Caption 13 · Label 12 · Number XL 40~S 13 · Mono |
| 효과 | Elevation 1 Card · 2 Sheet · 3 Float |

서체: 실제는 Pretendard. 피그마에 없어 같은 계열인 Noto Sans KR(한글) + Inter(숫자)로 대신한다.

## 컴포넌트

`Button`(Primary · Lime · Soft · Ghost · Disabled × L 52 · M 44 · S 34, 알약) · `MissionIcon`(템플릿 11 × L/S) ·
`Chip`(7톤) · `Field`(Default · Filled · Focus · Error · Disabled) · `PillRow` · `CheckItem`(Pending · Pass · Fail) ·
`InlineMessage`(5톤) · `ListRow` · `SheetHeader` · 아이콘 26개(선 1.75)

패턴(컴포넌트 아님): **정보 묶음** — `bg/sunken` 22 라운드 판 하나에 라벨/값 행을 쌓는다. 행마다 판을 따로 두지 않는다.

## 적용된 시안

`📱 미션 상세 v2` — 트윗(진행 가능 · 거절 · 적립됨) · 온체인(다른 지갑) · 친구 초대(3명 초대함).
`📱 미션 상세 v1 (폐기 예정)` 과 `🖥 Desktop` 대시보드는 아직 옛 팔레트다.

## 대시보드 v2 (`🖥 대시보드 v2` 페이지 · 2026-10-15)

데스크톱 4장 · 모바일 1장. 프로젝트 페이지(`pages/[slug].tsx`)를 다시 그린 것이다.

- 참여 중 · 받을 보상 있음 / 로그인 전 · 초대 링크로 옴 / 받을 보상 없음 / 시즌 참여 전 / 모바일 · 참여 중
- 왼쪽 700: 프로젝트 머리(로고 · 이름 · 소개 · `@핸들 · 홈페이지 ↗ · 텔레그램 ↗` 회색 한 줄 — 링크 버튼 없음, `SCREENS-PROJECT.md` §2.7) → 지금 할 수 있는 미션(2열 카드) → 끝냈거나 닫힌 미션(한 판에 줄로). 오른쪽 380: 내 계정 → 받기 판(라임, 화면에 하나) → 순위
- 카드에는 상태 칩만 둔다. 행동(트윗 쓰기 · 주소 넣기 · 확인)은 누르면 뜨는 미션 모달에서 한다
- 원래 시안의 프로젝트 전환 줄(Nova Perps · Pulse "예시")과 파트너십 미션 칸은 지어낸 데이터라 뺐다

코드와 달라지는 것 — **2026-10-15 구현했다** (`pages/[slug].tsx` · `components/project/*`):

1. 미션을 항목 순서가 아니라 상태로 나눈다 (할 수 있음 / 적립됨 · 대기 · 소진)
2. `MissionActions` 가 카드 안에 펼쳐져 있던 것을 모달(`?m=<termId>`)로 옮긴다
3. `ClaimBanner` 를 위 띠에서 오른쪽 열(모바일은 프로젝트 머리 바로 아래)로 옮긴다
4. `SeasonGate`(로그인 · 초대자 안내)는 미션 목록 위 띠로 그대로 둔다
