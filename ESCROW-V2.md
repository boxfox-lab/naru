# 에스크로 v2 1단계 — 적립과 받기 (2026-10-08 · 점검 반영 r2 · **배포됨**)

> **상태 (2026-10-08)** — 컨트랙트 배포 · verify (`DEPLOY.md` §에스크로 v2) · 웹 · 색인 서버 전환 · 시즌 1 을 v2 #1000000 으로
> 예치(560,000 NPT · 6 미션) · v1 `setPaused(true)` · v1 #15 내림까지 끝났다.
> **남은 것**: 실체인 관통(사람 손 — X 글 · 지갑 서명) · `/me` 화면의 받기(지금은 프로젝트 페이지에만) ·
> `attestor/` CLI(아직 v1 `pay`) · 광고주 화면의 적립 / 받기 구분 문구 · `PROTOCOL.md` · `ARCHITECTURE.md` 의 v2 반영.

증명이 들어오면 **적립**되고, 사람이 원할 때 **받는다**. 지금(v1)은 서버가 증명을 발급한 뒤 `pay()` 를
따로 불러 토큰을 지갑까지 보낸다. 이 문서는 그걸 바꾸는 설계다.

`PRIVACY.md` 의 v2 와 뼈대가 같다 — 리졸버로 적립, 출금은 따로. 거기서 **비공개 층(ZK 쪽지 · 명단 트리 ·
매시 묶음)을 뺀 것**이 1단계다. 비공개는 2단계로 이 컨트랙트 위에 업그레이드로 얹는다 (§10).

> **r2 (2026-10-08)** — 컨트랙트 설계 점검 · 코드베이스 영향 점검 두 갈래를 반영했다. 바뀐 곳은 §3 전체 ·
> §4 · §7 · §8 · §9. r1 에 있던 틀린 말 셋을 고쳤다: "서버 중복 방지가 필요 없어진다"(아니다 — 이제 체인이 한다,
> §3.5) · "지급 1건 = tx 2개"(평판 모집은 최대 4개) · "`(에스크로, id)` 로 구분"(id 대역을 나눈다, §7).

---

## 1. 왜 바꾸나

| v1 지금 | 문제 |
|---|---|
| 지급 1건 = 서버 tx 2~4개 (크리덴셜 → `joinCampaign` → `attest` → `pay`) | 사이에서 실패하면 **"증명은 있는데 돈은 안 나간" 상태**가 생긴다. 그걸 줍는 장부 · 5분 청소 · 죽은 증명 처리가 다 이것 때문에 있다 |
| 같은 일에 증명이 두 장이면 두 번 나간다 | 컨트랙트는 증명 uid 재사용만 막는다. "이 글로 이미 줬나"는 서버 기억뿐이다 (2026-10-08 리뷰 H1) |
| 서버가 토큰을 지갑까지 밀어 넣는다 | 사용자가 기대한 구조가 아니다 — "증명이 들어오면 받을 수 있게 풀린다" |
| `Paid` 한 줄에 주소 · 캠페인 · 금액 · 시각 | `PRIVACY.md` L5 |

## 2. 바뀐 흐름

```
판정 ─▶ 서버가 증명 발급 (EAS attest, 1 tx)
          └─ EAS 가 같은 tx 안에서 에스크로(리졸버)를 부른다
               └─ 조건 · 중복(workId) 확인 → 통과하면 그 사람 잔고에 적립 (토큰은 금고에 그대로)
                  안 맞으면 발급 자체가 되돌려진다

사람이 원할 때 ─▶ 받기 (claim) ─▶ 금고에서 지갑으로
```

- 증명과 적립이 한 tx 다. **"증명만 있고 돈은 없는" 상태가 없다**
- **같은 일은 체인이 한 번만 적립한다** (§3.5 `workId`). 서버 기억에 기대지 않는다
- 상한 · 예산 · 중복에 막히면 발급 tx 가 실패한다. 서버는 그 자리에서 알고 다음 항목으로 넘어간다. 죽은 증명이 안 남는다

---

## 3. 컨트랙트 — `contracts/CampaignEscrowV2.sol`

