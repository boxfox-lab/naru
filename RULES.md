# 캠페인 규칙 포맷 (`rules.json`)

> `rulesHash` = `keccak256(canonical(rules.json))` — 캠페인 생성 시 온체인에 봉인된다
> v1.0 · 2026-07-31 · `PROTOCOL.md` §1·§2·§5의 구현 포맷

---

## 0. 이 문서가 푸는 문제

컨트랙트는 **"얼마를 줄지"만 계산한다**(§1.1). *"리포스트 100개 달성"* 같은 조건은 온체인에 없고, 어테스터가 판정한다.

그러면 조건이 사후에 바뀌지 않았다는 걸 어떻게 보장하나? → **규칙 전문을 정규화해 해시로 봉인**한다. 브랜드도 인플루언서도 원문을 받아 해시를 재계산해 대조할 수 있다. 이것이 §3.3이 말하는 *"검증 가능한 신뢰"*의 실체다.

```
rules.json  ──canonical()──> 바이트열 ──keccak256──> rulesHash ──> 온체인 봉인
     │
     └─ 원문은 IPFS/S3에 보관. 당사자 누구나 대조 가능
```

---

## 1. 최상위 구조

```json
{
  "version": "1.0",
  "title": "GIWA 지갑 유입 캠페인",
  "channels": ["x", "telegram"],
  "attribution": {
    "linkRequired": true,
    "linkPattern": "https://naru.link/c/{campaignId}/{termId}/{refCode}"
  },
  "submission": { "mode": "hybrid", "permissionless": true },
  "terms": [ /* §2 */ ],
  "brief": { /* §4 */ }
}
```

| 필드 | 의미 |
|---|---|
| `channels` | 허용 채널. `x` · `telegram` · `instagram` · `tiktok` |
| `attribution.linkRequired` | 게시물 본문에 refCode 링크 필수 여부 (§5) |
| `submission.mode` | `submit` · `auto` · `hybrid` (§5) |
| `terms[]` | **배열 인덱스 = 온체인 `termId`.** 순서가 곧 계약이다 |

⚠️ `terms` 배열의 순서는 온체인 `termId`와 **정확히 일치해야 한다.** 어긋나면 어테스터가 엉뚱한 Term에 지급을 붙인다.

---

## 2. Term — 조건과 지급의 짝

```json
{
  "termId": 1,
  "label": "리포스트 100개 달성",
  "payout": { "kind": "fixed", "amount": "300000" },
  "condition": {
    "type": "post.metric.threshold",
    "metric": "repost",
    "gte": 100,
    "measureWithin": { "days": 7 }
  }
}
```

### 2.1 `payout`

| `kind` | 온체인 매핑 | 용도 |
|---|---|---|
| `fixed` | `unitPrice = amount`, `maxUnitsPerInfluencer = 1`, 어테스터가 `units = 1` | **조건 충족형** (달성/미달성) |
| `perUnit` | `unitPrice = amount`, 어테스터가 실제 수량을 `units`로 | 건당 성과형 |
| `opaque` | `unitPrice = 0`, 어테스터가 금액을 `units`로 | 프라이버시 모드 (§9.5) |

**조건 충족형이 `units=1` 정액이라는 점이 핵심이다.** 별도 컨트랙트 분기가 없다(§1.2).

### 2.2 `condition` 타입

#### `post.published` — 게시글 작성 시
```json
{ "type": "post.published" }
```
브리프의 결정적 규칙(§4)을 전부 통과한 게시물이 확인되면 충족.

#### `post.metric.threshold` — 리포스트·좋아요 등 달성 시
```json
{ "type": "post.metric.threshold", "metric": "like", "gte": 500, "measureWithin": { "days": 7 } }
```
`measureWithin`은 게시 시점 기준 측정 창이다. 없으면 캠페인 `deadline`까지.

#### `post.retained` — N일 이상 유지 시
```json
{ "type": "post.retained", "days": 3, "pollIntervalHours": 6 }
```
`pollIntervalHours`는 **삭제 시점 오차 범위를 공시**하는 값이다(§6.5). 어테스테이션에 그대로 기록한다.

