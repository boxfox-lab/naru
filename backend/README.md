# NARU 색인 서버

체인 이벤트를 Postgres 에 모으고, 그걸 읽기 API 로 낸다.

## 왜 있는가

GIWA 는 1초 블록이라 한 달에 260만 블록씩 벌어진다. `eth_getLogs` 는 1만 블록까지만
받고(2026-09-30 에 10만에서 내려갔다), 요청 수에도 쿼터가 있다 — **24초에 162건**.

에스크로 시작 블록부터 지급 내역을 읽으면 **580덩이**다. 쿼터의 3배가 넘어서
한 번의 요청 안에 끝낼 수 없다. 그래서 프로젝트 페이지 순위표가 8초 제한에
걸려 "순위를 못 읽음" 으로 굳었고(2026-10-06 실배포), 랜딩의 "남은 자리" 가
0 으로 굳었다.

**커서 하나가 이걸 전부 고친다.** 어디까지 읽었는지 적어 두면 30초 폴링은
30블록, 즉 요청 1건이다. 영구히.

실측 (2026-10-07, 같은 기계·같은 데이터):

| | RPC 로 전 구간 | 색인 서버 |
|---|---|---|
| 지급 전체 읽기 | **60,455ms** | **33ms** |

8초 제한이 왜 한 번도 안 통했는지가 이 숫자다.

## 여기 있는 것

| | |
|---|---|
| 체인 색인 | 에스크로 이벤트(`Paid`·`Joined`) · EAS 어테스테이션 |
| 읽기 API | 순위표 · 지급 내역 · 참여자 수 · 어테스테이션 원본 |

## 여기 없는 것

| | 어디 있나 |
|---|---|
| 어테스테이션 발급 | `web/lib/server/attestor.ts` |
| 지급 트랜잭션 (`pay()`) | `web/pages/api/payout.ts` |
| 조건 판정 · 소셜 관측 | `web/lib/core/` · `web/lib/observe/` |

**색인 서버는 아무 트랜잭션도 보내지 않는다.** 개인키를 들고 있지 않고, ABI 에
쓰기 함수도 없다. 읽기만 하는 서버라서 털려도 돈이 안 나간다.

## 옮기는 중

`web/lib/chain/onchain.ts` 의 구간 쪼개기·쿼터 대기 로직을 `src/module/chain/`
으로 옮겨 왔다. **같은 코드가 두 곳에 있다** — 공유 패키지로 뽑지 않은 이유는,
pnpm 워크스페이스 루트를 새로 만들어야 하고 그게 `naru-frontend` Jenkins 잡이
의존하는 전제를 바꾸기 때문이다.

그리고 뽑을 코드가 아니다. 전환이 끝나면 **web 쪽이 사라진다** — 아래가 색인
API 로 넘어갈 자리다:

| web | 쓰는 곳 | 상태 |
|---|---|---|
| `readAllPaid` | 프로젝트 페이지 순위표 → `GET /v1/leaderboard` | ✅ 넘겼다 (60,455ms → 33ms) |
| `lib/server/project.ts` | 프로젝트 레코드 → `?schema=project` | ✅ 넘겼다 (차가울 때 실패하던 읽기) |
| `lib/server/identity.ts` | X 인증 조회 → `?schema=identity` | ✅ 넘겼다 (52,920ms → ms) |
| `readCampaignMetas` | 캠페인 제목·규칙 → `?schema=campaignMeta` | ✅ 넘겼다 (`campaignCache` 가 주입한다) |
| `readJoinedCounts` | 랜딩 "남은 자리" → `GET /v1/joined/counts` | ✅ 넘겼다 |
| `readPayouts` | `/me` 지급 내역 → `GET /v1/payouts` | ⬜ **브라우저에서 돈다** — `pages/api/` 프록시가 필요하다 (3170 은 127.0.0.1 이다) |
| `lib/server/ledger.ts` | 재지급 방지 → `?schema=social` | ⬜ |

넘긴 읽기도 **RPC 경로를 지우지 않았다.** `INDEXER_URL` 이 비면 전처럼 RPC 로
읽는다 — 로컬 개발에서 색인 서버 없이도 떠야 하고, 색인 서버가 죽었을 때 무엇이
느려지는지가 코드에 남아 있어야 한다.

### 주입으로 넣는다 (`lib/chain` 에 서버 코드를 안 들인다)

`readCampaignMetas`·`readJoinedCounts` 는 `lib/chain/onchain.ts` 에 있고 그
모듈은 **브라우저 번들에도 들어간다.** 거기서 `lib/server/indexer.ts` 를
들여오면 서버 전용 코드가 같이 실려 간다. 그래서 `listChainCampaigns` 가
읽기 함수를 인자로 받고, 서버 전용인 `lib/server/campaignCache.ts` 가 색인
서버 판을 넣는다.

### 비어 있음을 사실로 믿는 자리 (`backfilled`)

색인기가 백필 중이면 결과가 비어 있다. 그걸 그대로 믿으면 **프로젝트 레코드
0건이 "프로젝트가 없다"(404)** 가 된다 — 순위표에서 고쳤던 고장이 더 조용한
자리에서 반복된다. 그래서 모든 응답에 `backfilled` 가 실린다:

```json
{"cursors":{"eas":"38013000"},"backfilled":{"escrow":true,"eas":true}}
```

web 은 백필 전 스트림의 결과를 받으면 **던진다** (`requireBackfilled`).
부르는 쪽이 "못 읽음" 을 띄우거나 마지막 성공본을 쓴다. 필드가 아예 없는
응답(옛 색인기)도 거짓으로 본다 — 모르면 못 믿는다.

