# Naru 어테스터

소셜 관측 → 조건 판정 → EAS 어테스테이션 → 지급.

컨트랙트는 *"얼마를 줄지"*만 계산한다(`PROTOCOL.md` §1.1). *"조건이 충족됐는가"*를 판정하는 게 여기다.

```
X / Telegram  ──관측──>  조건 판정  ──>  EAS.attest()  ──>  CampaignEscrow.pay()
                              │                │
                   결정적 규칙만 기계 판정   snapshotHash로 원문 봉인
                   (정성 규칙은 사전승인)     → 제3자가 재조회해 대조 가능
```

---

## 준비

```bash
pnpm install
cp .env.example .env      # 값 채우기
```

`.env`의 주소·스키마 UID는 `script/DeployDemo.s.sol` 실행 결과를 그대로 넣는다.

```bash
# 레포 루트에서
PRIVATE_KEY=0x… forge script script/DeployDemo.s.sol:DeployDemo \
  --rpc-url giwa_sepolia --broadcast --verify --verifier blockscout
```

⚠️ `ATTESTOR_PRIVATE_KEY`는 **지급 판정 권한**이다. 이 키를 쥔 쪽이 "조건이 충족됐다"고 선언할 수 있다. 커밋하지 말 것.

---

## 검수 흐름 — 게시 전 / 게시 후

브리프 규칙 플래그는 모든 명령에 공통이다.
`--must-include` · `--must-not-include` · `--min-length` · `--handle`

### 게시 전 — "이 글 올리면 달성되나"

```bash
pnpm precheck "신제품 3주 써봤습니다 … https://naru.link/c/0/0/abc123 #광고" \
  --must-include "#광고" --must-include "naru.link/c/0/0/abc123" --min-length 30
```

```
초안 검사 — 통과
   ✓ 필수 포함 "#광고"
   ✓ 필수 포함 "naru.link/c/0/0/abc123"
   ✓ 최소 길이 30자 — 실제 76자

draftHash : 0x503f7e…
briefHash : 0xd26aaa…
```

여기서 통과하면 **결정적 규칙은 확정**이다. 남은 건 브랜드의 정성 판단뿐이다.

### 브랜드 승인 → 사전승인 발급

```bash
pnpm approve "<초안 본문>" --kol 0x… --schema <PREAPPROVAL_SCHEMA_UID> \
  --must-include "#광고" --must-include "naru.link/c/0/0/abc123" --min-length 30
```

`ContentPreApproval` 어테스테이션이 발급된다. **이후 브랜드는 "마음에 안 든다"로 지급을 거부할 수 없다** — 정성 판정을 사후 분쟁이 아니라 사전 합의로 옮기는 것이 `PROTOCOL.md` §5의 핵심이다.

출력된 **승인 시점 정규화 본문**을 보관한다. 사후 동일성 대조의 기준이다.

### 게시 후 — 가이드대로 올라갔는지 검수

```bash
pnpm attest <URL> --campaign N --term M --kol 0x… \
  --preapproval <승인 UID> --approved-text "<승인 시점 정규화 본문>" \
  --handle myhandle --must-include "#광고"
```

```
사후 검수 — 지급 가능
   ✓ 게시물 존재
   ✓ 작성자 @myhandle
   ✓ 필수 포함 "#광고"
   ✓ 승인본과 동일
```

검수를 통과해야만 어테스테이션이 발급되고 지급된다. 불통과면 **발급 자체를 하지 않는다** — 가스도 쓰지 않는다.

승인본과 다르면 어느 글자부터 다른지 보여준다.

```
사후 검수 — 지급 불가
   ✗ 승인본과 동일 — 0번째 글자부터 다름
  승인: 승인받은 원래 문구입니다 #광고
  게시: just setting up my twttr
```

`--match rules`를 주면 동일성 대신 결정적 규칙 재검사만 한다. 그래도 필수 문구 삭제·금지어 삽입은 잡힌다.

**캠페인에 `--require-preapproval`을 걸면 컨트랙트가 강제한다.** 사전승인 없는 어테스테이션은 `pay()`가 `PreApprovalRequired`로 막는다 (`PROTOCOL.md` §5.3).

---

## 시연 순서

### 1. 게시물이 조건을 통과하는지 미리 본다 (온체인 쓰기 없음)

```bash
pnpm observe https://x.com/{handle}/status/{id} \
  --handle {handle} \
  --must-include "#광고" \
  --must-include "naru.link/c/"
```