온체인 `Term.retentionPeriod`에도 같은 값을 넣는다. 단 컨트랙트는 이 필드를 읽지 않는다 — 선언용이다.

#### `referral.onchain` — 링크 경유 지갑 (⭐ 트러스트리스 경로)
```json
{
  "type": "referral.onchain",
  "registry": "0x…",
  "event": "Referred(address,bytes32)",
  "qualify": { "minDepositWei": "10000000000000000" }
}
```
`payout.kind = "perUnit"`과 짝지어 쓴다. **성과가 온체인에 있으므로 §2.1 4관문을 전부 통과하고, 나중에 `OnchainVerifier`로 옮기면 어테스터 신뢰가 사라진다.**

#### `conversion.offchain` — 구매 전환
```json
{ "type": "conversion.offchain", "source": "shopify", "attributionWindowDays": 30 }
```
⚠️ `attributionWindowDays`보다 캠페인 `claimGrace`가 **길어야 한다**(§7.1). 짧으면 인플루언서가 일하고 못 받는다.

---

## 3. 측정 가능한 지표 — 플랫폼별 실측 가용성

⚠️ **API에서 실제로 안 나오는 값을 조건으로 걸면 안 된다.** 아래는 검증된 가용성이다.

### 3.0 취득 경로 — MVP와 프로덕션이 다르다

**결정: MVP는 무료 경로(스크래핑·공개 프리뷰), 실 라이브는 유료 공식 API.**
관측 어댑터를 교체하는 것으로 전환하며, 나머지 파이프라인은 그대로다 (§3.4).

| 채널 | MVP 경로 | 프로덕션 경로 | 전환 필요? |
|---|---|---|---|
| **X** | `cdn.syndication.twimg.com/tweet-result` 또는 서드파티 스크래핑 API | **X API 종량제** ($0.005/read) | **필요** |
| **텔레그램** | Bot API(무료·공식) + `t.me/s/{channel}` 공개 프리뷰 | **동일** | **불필요** |

> ⭐ **텔레그램은 전환 대상이 아니다.** 유료 API가 애초에 존재하지 않고 Bot API가 무료 공식이며, Bot API에 없는 조회수·반응은 텔레그램이 직접 서빙하는 `t.me/s/` 정적 HTML에서 로그인 없이 얻는다. **전환이 필요한 건 X뿐이다.**

### 3.1 지표 표

| `metric` | X (MVP) | X (프로덕션) | 텔레그램 | 비고 |
|---|:-:|:-:|:-:|---|
| `repost` | ⚠️ syndication | ✅ `retweet_count` | ❌ | TG 포워드 수는 Bot API에 없음 |
| `like` | ⚠️ syndication | ✅ `like_count` | ➖ | TG는 `reaction`으로 대체 |
| `reaction` | ❌ | ❌ | ✅ Bot API 7.0+ / `t.me/s` | 봇이 관리자여야 함 |
| `reply` | ⚠️ | ✅ `reply_count` | ➖ | TG는 토론 그룹 연결 시 |
| `quote` | ❌ | ✅ `quote_count` | ❌ | syndication에 없음 |
| `bookmark` | ❌ | ✅ `bookmark_count` | ❌ | |
| `impression` | ❌ | ✅ `impression_count` | ✅ **`t.me/s` 조회수** | TG는 Bot API엔 없고 웹 프리뷰엔 있음 |
| `linkClicks` | ❌ | ⚠️ OAuth 필요 | ❌ | X `organic_metrics`, 본인 게시물만 |
| `followers` | ⚠️ | ✅ | ✅ `getChatMemberCount` | **지급 조건 금지 — 자격 필터 전용**(§4.4) |
| **게시 존재·삭제** | ✅ | ✅ | ✅ | 모든 경로에서 확보 가능 |

**MVP에서 X 조건을 걸 때는 `repost`·`like`만 쓴다.** `quote`·`bookmark`·`impression`은 syndication에 없으므로 프로덕션 전환 후에 연다.