⚠️ **"지금 머리에 붙어 있다" 가 아니다. 래치다** — 한 번 끝나면 안 내린다.
처음엔 틱마다 다시 계산했는데, 쿼터로 틱 하나가 실패하면 거짓이 되고 **DB 에
데이터가 그대로 있는데** 페이지가 30초 넘게 "못 읽음" 이 됐다. GIWA 쿼터는 상시
흔들리므로 그건 사실상 상시 고장이다. 막아야 하는 것은 낡은 데이터가 아니라
**비어 있는데 비어 있지 않은** 경우 하나다. 얼마나 낡았는지는 `cursors` 가
그대로 보여 준다.

래치는 프로세스가 들고 있으므로 재기동하면 풀리고, 첫 틱(수 초)에 다시 걸린다.
DB 를 비웠는데 프로세스가 살아 있는 경우는 커서 행이 사라진 것으로 걸러낸다.

## 설치

```bash
cd backend
cp .env.example .env        # DATABASE_URL 의 PASSWORD 를 채운다
pnpm install
pnpm migration:run
pnpm start:dev
```

DB 는 `SERVER_IP` 의 `naru` 다 (소유자 `naru` · PostgreSQL 14.23).
비밀번호는 Jenkins Credentials `NARU_DB_URL` 에 있다.

## API

전부 `GET` 이고 인증이 없다. 체인에 공개된 것을 모아 둔 것이라 같은 값을 누구나
RPC 로 직접 읽을 수 있다 — 색인기는 **빠르게** 읽게 하는 것뿐이다.

| | |
|---|---|
| `/health` · `/health/ready` | 살아 있는가 · DB 가 붙었는가 |
| `/v1/status` | 색인이 어디까지 왔는지 |
| `/v1/leaderboard?campaignId=&limit=` | 지급 합계 순위 |
| `/v1/payouts?influencer=&campaignId=` | 지급 내역 (오래된 것부터) |
| `/v1/joined/counts` | 캠페인별 참여자 수 |
| `/v1/joined?influencer=` | 이 주소가 참여한 캠페인 |
| `/v1/attestations?schema=&attester=&recipient=&liveOnly=` | 어테스테이션 원본 |

### 모든 응답에 `cursors` 가 붙는다

```json
{"rows": [...], "cursors": {"escrow": "37952635", "eas": "37952635"}}
```

**이게 없으면 "지급이 아직 없다" 와 "색인이 아직 거기까지 안 갔다" 가 같은 값이 된다.**
화면이 0 을 띄울지 "읽는 중" 을 띄울지 가르는 유일한 단서다.

### 어테스테이션은 해독해서 주지 않는다

`data` 를 16진 문자열 그대로 준다. 두 가지 이유다.

- 스키마 해독은 이미 `web/lib/chain/campaignMeta.ts` 등에 있다. 색인기가 스키마를
  알게 되면 필드 하나 늘릴 때마다(`v:1` 처럼) 서버를 다시 배포해야 한다
- **검증 재료를 그대로 넘겨야 한다.** `attester` 와 `data` 가 같이 가므로 읽는
  쪽이 `attester == campaigns(id).brand` 와 `keccak256(rules) == rulesHash` 를
  직접 대조할 수 있다. 우리 서버를 믿지 않고도 목록을 검증할 수 있다는 주장이
  색인기를 들인 뒤에도 성립해야 한다

## 알려진 함정

- **읽기가 실패하면 커서를 옮기지 않는다.** 못 읽은 구간을 읽은 것으로 만들면
  그 구간은 영구히 빈다 — 다시 올 기회가 없다. 그래서 색인 경로에
  `catch { return [] }` 가 하나도 없다
- **꼬리 128블록을 겹쳐 다시 읽는다** (재조직 대비). 겹친 로그는
  `(tx_hash, log_index)` 유니크 제약이 걸러낸다
- **쿼터와 구간 거절은 다른 병이고 처방이 반대다.** 구간 거절은 쪼개야 풀리고,
  쿼터는 기다려야 풀린다 — 쿼터에 쪼개기를 쓰면 요청이 늘어 악화된다
  (`src/module/chain/rpc.service.ts`)
- **EAS 스키마를 한 번의 `getLogs` 에 토픽 OR 로 묶는다.** 스키마마다 따로 물으면
  덩이당 요청이 6배다
- **`ESCROW_FROM_BLOCK` 을 바꾸면 커서가 리셋된다.** 앞으로 당긴 구간이 DB 에
  없으므로 그게 맞다. 뒤로 미루는 변경은 그 앞 데이터를 고아로 남긴다
- **`instances: 1` 을 올리지 말 것** (`ecosystem.config.js` 참조)
- **`synchronize` 를 켜지 말 것.** 색인 결과는 다시 만들려면 580덩이를 다시 읽어야
  하는 값이다
- **부팅 훅에서 던지면 포트가 안 열린다** (2026-10-07 실측). Nest 는
  `onApplicationBootstrap` 을 `app.listen()` 안에서 부르므로, 거기서 예외가
  올라가면 `listen()` 에 닿지 못한다. 그런데 프로세스는 살아 있어서 **PM2 가
  `online` 으로 보고 재시작하지 않는다** — 부팅 순간 GIWA 가 쿼터로
  `eth_blockNumber` 를 거절한 것만으로 서비스가 영구히 죽었다
  (`connection refused`). 그래서 첫 색인은 기다리지도, 던지지도 않는다
- **체인이 안 닿아도 읽기 API 는 돈다.** 이미 색인된 것을 Postgres 에서 주기
  때문이다. 확인: `GIWA_RPC=http://127.0.0.1:9/dead` 로 띄워도 `/v1/leaderboard`
  가 답한다