**새로 배포한다** (`PRIVACY.md` §11). UUPS 프록시. 저장소는 **ERC-7201 이름공간**으로 둔다 — v1 레이아웃을
베낄 이유가 없고, 2단계에서 트리 · 쪽지를 덧붙이기 쉽다. v1(#0~#15)은 그대로 두고 v1 경로로 끝까지 돈다 (§7).

### 3.1 리졸버 — 지켜야 할 것 (점검 CRITICAL 둘)

1. **EAS 만 부를 수 있다.** EAS 의 `SchemaResolver` 를 상속한다 (`onlyEAS` · 불변 `_eas`, 프록시 뒤에서도 된다).
   직접 부를 수 있으면 누구나 `attester = 우리 어테스터` 인 가짜 `Attestation` 을 넣어 잔고를 만든다.
   **에스크로를 직접 부르는 테스트**로 막혔는지 확인한다
2. **스키마를 먼저 가른다.** 스키마 등록은 누구나 할 수 있고(`GiwaEasPermissionless.t.sol`) 리졸버로 우리 프록시를
   지정할 수도 있다. `onAttest` 는 **등록된 스키마 → 처리 종류** 표(소유자가 관리)를 먼저 보고, 없으면 `false`
3. **`onRevoke` 는 언제나 `false`.** 스키마는 철회 불가로 등록하고, 철회 시도도 되돌린다
4. **발급자 = 그 캠페인의 어테스터**가 아니면 `false`. 위임 발급(`attestByDelegation`)도 서명자가 발급자라 같은 규칙이다
5. `isPayable = false` · `expirationTime != 0` 거부 · 적립은 `recipient == 0` 거부 · `abi.decode` 로 읽는다
6. **리졸버 안에서 밖을 부르지 않는다** (EAS 읽기 `getAttestation` 만 — 사전승인 확인)

⚠️ 리졸버는 스키마에 **영원히 고정**된다. 그래서 프록시 주소가 리졸버여야 하고, 프록시를 버리면 스키마도 버린다.
처리 종류 표를 두는 이유가 이것이다 — 2단계에서 새 스키마(이름 없는 참여 · 묶음 적립)를 붙이고 1단계 스키마는 끈다.

### 3.2 저장소

```solidity
/// @custom:storage-location erc7201:naru.escrow.v2
struct Layout {
  address eas; address attestor;                       // 기본 어테스터 (캠페인별로 덮어쓸 수 있다)
  uint256 nextCampaignId;                              // 1_000_000 부터 (§7)
  bool pausedCreate; bool pausedAccrue; bool pausedClaim;
  mapping(bytes32 => uint8) schemaKind;                // 0 없음 · 1 참여 · 2 적립 · 3 위반 …
  bytes32 preApprovalSchema;
  mapping(uint256 => Campaign) campaigns;              // funded · accrued · refunded 를 따로 센다
  mapping(uint256 => mapping(uint256 => Term)) terms;  // schema · verifier 칸이 없다
  mapping(uint256 => mapping(uint256 => mapping(address => uint128))) unitsAccrued;
  mapping(uint256 => mapping(address => bool)) joined;
  mapping(uint256 => mapping(address => bool)) allowlisted;
  mapping(uint256 => mapping(address => bool)) frozen;            // 적립만 막는다 (§3.7)
  mapping(uint256 => mapping(bytes32 => bool)) workUsed;          // ★ 같은 일은 한 번 (§3.5)
  mapping(bytes32 => bool) violationUsed;                         // 위반 증명 재사용 방지
  mapping(address => mapping(address => uint256)) claimable;     // ★ 사람 → 토큰 → 잔고
  mapping(address => uint256) owed;                               // 토큰별 적립됐지만 안 받은 합
  mapping(address => uint256) nonces;                             // 서명 받기 (§3.6)
}
```

- **잔고는 토큰별**이다(r1 은 캠페인별). 동결이 이미 적립된 돈을 건드리지 않으므로(§3.7) 캠페인별로 나눌 이유가 없고,
  2단계 출금은 캠페인을 모른다. 받기 한 번에 토큰 하나
- 환불은 `refunded` 를 따로 센다. v1 처럼 `released = funded` + `cancelled = true` 로 덮지 않는다 — 받기가 `cancelled` 를 보면
  환불된 캠페인의 적립분을 못 받게 된다

### 3.3 캠페인 · 항목 — v1 에서 그대로
예치 · 마감 · 청구 유예 · 분쟁 기간 · 1인 상한(0 = 무제한) · 예산 절삭 · 사전승인 · `addTerm` · `topUp` · 수수료 토큰 방어(`_pullExact`).

**빼는 것**: `pay()` · `joinCampaign()` · `revokeJoin()` · `Access.Open` · 커스텀 `verifier` · Dojang · `requireVerifiedBrand` ·
항목별 `schema`(적립 스키마는 처리 종류 표 하나) · `usedAttestation`(→ `workUsed` · `violationUsed`).

### 3.4 참여

| 모집 | 참여 근거 | 적립 때 보는 것 |
|---|---|---|
| 평판 (`Reputation`) | 우리 어테스터의 **참여 증명** (데이터 `campaignId · score · followers · categoryCount · category · platform`). 리졸버가 문턱과 비교 | `joined` |
| 지정 (`Allowlist`) | 광고주의 `addToAllowlist` tx. 참여 증명 없음 | `allowlisted` |

- 마감 뒤 · 취소된 캠페인은 참여 거부 (v1 은 안 막았다)
- **신뢰가 옮겨 간다 — 적어 둔다:** v1 은 크리덴셜 발급자(`credentialAttestor`)와 성과 발급자가 따로였고 크리덴셜 나이(`maxAge`)를
  봤다. v2 는 같은 어테스터가 문턱 통과를 선언한다. 참여 시점에 서버가 X 를 읽고 바로 발급하므로 나이 검사는 의미가 없어서 뺀다.
  자격이 나중에 사라지는 경우(`revokeJoin`)도 뺀다 — 이미 적립된 돈은 그 사람 것이다

### 3.5 적립

데이터: `campaignId · termId · units · workId · snapshotHash · conditionHash · observedValue · sourceKind · observedAt`

1. 발급자 · 캠페인 범위 · 일시정지 · 취소 · 청구 기간 · 참여(또는 지정) · 동결 · 사전승인(v1 `_verifyPreApproval` 그대로 — 스키마 · 발급자 · 수신자 · 철회 여부 · `briefHash`)
2. **`workUsed[campaign][workId]` 이면 되돌린다** — 같은 일은 캠페인 안에서 한 번만. `workId` 는 서버가 만든다:
   | 미션 | workId |
   |---|---|
   | 트윗 · 원고 게시 | `keccak("post:" + 글 id)` |
   | 게시 유지 | `keccak("keep:" + 글 id)` |
   | 초대 (같은 기준의 초대 항목 묶음 전체에서 한 번) | `keccak("ref:" + 글 id)` |
   | 친구 유지 보너스 | `keccak("refkeep:" + 글 id)` |
   | 참여 보상 · 텔레그램 | `keccak("join:" + 주소)` · `keccak("tg:" + 주소)` |

   캠페인 단위라서 **초대 묶음(상한 10 항목 + 무제한 항목)을 건너다니는 중복**도 체인이 막는다
3. 1인 상한 · 예산: **남은 자리가 0 이면 되돌리고, 있으면 v1 처럼 자른다.** 실제 적립액은 이벤트에 싣는다 — 증명의 `units` 와 다를 수 있다
4. `unitsAccrued` · `spent` · `accrued` · `claimable[who][token]` · `owed[token]` · `workUsed`
5. `Accrued(campaignId, termId, who, amount, uid)`

⚠️ `multiAttest` 로 여러 건을 한 번에 내면 한 건이 막혀도 묶음 전체가 되돌려진다. 서버는 **한 건씩** 낸다 (2단계 묶음은 회로가 미리 거른다).

### 3.6 받기

```solidity
function claim(address token, address to) external;                     // 내 잔고를 to 로
function claimBySig(address who, address token, address to,
                    uint256 deadline, bytes calldata sig) external;    // EIP-712 서명 — 릴레이어가 대신 낸다
```

- **`claimFor` 는 없다** (점검 H5): 남이 받을 주소를 정할 수 있으면 "본인이 고른 지갑"이 깨진다. 가스 없는 사람은
  서명만 하고 릴레이어(우리 서버)가 낸다 — 받을 주소는 서명 안에 있다
- `nonReentrant` · 잔고를 0 으로 만든 뒤 보낸다 · `to == 0` 과 `to == 에스크로` 거부 · 0 이면 되돌린다
- **`cancelled` · 환불 여부를 보지 않는다.** 적립된 돈은 그 사람 것이다
- `Claimed(who, token, to, amount)` — `who` 와 `to` 가 공개로 이어진다. 2단계가 끊는다

### 3.7 동결 — 적립만 막는다 (점검 H3)

v1 동결은 앞으로의 `pay` 만 막았다 — 이미 나간 돈은 못 건드렸다(`PROTOCOL.md` §6.1). v2 도 같은 뜻으로 둔다:
**동결은 그 사람의 그 캠페인 적립을 막고, 이미 적립된 잔고는 건드리지 않는다.**

- 받기까지 막으면 `unfreeze` 가 소유자 전용이고 받기에 기한이 없어서 돈이 **주인 없이 영원히** 묶일 수 있다.
  광고주가 어테스터를 자기로 두면 분쟁 기간을 우회해 언제든 묶을 수도 있다. `PRIVACY.md` §5.3 ("이미 적립된 쪽지는 회수하지 않는다")과도 맞는다
- `dispute`(광고주, 분쟁 기간 안) · `freezeForViolation`(어테스터, 위반 증명 — `violationUsed` 로 재사용 방지) · `unfreeze`(소유자)
- 어테스터 키를 도둑맞으면 그 키로 적립하고 바로 받을 수 있다 — v1 과 같다(즉시 `pay`). 막는 건 키 관리다 (§8 D5)

### 3.8 환불 · 일시정지 · 업그레이드

- `refundUnreleased`: 유예가 지나면 `funded − accrued − refunded` 를 광고주에게. `refunded` 를 올리고 `cancelled` 를 켠다 — 적립은 막히고 받기는 된다
- **일시정지 셋**: 만들기 · 적립 · 받기. 소유자. 사고 때 적립·받기를 멈출 수 있어야 한다 (v1 은 만들기만 멈췄다)
- 소유자는 업그레이드할 수 있다 = 금고를 비울 수 있다. **안 받은 돈이 금고에 머무르는 시간이 길어지므로** 소유자를 멀티시그 + 타임락으로 옮긴다 (§8 D5)

### 3.9 불변식 (forge — 퍼즈 · 불변식 테스트로)

1. **토큰별 지급 능력**: `balanceOf(token) ≥ Σ_{그 토큰 캠페인} (funded − accrued − refunded) + owed[token]`
2. 캠페인: `accrued == Σ_t spent_t` · `spent_t ≤ budget_t` · `accrued + refunded ≤ funded`
3. `owed[token] == Σ_who claimable[who][token]`
4. 같은 `workId` 는 캠페인 안에서 한 번만 적립된다 (초대 묶음 포함)
5. 1인 상한 · 예산을 넘는 적립 없음
6. 리졸버: EAS 가 아닌 호출 · 모르는 스키마 · 남의 발급자 · 철회 → 전부 되돌림 / `false`
7. 동결 중 그 캠페인 적립 불가, 받기는 된다 · 환불 뒤에도 받기는 된다
8. 마감 뒤 참여 불가 · 청구 기간 뒤 적립 불가
9. 받기는 재진입할 수 없다 (악성 토큰 테스트)
10. **살아 있음**: 적립된 돈은 언제나 받을 수 있다 (동결 · 환불 · 취소와 무관)

---

## 4. 서버 (`web/`)

| 지금 | 바뀐 뒤 |
|---|---|
| `payOnchain` = (크리덴셜 + `joinCampaign`) + attest + pay | **attest 한 번** (적립 스키마, `revocable: false`, `workId` 포함). 실패 = 적립 안 됨 |
| `joinOnchain` = 크리덴셜 + `joinCampaign` | **참여 증명 한 번** (평판 모집). 지정 모집은 광고주 tx 뿐 |
| `attest()` 가 `revocable: true` 고정 | 인자로 받는다 — 철회 불가 스키마에 `true` 를 보내면 EAS 가 되돌린다 |
| 장부: 지급 실패 청소 · 죽은 증명 · `alreadyAttested` 중복 검사 | **v2 에는 필요 없다** — 중복은 `workId`, 실패 상태는 없다. 초대 목록 · 유지 보너스 근거 찾기는 **`Accrued` 이벤트 + 적립 증명**으로 옮긴다 |
| 초대: 상한에 막히면 죽은 증명 표시 후 다음 항목 | 발급이 되돌려지면 (`UnitCapReached` · `TermBudgetExhausted`) 바로 다음 항목. `workId` 가 묶음 전체를 지키므로 잠금은 가스 아끼는 앞단으로만 남는다 |
| 초대 재판정 대기열 (메모리) | **남는다** — 신원 · 참여를 못 읽어 판정 자체를 못 한 경우. 서버 디스크 파일로 |
| 오류 코드 (`REVERT_CODES`) | v2 오류는 발급 tx 에서 나온다. 새 표 |
| `/api/telegram/claim` | 이름을 `/api/telegram/verify` 로 — `claim`(받기)과 헷갈린다 |
| 받기 대납 | `POST /api/relay/claim` — 서명을 받아 `claimBySig` 를 낸다 (가스 우리) |

`access === 2`(평판)로 갈리는 곳이 여럿이다 — `/api/join` · `payout.ts` · `mission/status.ts` · `telegram` · `payReferral` · `noAutoJoin`.
v2 에서 `Open` 이 없으므로 "참여 없이 지급" 경로를 정리한다.

## 5. 화면

**미션(`/[slug]`)**
- 카드: "받음" → **"적립됨"**. 머리에 **"받을 수 있는 NPT 1,600 · 받기"** — 지갑 tx, 가스가 없으면 서명만 하고 우리가 낸다
- 순위표: `Paid` → `Accrued` 로 센다 (번 만큼. 받았는지와 무관)

**광고주 · KOL 캠페인 (r1 에 없던 것)** — 지금 광고주 상품 전부가 `pay` 를 전제한다:
- 예치(`fund.ts` `toChainTerms`): 항목에 스키마 · 검증자 칸이 없다. 모집 선택에서 `Open`(`TargetStep` "누구나")을 뺀다
- 환불 · 관리(`MANAGE_ABI` · `/app/c/[id]` · `billing`): `released` → `accrued`, 남은 예산 계산
- 지급 기록이 `payTx` 를 전제한다 (`reducer.ts` · `postSubmission.ts` · `ParticipantCard` · `remotes`): "적립됨 (uid)" 로
- `/me/earnings` · `OnchainPanel`: `Paid` → `Accrued` + `Claimed`, "받기"
- ⚠️ **원칙 충돌**: `PROTOCOL.md` §8 "인플루언서 트랜잭션 0" · 광고주 페이지 "항목이 확인되면 바로 지급". KOL 이 받기를 해야 한다 → **§8 D1**

## 6. 색인 서버 (`backend/`)

- 에스크로 줄기를 **둘**로: `escrow`(v1, 지금 커서) + `escrow-v2`(새 주소 · 시작 블록). 주소를 바꾸면 v1 을 처음부터 다시 읽고 v1 을 잃는다
- 새 표: `accrual` (`Accrued`) · `claim` (`Claimed`). 참여는 v1 `Joined` 와 같은 표에 (id 대역이 안 겹친다)
- 순위표: `Paid`(v1) + `Accrued`(v2) 합산 · `/v1/payouts` 도 둘 다
- 색인 스키마에 적립 · 참여 스키마 추가 (`SCHEMA_UIDS`)

## 7. v1 과 같이 사는 기간

- **v2 캠페인 id 는 1,000,000 부터** (`nextCampaignId` 초기값). id 가 겹치지 않으므로 지금 코드의 id 키(캠페인 메타 어테스테이션의
  `campaignId` · URL `/me/c/chain_N` · API `campaignId` · 색인 표 · 잠금 이름 · localStorage)를 **하나도 안 바꾼다**.
  `escrowFor(id)` 한 함수가 주소를 고른다 (`onchain.ts` · `attestor.ts` · `fund.ts` · 장부 · 도구). 목록은 두 대역을 돈다
- v2 를 띄우면 **v1 `setPaused(true)`** — 새 v1 캠페인을 못 만들게. 기존 v1 캠페인의 지급 · 환불은 그대로 된다
- v1 이 전부 끝나면(마지막 유예 + 환불) v1 경로(`pay` · 장부 · 청소)를 지운다
- 사전승인 증명은 `briefHash` 로만 묶여 있어 v1 승인이 같은 해시의 v2 항목에도 통한다 — 같은 광고주 · 같은 원고 규칙이면 의도와 맞다. 적어 둔다

## 8. 정한 것 (2026-10-08 · 사용자 결정)

| # | 결정 |
|---|---|
| **D1** | **KOL(광고주) 캠페인도 받기 구조다.** `PROTOCOL.md` §8 "인플루언서 트랜잭션 0" 은 "가스 0 · 받기 서명 한 번"으로 고친다 (`claimBySig` + 릴레이) |
| **D2** | **정산 자산은 광고주가 고른다.** 캠페인마다 광고주가 원하는 토큰으로 예치하고 그걸로 적립 · 받기. 잔고는 토큰별로 쌓인다(§3.2). `PRIVACY.md` §5.2 "정산 토큰 하나" 는 버린다 — 2단계 쪽지에 토큰 칸을 넣는다 |
| D3 | 안 받은 잔고에 **기한 없음** |
| **D4** | **시즌 1 도 v2 로 한다.** v2 를 띄우면 시즌 1 을 v2 에 새로 예치하고, v1 #15 는 화면 · 지급에서 내린다 (예치금은 유예 뒤 환불). #15 에서 이미 받은 사람(참여 보상 1건)은 v2 에서 다시 받을 수 있다 — 테스트넷 · 1명이라 그대로 둔다 |
| D5 | 테스트넷이라 **v2 소유자 키를 새로 만든다** (멀티시그 · 타임락 없음). 메인넷 전에 멀티시그 + 타임락으로 옮긴다. 어테스터는 지금 키(Jenkins)를 그대로 쓴다 |
| D6 | 받을 지갑: 기본 로그인 지갑, 다른 주소도 된다 |

## 9. 작업 순서

| # | 작업 | 위치 | 크기 |
|---|---|---|---|
| E1 | `CampaignEscrowV2` — 리졸버(참여 · 적립 · 위반) · 받기 · 서명 받기 · 동결 · 환불 · 일시정지 셋 · 불변식 · 퍼즈 | `contracts/` · `test/` | 대 |
| E1r | **보안 · 가스 리뷰** (돈이 사는 곳) — 포크에서 GIWA EAS(`1.4.1-beta.3`) 실제 동작 확인 포함 | — | 중 |
| E2 | 배포 스크립트 · 스키마 셋 등록(리졸버 = 프록시, 철회 불가) · verify · v1 `setPaused` · 로컬 포크(`dev-chain.sh`) | `script/` | 소 |
| E3 | 서버: `escrowFor` · 발급 한 번 · 참여 증명 · `workId` · 되돌림 → 다음 항목 · 대기열 파일 · 릴레이 받기 · 오류 표 | `web/lib/` · `web/pages/api/` | 대 |
| E4 | 색인 서버 줄기 둘 · `Accrued` · `Claimed` · 순위표 합산 | `backend/` · `web/lib/server/indexer.ts` | 중 |
| E5 | 화면: 미션 받기 · 순위표 · 광고주 예치 · 관리 · 정산 · `/me` · 사전 문구 | `web/` | 대 |
| E6 | 도구 · 테스트: `newSeasonCampaign` · `newPointCampaign` · `addSeasonTerms` · `setBrandInfo` · `e2eSeason` · `attestor/` CLI · `test/flow.mts` | `web/tools/` · `attestor/` | 중 |
| E7 | 실체인 관통: v2 시즌 예치 → 참여 → 트윗 적립 → 초대 적립 → 받기 · 서명 받기 | — | 소 |
| E8 | 문서: `DEPLOY.md` · `PROTOCOL.md` · `ARCHITECTURE.md` · `UX.md` · `PRIVACY.md` · `CLAUDE.md` · `MISSIONS.md` · `/docs` · 광고주 페이지 문구 | — | 중 |

## 10. 2단계 — 비공개 (`PRIVACY.md`)

이 컨트랙트 위에 업그레이드로 얹는다: 명단 트리 · 쪽지 트리 · 매시 묶음 적립 · ZK 출금. 처리 종류 표에 새 스키마
(이름 없는 참여 · 묶음 적립)를 붙이고 1단계 스키마를 끈다. **공개 잔고(`claimable`)는 그대로 받을 수 있게 남긴다** —
2단계 이후 적립분만 쪽지가 된다. 리졸버 규칙 · 발급자 확인 · 예산 · 동결 · 환불 · `workId` 는 그대로 쓴다.