### 3.2 MVP 경로의 한계 — 반드시 인지할 것

X의 syndication CDN은 **랜덤하게 빈 응답을 200으로 돌려주고 IP 차단도 관측된다.** 무료 라이브러리는 대부분 죽었다.

| 리스크 | 완화 |
|---|---|
| 간헐적 빈 응답 | 재시도 + 연속 실패 시 **조건 미충족이 아니라 판정 보류**로 처리. 실패를 미달성으로 오판하면 KOL이 부당하게 못 받는다 |
| IP 차단 | 프록시 로테이션 또는 서드파티 스크래핑 API로 우회 |
| 스키마 변경 | 어댑터 1파일에 격리(§3.4). 응답 원문을 항상 보관해 사후 재파싱 가능 |
| **재현성 저하** | §2.1 관문 3에 걸린다 → **응답 원문(raw)을 반드시 보관·공개**한다. `snapshotHash`의 대조 대상이 된다 |

⚠️ **MVP 기간에는 임계형 조건의 임계값을 보수적으로(낮은 신뢰도를 감안해) 잡거나, `post.published`·`referral.onchain` 위주로 운영한다.** 관측이 불안정한 상태에서 임계 판정을 남발하면 분쟁이 생긴다.

### 3.3 관측 출처를 어테스테이션에 기록한다

스크래핑으로 얻은 값과 공식 API로 얻은 값은 **신뢰도가 다르다.** 감사자가 이를 구분할 수 있어야 §3.3(PROTOCOL)의 *"검증 가능한 신뢰"*가 성립한다.

```
NaruSocialProof.sourceKind
  0  official_api    공식 유료 API
  1  syndication     X 공개 CDN
  2  web_preview     t.me/s 정적 HTML
  3  thirdparty      서드파티 스크래핑 API
```

`snapshotHash = keccak256(응답 원문 바이트)`이며 원문은 IPFS/S3에 보관한다. 출처가 무엇이든 **대조 가능성은 원문 보관으로 담보한다.**

### 3.4 어댑터 경계 — 전환 비용을 1파일로 묶는다

```
attestor/src/observe/
  ├ types.ts              Observation 인터페이스 (아래)     ✅ 구현
  ├ x/syndication.ts      MVP                              ✅ 구현
  ├ x/officialApi.ts      프로덕션          ← 교체 지점      ✅ 구현
  ├ telegram/botApi.ts    게시·반응                          로드맵
  └ telegram/webPreview.ts 조회수 (t.me/s)                   로드맵
```

```ts
interface Observation {
  platform: "x" | "telegram";
  postId: string;
  authorId: string;              // 온보딩에서 바인딩된 계정과 대조
  text: string;
  metrics: Partial<Record<Metric, number>>;
  exists: boolean;               // 삭제 감지
  source: { kind: SourceKind; endpoint: string; fetchedAt: number };
  raw: Uint8Array;               // snapshotHash = keccak256(raw)
}

interface ObserveAdapter {
  getPost(ref: PostRef): Promise<Observation | null>;
  getAccount(handle: string): Promise<AccountStats>;
}
```

`X_SOURCE=syndication|official` 환경변수로 어댑터를 고른다. **판정 로직·attest·`pay()` 호출은 어댑터가 바뀌어도 그대로다.**

**관측 실패를 3분기로 나누는 것이 핵심이다** — `ok` / `deleted` / `unavailable`. syndication의 빈 200 응답을 `deleted`나 미달성으로 합치면 KOL이 일하고도 못 받는다. 구현은 `attestor/README.md` 참조.

### 3.5 지급 조건으로 쓸 수 있는 것 — §2.1 4관문

| 조건 | 판정 |
|---|---|
| `post.published` · `post.retained` | **지불 가능** — 정액이라 부풀릴 대상이 없다 |
| `referral.onchain` · `conversion.offchain` | **지불 가능** — 온체인·제3자 소스 |
| `post.metric.threshold` (repost/like/reaction 등) | **조건부 허용** — 아래 |
| `followers` 기반 지급 | **금지** |