```
관측 경로 : x:syndication (sourceKind=1)
작성자    : @jack
지표      : {"like":309947,"reply":17965}
snapshotHash: 0xa3d0ce…

조건 post.published — 충족
   ✓ 게시물 존재
   ✓ 작성자 @jack
   ✓ 필수 포함 "#광고"
```

종료 코드로 결과를 구분한다 — `0` 충족 · `1` 미충족 · `2` **판정 보류** · `3` 게시물 없음.

### 2. 캠페인을 만들고 예치한다

```bash
pnpm campaign --payout 500000 --seats 10 --days 30
```

`Term 0 = 게시글 작성 시 50만 mKRW 정액`, 10명분을 에스크로에 잠근다.

### 3. 관측 → 발급 → 지급을 한 번에

```bash
pnpm attest https://x.com/{handle}/status/{id} \
  --campaign 0 --term 0 --kol 0x… \
  --handle {handle} --must-include "#광고"
```

EAS 어테스테이션 발급 트랜잭션과 지급 트랜잭션의 익스플로러 링크가 출력된다. **KOL은 트랜잭션을 보내지 않는다** — `pay()`가 permissionless라 백엔드가 대신 호출한다(`PROTOCOL.md` §8).

---

## 설계에서 중요한 것

### 관측 실패 ≠ 미달성

MVP 경로(syndication CDN)는 **빈 본문을 200으로 돌려주는 경우가 있다.** 이를 미달성으로 처리하면 KOL이 일하고도 못 받는다 — 우리가 파는 것의 정반대다.

그래서 `ObserveResult`가 3분기다.

| 결과 | 처리 |
|---|---|
| `ok` | 조건 판정으로 진행 |
| `deleted` | 확정 판정. 발급하지 않음 |
| `unavailable` | **판정 보류.** 재시도하고, 끝내 실패하면 발급하지 않되 미달성으로도 기록하지 않음 |

### 관측 경로는 어댑터 한 곳에서 갈린다

```
src/observe/
  ├ types.ts              어댑터 경계
  ├ x/syndication.ts      MVP — 무료, 불안정, retweet_count 없음
  └ x/officialApi.ts      프로덕션 — 종량제 $0.005/read, 전 지표
```

`X_SOURCE=syndication|official` 하나로 바뀌며, **조건 판정·발급·지급 코드는 한 줄도 안 바뀐다.**

관측 출처는 어테스테이션의 `sourceKind`에 기록된다. 감사자가 스크래핑 값과 공식 API 값의 신뢰도를 구분할 수 있어야 하기 때문이다(`RULES.md` §3.3).

### 어테스터는 신뢰 지점이다 — 숨기지 않는다

EAS는 permissionless라 **누구나** 우리 스키마로 어테스테이션을 발급할 수 있다. 막는 건 컨트랙트의 `a.attester == campaign.attestor` 한 줄뿐이다(`GIWA-INFRA.md` §7.1에서 실측 검증).

그래서 `attest` 명령은 실행 전에 캠페인의 attestor가 현재 키와 같은지 먼저 확인한다. 다르면 발급해봐야 `pay()`가 `UntrustedAttester`로 막는다.

신뢰를 없애는 건 `OnchainVerifier`·`ZKVerifier`의 몫이고 `ITermVerifier`로 붙는다(`PROTOCOL.md` §3.4).

---

## 현재 범위

| | 상태 |
|---|---|
| X `post.published` (게시글 작성) | ✅ 동작 |
| **사전 체크 · 사전승인 · 사후 검수** | ✅ 동작 (`precheck` / `approve` / `attest`) |
| X 임계형 (리포스트·좋아요 N개) | 판정 함수 미구현. 관측은 `officialApi`로 가능 |
| X 유지 감시 (N일) | 미구현 — 크론 폴링 필요 |
| 텔레그램 | 미구현 — Bot API + `t.me/s` (`RULES.md` §3.0) |
| 계정 소유권 증명 (OAuth) | 미구현 — 현재는 `--handle`로 대조만 |
| 원문 보관 (IPFS/S3) | 미구현 — `snapshotHash`만 온체인에 남음 |

`--handle` 대조는 OAuth 바인딩의 대용이다. 시연에는 충분하지만, 실서비스에서는 온보딩에서 계정-지갑을 묶어야 한다.