### 3.6 임계값 정액을 허용하는 근거 — 그리고 그 한계

리포스트·좋아요는 §2.1 원칙 1(*결과인가 도달인가*)에 걸리는 지표다. 봇으로 올릴 수 있다.

**그럼에도 임계값 정액을 허용하는 이유는 건당 단가와 경제 구조가 다르기 때문이다.**

```
좋아요당 100원      →  봇 10,000개 = 1,000,000원.  이득이 무한 증폭된다
500개 달성 시 20만원 →  봇 500개 = 200,000원 (1회).  이득이 Term 예산에 묶인다
```

`maxUnitsPerInfluencer = 1`이 재청구를 막으므로, 공격자가 얻을 수 있는 최대치는 **그 Term의 정액 1회분**이다. 가짜 인게이지먼트 구매 비용이 실재하므로 마진도 얇다.

**그래도 남는 한계 — 정직하게 적을 것:**
- 이 지표는 여전히 **결과가 아니라 도달**이다. 브랜드에게 매출을 보장하지 않는다
- 임계값이 낮으면(예: 좋아요 50개) 조작 비용이 보수보다 싸진다 → **임계값은 채널 평균 대비 유의미하게 높게** 잡아야 한다
- 따라서 **임계형 Term만으로 캠페인을 구성하지 말 것.** `referral.onchain` 또는 `conversion.offchain`과 함께 쓰고, 예산 비중도 결과형에 더 두는 것이 권장 구성이다

> 이 값들을 **평판 점수(§4.3) 입력으로는 넣지 않는다.** 브랜드가 평판으로 인플루언서를 고르는데 그 평판이 인게이지먼트에서 나오면, 가짜 인게이지먼트가 다시 돈이 된다 — §4.1이 끊으려는 바로 그 고리다.

---

## 4. `brief` — 콘텐츠 요구사항

§5.1대로 **결정적 규칙과 정성 규칙을 분리**한다.

```json
{
  "briefUri": "ipfs://…",
  "deterministic": {
    "mustInclude": ["#광고", "https://naru.link/c/…"],
    "mustNotInclude": ["경쟁사명"],
    "minLength": 120,
    "requireDisclosure": true
  },
  "qualitative": ["톤은 정보 전달 중심", "개인 사용 경험을 앞에"]
}
```

- `deterministic` → **기계가 판정**하고 결과를 `checksPassed` 비트맵으로 기록
- `qualitative` → **자동 판정하지 않는다.** 브랜드가 사전승인(PROTOCOL §5.2)에서 사람으로 판단한다

`briefHash` = `keccak256(canonical(brief))`. Term별로 다른 브리프를 쓰면 해당 Term의 `briefHash`에 넣는다.

### 4.1 사전 체크와 사후 검수는 같은 함수를 쓴다

| 시점 | 입력 | 하는 일 |
|---|---|---|
| **사전** (게시 전) | 초안 텍스트 | *"이 글 올리면 달성되나"* — 결정적 규칙 항목별 판정 + `draftHash` 산출 |
| **사후** (게시 후) | 게시본 관측 | 같은 규칙 재검사 + **승인본과 동일한지 대조** → 정산 여부 결정 |

⚠️ **두 판정이 다르면 "사전엔 통과였는데 사후엔 실패"가 나서 분쟁이 폭발한다.** 구현에서 반드시 같은 코어 함수를 공유해야 한다 (`attestor/src/rules/conditions.ts`의 `checkBrief`).

### 4.2 ⭐ 텍스트 정규화 — 이게 없으면 §5 설계가 성립하지 않는다

**X는 게시 시 본문의 모든 URL을 `t.co`로 치환한다.** 초안에 `https://naru.link/c/12/0/abc`를 썼어도 게시본에는 `https://t.co/aBcD1234`가 들어간다. 그대로 해시하면 **승인본과 게시본이 항상 불일치**한다.

해결: 게시본을 초안 형태로 되돌린 뒤 해시한다.

```
1. t.co 링크를 원본으로 복원      (entities.urls[].expanded_url)
2. 플랫폼이 덧붙인 미디어 링크 제거 (초안에 없던 것)
3. 유니코드 NFC 정규화
4. 개행 → 공백, 연속 공백 → 하나
5. 앞뒤 공백 제거
```

`draftHash = publishedHash = keccak256(위 결과)`.

**대소문자는 유지한다** — 승인본 대조는 정확해야 한다. 반면 `mustInclude` 문구 매칭은 대소문자·공백에 관대하게 한다. 동일성 판정과 규칙 매칭은 목적이 다르다.

> ⚠️ 이 규칙을 바꾸면 **기존에 발급된 모든 `draftHash`가 무효**가 된다. 변경 시 이 문서와 `attestor/src/rules/normalize.ts`를 함께 고치고 버전을 올릴 것.

### 4.3 동일성을 얼마나 엄격히 볼 것인가

| `matchMode` | 판정 | 트레이드오프 |
|---|---|---|
| **`exact`** (기본) | 정규화 후 완전 일치 | 안전하지만 오타 수정도 실패 |
| `rules` | 결정적 규칙만 재검사 | 관대하지만 승인 후 내용 변경 여지 |

X는 유료 구독자에게, 텔레그램은 채널 관리자에게 편집 기능이 있다. `rules` 모드에서도 **필수 문구 삭제·금지어 삽입은 막힌다** — 재검사가 잡는다.

불일치 시 어느 글자부터 다른지 표시해 사람이 원인을 볼 수 있게 한다.

---

## 5. 게시물 귀속 — 제출과 자동 감지

`submission.mode`가 이 동작을 정한다.

| mode | 동작 | 권장 채널 |
|---|---|---|
| `submit` | 게시물 URL 제출 → 어테스터 검증 | **X** (폴링 비용·지연 회피) |
| `auto` | 봇이 실시간 감지 → 본문 refCode로 자동 귀속 | **텔레그램** (봇이 관리자, 무료) |
| `hybrid` | 자동 감지 우선, 미감지 시 제출로 보완 | 기본값 |

### 5.1 refCode 링크가 귀속의 근간이다

`attribution.linkRequired = true`이면 게시물 본문에 refCode 링크가 **결정적 규칙으로 강제**된다. 그러면:

- 게시물 본문 자체가 *"캠페인 X의 인플루언서 Y 것"*이라고 말한다 → **제출 없이도 자동 귀속**
- 제출된 URL이 진짜 그 캠페인 게시물인지 **교차 검증**된다
- REFERRAL Term 때문에 어차피 필요한 링크라 **추가 부담이 0이다**

### 5.2 제출은 permissionless다

`submission.permissionless = true`이면 **누구나** 게시물 URL을 제출할 수 있다. 인플루언서·브랜드·백엔드 스캔 무엇이든 된다. 검증은 어테스터가 하므로 제출자가 누구인지는 무관하다.

`pay()`가 permissionless인 것(§8)과 같은 논리다. **인플루언서가 제출을 잊었다고 돈을 못 받으면, 우리가 파는 "만들고 못 받는 리스크 제거"에 구멍이 생긴다.**

### 5.3 게시 후 편집 방어

X는 유료 구독자에게, 텔레그램은 채널 관리자에게 편집 기능이 있다. *승인본대로 게시 → 검증 통과 → 편집으로 바꿔치기*가 가능하다.

→ 유지 감시 폴링에서 **존재 여부만 보지 말고 본문 해시를 재대조**한다. 폴링 1회당 비용은 동일하다.

---

## 6. 정규화 (canonical)

해시가 재현되려면 직렬화가 결정적이어야 한다.

1. **RFC 8785 (JSON Canonicalization Scheme)** 적용 — 키 정렬, 공백 제거, 숫자 표기 정규화
2. 금액은 **문자열 정수**로 표기한다 (`"300000"`). 부동소수점 금지
3. UTF-8 NFC 정규화
4. `rulesHash = keccak256(utf8Bytes(canonical(rules.json)))`

```
검증 절차 (누구나 실행 가능)
  원문 다운로드 → canonical() → keccak256 → 온체인 rulesHash와 비교
```

---

## 7. 전체 예시 — X·텔레그램 KOL 캠페인

`test/SocialCampaign.t.sol`이 이 구성을 그대로 검증한다.

```json
{
  "version": "1.0",
  "title": "GIWA 지갑 유입 캠페인",
  "channels": ["x", "telegram"],
  "attribution": { "linkRequired": true },
  "submission": { "mode": "hybrid", "permissionless": true },
  "terms": [
    {
      "termId": 0,
      "label": "게시글 작성",
      "payout": { "kind": "fixed", "amount": "500000" },
      "condition": { "type": "post.published" }
    },
    {
      "termId": 1,
      "label": "리포스트 100개 달성",
      "payout": { "kind": "fixed", "amount": "300000" },
      "condition": { "type": "post.metric.threshold", "metric": "repost", "gte": 100,
                     "measureWithin": { "days": 7 } }
    },
    {
      "termId": 2,
      "label": "좋아요 500개 달성",
      "payout": { "kind": "fixed", "amount": "200000" },
      "condition": { "type": "post.metric.threshold", "metric": "like", "gte": 500,
                     "measureWithin": { "days": 7 } }
    },
    {
      "termId": 3,
      "label": "3일 이상 유지",
      "payout": { "kind": "fixed", "amount": "200000" },
      "condition": { "type": "post.retained", "days": 3, "pollIntervalHours": 6 }
    },
    {
      "termId": 4,
      "label": "레퍼럴 지갑 (결과형)",
      "payout": { "kind": "perUnit", "amount": "50000" },
      "condition": { "type": "referral.onchain", "registry": "0x…",
                     "qualify": { "minDepositWei": "10000000000000000" } }
    }
  ],
  "brief": {
    "briefUri": "ipfs://…",
    "deterministic": {
      "mustInclude": ["#광고", "https://naru.link/c/12/0/abc123"],
      "mustNotInclude": ["경쟁사명"],
      "minLength": 120
    },
    "qualitative": ["과장 없이 기능 중심으로"]
  }
}
```

**예산 비중 권장**: 임계형(Term 1·2) 합계가 결과형(Term 4)을 넘지 않게 한다. §3.6 한계 때문이다.

---

## 8. EAS 스키마

조건형 Term 4종은 **스키마 하나를 공유**한다. 구분은 `termId`가 하고, 조건 내용은 `rulesHash`에 봉인되므로 스키마를 쪼갤 실익이 없다. 등록 대상이 줄어든다.

```
NaruSocialProof
  uint256 campaignId       ┐
  uint256 termId           ├ 공통 프리픽스 — 컨트랙트가 읽는 3워드 (PROTOCOL §3.1)
  uint256 units            ┘  조건 충족형은 항상 1
  bytes32 snapshotHash        원본 응답 바이트의 해시
  bytes32 conditionHash       rules.json의 해당 condition 해시
  uint256 observedValue       관측값 (리포스트 137개 등) — 감사용
  uint8   sourceKind          관측 출처 (§3.3) — MVP 스크래핑과 공식 API를 구분
  bytes32 postIdHash
  uint64  observedAt
```

`termId`가 다르면 어테스테이션을 다른 Term에 재사용할 수 없다(`ScopeMismatch`). `test_Revert_AttestationBoundToTerm`이 검증한다.

---

## 9. 알려진 한계

- **조건 판정은 어테스터가 실행한다.** 규칙과 관측 원본이 해시로 봉인되므로 재현·검증은 가능하지만, 판정 자체의 신뢰 지점은 하나다(§3.3)
- **임계형 지표는 조작 가능하다.** §3.6의 완화책은 이득에 상한을 둘 뿐 조작 자체를 막지 못한다
- **`measureWithin` 창 안에서만 측정한다.** 창을 넘긴 뒤 임계값을 넘겨도 지급되지 않는다 — 브리프에 명시할 것
- **텔레그램은 조회수·포워드를 조건으로 못 쓴다.** Bot API에 없다 (§3)
