# 배포

이 문서는 두 가지를 다룬다. **웹사이트**(naru.compounding.co.kr)와 **컨트랙트**(GIWA Sepolia).

---

## 웹사이트 — https://naru.compounding.co.kr

### 배포 방법: `dev`에 푸시하면 끝

**`dev` 브랜치 푸시 = 프로덕션 배포다.** GitHub 웹훅이 Jenkins를 깨우고, Jenkins가
빌드해서 PM2로 올린다. 다른 compounding 사이트들과 같은 규칙이다.

> ⚠️ **WIP를 `dev`에 푸시하지 말 것.** 그대로 프로덕션에 나간다.

| 항목 | 값 |
|---|---|
| 도메인 | `naru.compounding.co.kr` (Route53 zone `Z0612906LYARB83B8IWT`) |
| 서버 | `SERVER_IP` |
| 포트 | **3160** (nginx → `127.0.0.1:3160`) |
| Jenkins 잡 | `naru-frontend` (`http://SERVER_IP:8088`) |
| 워크스페이스 | `/var/lib/jenkins/workspace/naru-frontend` |
| PM2 앱 | `naru` |
| SSL | Let's Encrypt, 자동 갱신 |
| 빌드 시간 | 약 55초 |

### 빌드가 하는 일

```bash
cd $WORKSPACE/web          # 앱은 저장소 루트가 아니라 web/ 에 있다
corepack enable            # package.json packageManager로 pnpm 고정
corepack prepare --activate
cat > .env.local           # NEXT_PUBLIC_* 는 빌드 시점에 번들로 박힌다
pnpm install --frozen-lockfile
pnpm run build
npx pm2 delete naru; npx pm2 start ecosystem.config.js; npx pm2 save
```

**컨트랙트 주소는 Jenkins 잡 스크립트 안에 있다.** 재배포로 주소가 바뀌면
잡 설정(`/job/naru-frontend/configure`)을 같이 고쳐야 한다. `NEXT_PUBLIC_*`은
런타임이 아니라 **빌드 시점**에 번들로 들어가므로, 서버에 파일만 두면 반영되지 않는다.

### ⚠️ 어테스터 환경변수 — Jenkins 잡에 넣어야 온체인 지급이 돈다 (2026-08-02)

게시물이 확인되면 서버가 어테스테이션을 발급하고 `pay()`를 부른다 (`UX.md` §8.2).
아래 값이 없으면 그 단계를 조용히 건너뛰고 화면 정산만 한다 — 거짓 해시를 만들지
않으므로 배포가 깨지지는 않지만, **온체인 지급도 안 일어난다.**

```bash
# 어테스터 전용 키. **에스크로 owner 키와 다른 키다** (2026-08-03 분리).
# Jenkins Credentials(Secret text) `NARU_ATTESTOR_KEY` 에 있고, 잡은
# StringBinding 으로 받아 쓴다 — 잡 설정에 평문으로 두지 않는다.
ATTESTOR_PRIVATE_KEY=$NARU_ATTESTOR_KEY
SOCIAL_SCHEMA_UID=0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df
CREDENTIAL_SCHEMA_UID=0x5ff3603d2f569ee5324167478fe051361d1b41d64468c580530777098abcabab
PREAPPROVAL_SCHEMA_UID=0xfe0041e27d455cce62db1360aa46a29acf372389c468d6aa86d4033e9627ede5
IDENTITY_SCHEMA_UID=0x851cca7c4b3e9aaeb917e7b8937fcd08bc9efc4996f6bf50951aab5f88587307
NEXT_PUBLIC_SOCIAL_SCHEMA_UID=0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df
NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA
# 크리에이터 세션 서명 키 (2026-08-03 추가). 없으면 프로세스마다 임의 값을 쓰므로
# 재배포·재시작 때 로그인이 전부 풀린다. 아무 임의 문자열이면 되고 16자 이상이어야 한다.
SESSION_SECRET=$NARU_SESSION_SECRET   # Credentials 'NARU_SESSION_SECRET'
```

`SESSION_SECRET`이 없으면 배포가 깨지지는 않지만 크리에이터가 재배포마다 다시
로그인해야 하고, 인스턴스를 둘 이상 띄우면 서로 세션을 못 읽는다
(`web/lib/server/session.ts`).

`ATTESTOR_PRIVATE_KEY`에는 **`NEXT_PUBLIC_`을 붙이지 말 것.** 붙이면 번들에 들어가
브라우저로 나간다.

### 디스코드 · 퀴즈 미션 (2026-10-10 추가)

디스코드 서버 가입 미션(`discord_join`)은 아래 넷이 다 있어야 켜진다. 없으면 화면이 "디스코드 확인이 아직 설정되지
않았어요" 를 띄운다. 디스코드 개발자 포털에서 앱 하나를 만들고 Bot 을 켠다 — 권한은 0 이다(멤버 조회만 한다).
OAuth2 Redirect 에 `https://narupay.com/api/discord/callback` 과 `https://naru.compounding.co.kr/api/discord/callback` 을 넣는다.

```bash
DISCORD_CLIENT_ID=…                 # 앱 id (공개값)
DISCORD_CLIENT_SECRET=$NARU_DISCORD_CLIENT_SECRET
DISCORD_BOT_TOKEN=$NARU_DISCORD_BOT_TOKEN
DISCORD_ID_SECRET=$NARU_DISCORD_ID_SECRET   # 32자 이상 · openssl rand -hex 32 · 한 번 정하면 안 바꾼다 (텔레그램과 같은 이유)
```

- **등록 완료 (2026-10-10 · 빌드 #188):** 앱 `NaruPayBot`(id `1558395098373554177`). Credentials
  `NARU_DISCORD_CLIENT_SECRET` · `NARU_DISCORD_BOT_TOKEN` · `NARU_DISCORD_ID_SECRET` · `NARU_QUIZ_SECRET` 을 만들고
  잡에 StringBinding + `.env.local` 다섯 줄을 넣었다. ID 비밀 · 퀴즈 비밀은 서버에서 `openssl rand -hex 32` 로 만들어
  **Jenkins 에만** 있다. 바꾸기 전 잡 설정 사본은 서버 `~/naru-frontend-config.backup-*.xml`
- 봇 토큰 · Client Secret 은 대화에 노출된 값이다. 정식 오픈 전 개발자 포털에서 Reset 하고 Credential 만 갱신한다
- 봇을 서버에 넣는 링크: `https://discord.com/oauth2/authorize?client_id=1558395098373554177&scope=bot&permissions=0`

퀴즈(`quiz`)는 답을 서버 비밀로 HMAC 한다. `QUIZ_SECRET` 이 없으면 `SESSION_SECRET` 을 쓴다.
⚠️ **이 값을 바꾸면 이미 예치한 퀴즈는 영영 맞힐 수 없다.** 세션 비밀을 돌릴 계획이 있으면 먼저 `QUIZ_SECRET` 을 따로 둔다.

다른 체인을 읽는 미션(tx · 보유)은 키 없는 공개 RPC 를 쓴다 (`web/lib/chain/evmChains.ts`). 설정할 것이 없다.

### 파트너 연결 미션 (Cashback Bake)

연결 미션(`partner_connect`)은 아래 둘이 다 있어야 지급한다. 없으면 "지금 연결 기록을 확인하지 못했어요" 로 답하고 지급하지 않는다.
서버에서만 읽는 값이다 — `NEXT_PUBLIC_` 을 붙이지 않는다.

```bash
CASHBACKBAKE_API_BASE=https://…      # 끝의 /agent/partner/… 앞까지. https 만 받는다
CASHBACKBAKE_PARTNER_KEY=$NARU_CASHBACKBAKE_PARTNER_KEY
```

이 코드가 라이브에 나간 것을 확인한 뒤 예치한다. 캠페인이 열려 있는 동안에는 이 코드보다 앞선 판으로 되돌리지 않는다 — 앞선 판은 이 미션의 규칙을 모른다.

### 텔레그램 미션 (M4 · 2026-10-05 추가)

텔레그램 그룹 가입 미션(`telegram_join`)은 아래가 다 있어야 돈다. 하나라도 없으면 화면은
"텔레그램 확인은 아직 준비 중이에요" 를 띄우고 버튼을 그리지 않는다 (거짓 버튼을 두지 않는다).

```bash
# 봇 토큰. 위젯 서명을 확인하고 getChatMember 를 부른다. Credentials 'NARU_TELEGRAM_BOT_TOKEN'
TELEGRAM_BOT_TOKEN=$NARU_TELEGRAM_BOT_TOKEN
# 텔레그램 user id 에 씌우는 HMAC 비밀 (32자 이상). Credentials 'NARU_TELEGRAM_ID_SECRET'
TELEGRAM_ID_SECRET=$NARU_TELEGRAM_ID_SECRET
# 위젯이 그릴 봇 이름 (@ 없이). 빌드 시점에 들어간다
NEXT_PUBLIC_TELEGRAM_BOT=naru_mission_bot   # 2026-10-05 생성 (t.me/naru_mission_bot)
```

- **등록 완료 (2026-10-06):** Credentials `NARU_TELEGRAM_BOT_TOKEN` · `NARU_TELEGRAM_ID_SECRET` 을 만들고 잡에
  StringBinding + `.env.local` 세 줄을 넣었다. ID 비밀은 서버에서 `openssl rand -hex 32` 로 만들어 **Jenkins 에만**
  있다 — 다른 사본이 없다. Jenkins 를 옮기거나 잃으면 이 값부터 챙긴다
- 봇 토큰은 테스트용으로 대화에 노출된 값이다. 정식 오픈 전 BotFather `/revoke` 로 바꾸고 Credential 만 갱신한다
- ⚠️ **`TELEGRAM_ID_SECRET` 은 한 번 정하면 바꾸지 않는다.** 체인 신원에 이 값으로 만든 HMAC 이
  적힌다. 바꾸면 이미 묶인 텔레그램 계정이 다른 값이 되어 **다른 지갑에 또 묶일 수 있다**
  (`web/lib/server/telegram.ts`)
- BotFather 에서 `/setdomain` 으로 사이트 도메인을 등록해야 위젯이 뜬다. **봇 하나에 도메인 하나뿐이다** —
  참여자가 실제로 여는 도메인(프로젝트 페이지 주소)으로 등록한다. 다른 도메인에서는 버튼이 안 뜬다.
  localhost 는 등록이 안 된다 — 로컬에서는 버튼이 안 보이는 게 정상이다
  - **지금 등록값은 `narupay.com` 이다** (2026-10-22 · 전에는 `naru.compounding.co.kr` 이라 narupay.com 에서 "Bot domain invalid" 로 막혀 있었다).
    그래서 `www.narupay.com` · `naru.compounding.co.kr` 의 화면 경로는 narupay.com 으로 307 리다이렉트한다 (`web/next.config.js` · `/api` 는 제외)
- 봇을 **그룹에 넣어야** 명단을 물을 수 있다 (채널이면 관리자로). 안 넣으면 `getChatMember` 가
  "chat not found" 를 주고, 화면은 "지금 확인하지 못했어요" 를 띄운다 — 참여자 탓으로 돌리지 않는다
- 비공개 그룹(`t.me/+…`)은 숫자 chat id 가 필요하다: 봇을 넣고 그룹에 메시지 하나 → `web/tools/telegramChats.mts`
- NARU 그룹: `NaruPay` · 미션에 고정된 chat id `-5240350189` (일반 그룹, 2026-10-05).
  **2026-11-02 슈퍼그룹 `-1004365925140` 으로 바뀌었다** — 봇을 권한을 고른 관리자로 올리는 순간 텔레그램이 바꾼다.
  가입 확인(`checkMembership`)과 들어가는 순간 적립(`joinCredit.ts` 의 `migratedChatId`) 둘 다 옛 id 의
  `migrate_to_chat_id` 를 따라가므로 미션을 다시 만들 필요는 없다. 초대 링크(`t.me/+v7Us…`)도 그대로 산다.
  봇(@naru_mission_bot)은 이 슈퍼그룹의 **권한 없는 관리자**다 — 가입 이벤트만 받으면 되므로 다른 권한은 주지 않는다
- `NEXT_PUBLIC_TELEGRAM_BOT` 과 `TELEGRAM_BOT_TOKEN` 은 **같은 봇**이어야 한다. 다르면 위젯은 뜨는데
  모든 청구가 `tg_auth_invalid` 로 떨어진다
- `TELEGRAM_ID_SECRET` 이 새면 체인의 HMAC 값에서 텔레그램 user id 를 되찾을 수 있다 (id 가 10자리 숫자라
  다 대입해 볼 수 있다). 비밀 관리는 어테스터 키와 같은 급으로 한다 (`PRIVACY.md`)

### 들어가는 순간 적립 — 봇 이벤트 소비자 (2026-10-15)

web 서버가 뜰 때 `instrumentation.ts` 가 텔레그램 `getUpdates` 롱폴링과 디스코드 게이트웨이를 띄운다
(`web/lib/server/botEvents.ts`). 연결해 둔 사람이 그룹 · 서버에 들어가면 그 자리에서 적립한다 (`TODO.md` §3.8).

- **PM2 인스턴스 1 이 전제다.** 둘이면 텔레그램이 409 로 하나를 막고, 디스코드는 두 번 적립을 시도한다
- 같은 봇 토큰을 쓰는 다른 서버(스테이징 · 로컬에 토큰을 넣은 경우)는 `NARU_BOT_EVENTS=0` 으로 끈다. 텔레그램은
  소비자를 하나만 받는다 — 둘이 돌면 업데이트를 나눠 가져서 어느 쪽도 다 못 본다
- **텔레그램:** 봇이 그 그룹의 **관리자**여야 가입 이벤트(`chat_member`)가 온다. 미션 만들기의 그룹 고르기가
  관리자가 아니면 "관리자로 올려 주세요" 를 띄운다. 웹훅을 걸면 `getUpdates` 가 막힌다 — 웹훅을 쓰지 않는다
- 봇을 넣은 그룹 목록은 **색인기 DB**(`kv_store` · `tg-group`, 90일)에 남는다 (2026-10-28 · MISSION-GAPS.md D2). 봇을 넣은
  사람의 user id 가 들어 있다 — 그 사람이 미션을 만들 때 자기 그룹을 고르게 하려고. 전에 쓰던 `web/.data/telegram-groups.json` 은
  이 판이 처음 뜰 때 옮기고 `.imported` 로 이름을 바꾼다. 지워져도 봇을 뺐다 다시 넣으면 된다
- 초대 재시도 · 캠페인 참여 전 가입 · 퀴즈 오답 횟수 · 매일 체크인 하루 인원도 같은 DB 에 있다 — 재배포해도 이어진다.
  색인 서버(`INDEXER_URL`)가 없으면 프로세스 메모리로 돈다(로컬)
- **디스코드 (사용자가 할 일):** 개발자 콘솔 › Bot › Privileged Gateway Intents › **SERVER MEMBERS INTENT** 를 켠다.
  안 켜면 게이트웨이가 4014 로 끊기고 로그에 남는다 — 이벤트 적립만 안 되고 연결 · "다시 확인" 경로는 돈다.
  봇이 100개 서버를 넘으면 이 인텐트는 심사를 받아야 한다

### 어테스터 키 분리 (2026-08-03 완료)

이 키는 "조건이 충족됐다"고 선언하는 권한이다. 예전에는 에스크로 owner 키와 같은
값이었다 — owner 는 UUPS 업그레이드 권한을 쥐고, 업그레이드는 사실상 인출 권한이다.
그 키를 잡 105개가 호스트를 공유하는 Jenkins 에 두는 건 위험해서 분리했다.

| | |
|---|---|
| 어테스터 주소 | `0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA` |
| 키 보관 | Jenkins Credentials(Secret text) `NARU_ATTESTOR_KEY` |
| 에스크로 등록 | `setCredentialConfig(CREDENTIAL_SCHEMA_UID, 새_어테스터)` — tx `0xcd04d0e1…e8efaa` |
| 가스 | 0.002 ETH 충전 (tx `0x223d9931…ddb4ba`) |
| 팁 | 서버 tx 는 우선순위 팁 1만 wei(`web/lib/server/serverChain.ts`). 블록이 차서 지급이 늦어지면 Jenkins 잡 `.env.local` 에 `SERVER_GAS_TIP_WEI=<정수 wei>` 를 넣어 올린다. 노드 기본값(1,000,000 wei)이면 한 건 약 0.00000048 ETH, 1만 wei 면 약 0.000000005 ETH (2026-11-30) |

⚠️ **가스가 바닥나면 지급이 전부 멈추고, 로그에는 `attest reverted` 로만 찍힌다** (2026-11-16~18).
노드가 수수료를 붙인 `eth_estimateGas` 의 잔고 부족을 `execution reverted` 로 돌려줘서 컨트랙트 문제처럼 보인다.
그때는 새 지갑 1,174개 파밍이 3시간에 0.0014 ETH 를 태웠고, 이틀 동안 아무도 몰랐다. 그래서 둘을 붙였다:

- **경보** — 색인기가 10분마다 잔고를 보고 `ATTESTOR_LOW_ETH`(0.0003) 아래면 LAEM #봇-로그에 한 번, 하루 넘게
  안 풀리면 #업무에 하루 한 번, 풀리면 #봇-로그에 알린다 (`backend/src/module/alert/`). 토큰은 Jenkins Credentials
  `NARU_ALERT_DISCORD_TOKEN`(Denis Agent 봇) → `ALERT_DISCORD_TOKEN`
- **IP 당 지갑 상한** — 참여 · 셀프 청구 미션은 한 IP(Cloudflare `cf-connecting-ip`, IPv6 는 /64)에서 하루 지갑 3개까지
  (`web/lib/server/walletGate.ts`, `WALLETS_PER_IP_PER_DAY` 로 바꾼다)

채우기: `eval "$(script/env-keychain.sh project)" && cast send 0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA --value 0.001ether --private-key $PRIVATE_KEY --rpc-url https://sepolia-rpc.giwa.io`
(2026-11-18 0.001 ETH · tx `0x3d9c5540…c75f`)

⚠️ **이미 만들어진 캠페인의 `attestor` 는 바꿀 수 없다.** 옛 키로 만들어진 캠페인
0~3번은 우리가 `pay()` 를 부를 수 없다. 크리에이터 목록에서 그런 캠페인을 걸러낸다
(`foreignAttestor`) — 조건을 채워도 돈이 안 나가므로 권하면 헛일이 된다.

⚠️ **Jenkins Credentials 는 값을 되읽을 수 없다.** 키를 잃으면 새 키로 다시 분리해야
하고, 그 시점 이전 캠페인은 지급이 막힌다.

### 크레덴셜 스키마 (2026-08-02, 1회 작업 — 이미 끝냈다)

`joinCampaign`은 참여 자격 어테스테이션을 요구하는데, 배포 직후 컨트랙트의
`credentialSchema`가 0이라 **모든 Reputation 캠페인이 참여 불가**였다. 재배포하면
다시 해야 한다.

```bash
DEF='address influencer,uint32 score,bytes32 category,uint32 categoryCount,uint64 followers,bytes32 platform,uint64 issuedAt,bytes32 sourceHash'
cast send 0x4200000000000000000000000000000000000020 'register(string,address,bool)' "$DEF" \
  0x0000000000000000000000000000000000000000 true --private-key $PK --rpc-url $RPC
cast send $ESCROW 'setCredentialConfig(bytes32,address)' $CREDENTIAL_SCHEMA_UID $ATTESTOR --private-key $PK --rpc-url $RPC
```

### 확인

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://naru.compounding.co.kr/
```

### 인프라를 건드려야 할 때 — portman

DNS·nginx·SSL은 전부 [portman](https://internal.compounding.co.kr/portman) API로 한다.
슬래시 커맨드가 있다: `/portman-status` · `/portman-nginx` · `/portman-dns` · `/portman-provision`.
자격증명은 `~/.claude/.env` (`PORTMAN_API_URL`, `PORTMAN_API_KEY`).

```bash
source ~/.claude/.env
# 점유 포트 확인
curl -s -H "x-api-key: $PORTMAN_API_KEY" "$PORTMAN_API_URL/nginx/sites" \
  | jq '[.data.sites[].locations[].proxyPort] | sort | unique'
# 포트 변경 (ecosystem.config.js도 같이 고칠 것)
curl -s -X PUT "$PORTMAN_API_URL/nginx/sites/naru.compounding.co.kr" \
  -H "x-api-key: $PORTMAN_API_KEY" -H "Content-Type: application/json" \
  -d '{"locations":[{"path":"/","port":3160,"proxyType":"frontend"}],"ssl":true}'
```

> ⚠️ **새 사이트를 만들 때는 앱을 먼저 띄우고 SSL을 나중에 건다.**
> `POST /nginx/sites`에 `ssl:true`를 주면 `success`가 오지만 실제로는 HTTP-only로 끝난다.
> `/` 전체가 죽은 백엔드로 프록시돼서 ACME 챌린지도 502를 받기 때문이다.
> 앱이 뜬 뒤 `PUT`으로 `ssl:true`를 다시 걸면 발급된다. 실제로 이 순서로 뚫었다.

### 알려진 것

- Next가 워크스페이스 루트를 `/var/lib/jenkins`로 잘못 추론한다(그 위치의 `package-lock.json` 때문).
  `next start`라 지금은 무해하지만 `output: "standalone"`으로 바꾸면 문제가 된다.
- `web/pnpm-workspace.yaml`의 `allowBuilds`는 pnpm 10+ 필드다. `packageManager`로 버전을
  고정해 두지 않으면 서버의 낮은 pnpm이 이 파일을 못 읽고 죽는다.

---

## 색인 서버 — `backend/` (2026-10-07)

**바깥에 노출되지 않는다.** `127.0.0.1:3170` 만 듣고, 웹의 서버 코드가 부른다.
그래서 nginx·DNS·SSL 작업이 없다 — portman 을 건드릴 일이 없다.

| 항목 | 값 |
|---|---|
| 서버 | `SERVER_IP` (웹과 같은 서버) |
| 포트 | **3170** (nginx 프록시 없음. `127.0.0.1` 바인드) |
| Jenkins 잡 | `naru-backend` |
| 워크스페이스 | `/var/lib/jenkins/workspace/naru-backend` |
| PM2 앱 | `naru-backend` |
| DB | `SERVER_IP` 의 `naru` (PostgreSQL 14.23 · 소유자 `naru`) |

왜 필요한지와 API 목록은 `backend/README.md` 에 있다.

### 빌드가 하는 일

```bash
source /opt/nvm/nvm.sh && nvm use v24
cd $WORKSPACE/backend      # 앱은 저장소 루트가 아니라 backend/ 에 있다
corepack enable && corepack prepare --activate
install -m 600 /var/lib/jenkins/naru-backend.env .env   # 아래 §환경변수
pnpm install --frozen-lockfile
pnpm run build             # nest build + tsc-alias (경로 alias 를 상대경로로 바꾼다)
pnpm run migration:run     # ⚠️ 빌드마다 돈다. 이미 적용된 것은 건너뛴다
PM2=/opt/nvm/versions/node/v21.7.3/bin/pm2    # 데몬과 같은 판으로 고정한다
$PM2 delete naru-backend; $PM2 start ecosystem.config.js; $PM2 save
curl http://127.0.0.1:3170/health             # 60초까지 기다리고, 안 되면 빌드를 실패시킨다
```

⚠️ **`PM2` 를 절대경로로 고정하는 이유.** PM2 데몬이 node v21.7.3 위에서
6.0.8 로 떠 있다. 빌드용 노드(v24)의 pm2 를 쓰면 판이 어긋나
`In-memory PM2 is out-of-date` 경고가 stdout 을 오염시킨다 (웹 잡과 같은 규칙).

⚠️ **`reload` 가 아니라 `delete` + `start` 다.** `reload` 는 저장된 환경을
물고 갈 수 있어서 `.env` 를 고쳐도 안 바뀔 수 있다. 색인기는 바깥에 노출되지
않으므로 2초 공백이 보이지 않고, 커서가 있어 그 자리에서 이어진다.

⚠️ **`NEXT_PUBLIC_*` 과 달리 여기 환경변수는 런타임에 읽는다.** 번들에 박히지
않으므로 `.env` 만 고치고 `pm2 restart` 해도 반영된다.

⚠️ **`pnpm run build` 에서 `tsc-alias` 를 빼면 안 된다.** `@config/*` 같은 경로
alias 를 tsc 가 출력에 그대로 남기므로, 안 돌리면 `MODULE_NOT_FOUND` 로 죽는다.

### 환경변수 — 비밀은 Credentials, 나머지는 서버 파일

**비밀: Jenkins Credentials** (2026-11-09 옮김). 잡이 StringBinding 으로 받아 `backend/.env` 에 써 넣는다.

| 자격증명 | 변수 |
|---|---|
| `NARU_DB_URL` | `DATABASE_URL` — Postgres 접속 URL (비밀번호 포함) |
| `NARU_ALERT_DISCORD_TOKEN` | `ALERT_DISCORD_TOKEN` — 어테스터 가스 경보를 보낼 Discord 봇 토큰 (2026-11-18) |

**나머지: `/var/lib/jenkins/naru-backend.env`** (`chmod 600` · 소유자 `jenkins`). 잡이
빌드할 때 이걸 `backend/.env` 로 복사하고, 그 뒤에 자격증명 값을 덧붙인다. 파일에 `DATABASE_URL` 이 남아 있어도
지우고 다시 쓰므로 자격증명이 이긴다. 값을 바꾸려면 파일(또는 자격증명)을 고치고 다시 빌드한다.

전에는 DB 비밀번호도 이 파일에 있었다. 자격증명 등록에 Jenkins 재시작이 필요하다고 봤기 때문인데, API 토큰으로
자격증명 생성과 잡 설정 변경이 재시작 없이 된다 (빌드 #134 로 확인). 파일의 `DATABASE_URL` 줄은 지웠다.

```bash
# Postgres — Jenkins Credentials NARU_DB_URL. 파일에는 없다
# DATABASE_URL=postgresql://naru:<비밀번호>@SERVER_IP:5432/naru

# 체인. 웹의 잡 설정에 있는 값과 **같아야 한다** — 다르면 서로 다른 캠페인을 본다.
ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251
ESCROW_FROM_BLOCK=32151557
LOG_MAX_SPAN=10000

# 에스크로 v2 (2026-10-08 추가). 비우면 escrow-v2 줄기를 건너뛴다.
# ⚠️ ESCROW_ADDRESS 를 이 값으로 바꾸지 않는다 — v1 을 처음부터 다시 읽고 v1 을 잃는다.
ESCROW_V2_ADDRESS=0x431333FF1FacB1224b30d13155FAc87Adf468Aa0
ESCROW_V2_FROM_BLOCK=38095508

# 색인할 EAS 스키마. 비운 것은 건너뛴다.
SOCIAL_SCHEMA_UID=...
CREDENTIAL_SCHEMA_UID=...
CAMPAIGN_SCHEMA_UID=...
IDENTITY_SCHEMA_UID=...
PROJECT_SCHEMA_UID=...
PREAPPROVAL_SCHEMA_UID=...

# v2 스키마 (2026-10-08 추가). 위와 따로 eas-v2 줄기가 v2 배포 블록부터 읽는다 —
# 위 목록에 섞으면 eas 를 처음부터 다시 읽는다 (backend/README.md §줄기 넷).
JOIN_V2_SCHEMA_UID=0x9f4686d5549b7ce7901dbd6a8b16a801964d29413b75403abbcd18f4e812f683
PERF_V2_SCHEMA_UID=0xcb164eaf1e4c9cdc5f0b6595a5e6a6abbef0a38845eee0796d5e25ab8310fedb
PREAPPROVAL_V2_SCHEMA_UID=0x6129028349364d805d7a858b82e65e293351ba60ee1e40efcf1e8de7409d9d4d

PORT=3170
NODE_ENV=production

# Redis. 비워도 돈다 — 잠금이 프로세스 안에만 살고 읽기 캐시가 꺼진다.
# PM2 instances 가 1 인 한 그래도 맞게 동작한다.
REDIS_URL=
```

### 웹이 색인 서버를 쓰게 하는 값은 Jenkins 가 아니라 저장소에 있다

```js
// web/ecosystem.config.js — apps[0].env
INDEXER_URL: "http://127.0.0.1:3170",
```

⚠️ **이걸 비우면 웹이 전처럼 RPC 로 전 구간을 훑는다.** 580덩이라 GIWA 쿼터에
걸려 끝나지 않고, 8초 뒤 "순위를 못 읽음" 으로 그린다.

**왜 잡 설정(`.env.local` 히어독)이 아니라 PM2 설정인가** — 잡 설정을 고치려면
Jenkins 가 디스크에서 설정을 다시 읽어야 하고, 그 방법은 재시작이다. 같은
Jenkins 에 다른 프로젝트 잡이 60여 개 있다. `INDEXER_URL` 은 서버 코드만 읽는
런타임 값이라 PM2 `env` 로 충분하고, 저장소에 있으니 배포마다 따라간다.

### 1회 작업

| | 상태 |
|---|---|
| 포트 3170 비어 있는지 | ✅ 확인 (2026-10-07 · `ss -ltnp` 에 없음) |
| DB·마이그레이션 | ✅ 적용 |
| 백엔드 첫 배포 + PM2 등록·`pm2 save` | ✅ 수동으로 함 (아래 §수동 배포) |
| 웹에 `INDEXER_URL` | ✅ `web/ecosystem.config.js` |
| 잡 XML·env 파일을 서버에 올려 둠 | ✅ `/var/lib/jenkins/jobs/naru-backend/config.xml` (사본: `ops/jenkins-naru-backend.xml`) |
| Jenkins 가 그 잡을 인식 (앞으로 자동 배포) | ✅ 2026-10-07 22:45 KST 에 잡이 생겼다 (#1 은 사용자 `boxfox` 가 수동 실행). 재시작은 하지 않았다 — Jenkins 기동 시각이 2026-09-23 그대로다. 서버 설정은 `ops/jenkins-naru-backend.xml` 과 같다 (2026-10-08 대조) |

**`dev` 에 푸시하면 `backend/` 도 자동 배포된다** (2026-10-08 확인 — 푸시 → #3 성공, 14.5초).
웹 잡과 같은 GitHub 웹훅으로 돈다. 잡을 다시 만들어야 하면 `ops/README.md` 의 세 길을 쓴다 —
API 토큰이 `~/.cursor/jenkins.env` 에 있으므로 2번(재시작 없음)이 된다.

### 수동 배포

잡이 있으니 평소엔 쓰지 않는다. 잡이 깨졌거나 Jenkins 가 내려가 있을 때만.

```bash
ssh bake-tailscale    # 공인 22 는 fail2ban 으로 막혀 있다. Tailscale 로 붙는다
                      # 맥북 Air 에는 이 별칭이 없다 — `ssh bake-server` (Secretive 키) 로 붙는다
sudo -u jenkins bash -lc '
  cd /var/lib/jenkins/workspace/naru-backend
  git fetch origin dev && git reset --hard origin/dev
  source /opt/nvm/nvm.sh && nvm use v24
  cd backend && corepack enable && corepack prepare --activate
  pnpm install --frozen-lockfile && pnpm run build && pnpm run migration:run
  /opt/nvm/versions/node/v21.7.3/bin/pm2 restart naru-backend --update-env
'
```

⚠️ **`.env` 는 워크스페이스에 남겨 두고 git 이 지우지 않는다** (`backend/.gitignore`).
비밀번호가 들어 있어 `chmod 600` 이고, 다시 만들어야 하면 §환경변수를 쓴다.

### 확인

```bash
# 서버에서 (ssh bake-tailscale)
curl -s http://127.0.0.1:3170/health/ready
curl -s http://127.0.0.1:3170/v1/status      # 색인이 어디까지 · 백필 끝났나
curl -s "http://127.0.0.1:3170/v1/leaderboard?limit=5"
for S in project identity campaignMeta social credential preapproval joinV2 perfV2 preapprovalV2; do
  echo -n "$S: "; curl -s "http://127.0.0.1:3170/v1/attestations?schema=$S&limit=2000" | grep -o '"uid"' | wc -l
done
```

`/v1/status` 는 이렇게 나와야 한다 — **`backfilled` 가 둘 다 `true` 여야** web 이
결과를 믿는다:

```json
{"cursors":{"eas":"38014385","escrow":"38014385"},"backfilled":{"escrow":true,"eas":true}}
```

v2 키를 넣었으면 `escrow-v2` · `eas-v2` 도 나와야 한다. **안 나오면 서버의 env 파일에
v2 키가 없다** — 위 §환경변수 블록의 v2 줄을 `/var/lib/jenkins/naru-backend.env` 에
넣고 다시 빌드한다. 새 표(`accrual` · `claim`)는 빌드의 `migration:run` 이 만든다.

### 배포 뒤 끝단 확인 (여기까지 봐야 끝이다)

색인 서버가 떠 있는 것과 화면이 그려지는 것은 다르다. 2026-10-07 에 색인 서버가
정상인데도 스키마 UID 가 비어 있어 프로젝트 페이지가 "프로젝트 정보를 지금 읽지
못했어요" 로, 랜딩이 "모집 중인 광고가 없습니다" 로 나갔다. **HTML 을 직접 긁어
본다.**

```bash
# 배포 직후 첫 요청에 되는지가 핵심이다 (ISR 이 덮기 전)
curl -s https://narupay.com/ko | grep -c '"onchainId":'          # 0 이면 빈 랜딩이다
curl -s https://narupay.com/ko/naru | grep -o '"status":"[a-z_]*"' # "ok" 여야 한다
curl -s https://narupay.com/ko/naru | grep -o '"rankUnreadable":[a-z]*'  # false 여야 한다
curl -s https://narupay.com/api/campaigns | head -c 120           # error 가 없어야 한다
```

빌드 로그에도 흔적이 남는다 — `빈 목록으로 내보낸다` 가 있으면 랜딩이 비어 나갔다.

### 알려진 것

- **첫 기동은 백필이다.** 에스크로 시작 블록부터 580덩이를 읽으므로 몇 분 걸린다.
  한 틱에 50만 블록씩 끊어서 전진하고 매 틱마다 커서를 저장하므로, 중간에 죽어도
  그 자리에서 이어진다. 끝나면 `머리 블록(…)까지 따라붙었다` 가 로그에 찍힌다
- **`instances` 를 1 에서 올리지 말 것.** 색인기가 프로세스마다 돌면 같은 구간을
  여럿이 읽어 요청 수가 배수로 늘어나는데, GIWA 가 막는 것이 요청 수다
  (24초 162건). Redis 잠금을 켜면 안전하지만 `REDIS_URL` 이 비면 잠금이
  프로세스 안에만 산다
- **색인 서버가 죽어도 웹은 뜬다.** 순위표만 "못 읽음" 이 된다 —
  RPC 로 되돌아가지 않는다 (되돌아가면 쿼터에 걸려 어차피 안 되고, 그 사이
  페이지가 붙잡힌다)
- **`ESCROW_FROM_BLOCK` 을 바꾸면 커서가 리셋되고 통째로 다시 읽는다.** 앞으로
  당긴 구간이 DB 에 없으므로 그게 맞다

---

## 로그 캐시는 디스크에 남는다 (2026-11-30)

`getLogsCached` 의 누적 로그를 jenkins 홈 `~/.naru-log-cache/` 에 둔다(`web/lib/server/logCacheStore.ts`). 전에는 재시작마다
에스크로 시작 블록부터 다시 훑어(키마다 천 덩이 넘게) 공개 노드 쿼터를 몇 분씩 넘겼고, 그동안 체크인 · 지급이 떨어졌다.
파일 이름에 설정 지문(주소 · 스키마 · 시작 블록 · RPC · 어테스터 키 해시)이 들어가서 그 값이 바뀌면 처음부터 한 번 읽는다.
이상하면 그 폴더를 지우면 된다(다음 조회가 처음부터 읽는다). 끄기: `NARU_LOG_CACHE=0`.

## 유료 RPC — Jenkins Credentials 하나를 web 과 색인기가 같이 쓴다 (2026-11-09)

GASOK Phase 3 파트너 혜택으로 Quicknode(Accelerate · 12개월)와 Alchemy($1,000 크레딧)를 받았다.
공개 노드(`sepolia-rpc.giwa.io`)의 쿼터(24초 162건)가 지급 경로를 막던 것을 푸는 용도다.

코드는 환경변수 `GIWA_RPC_URLS`(쉼표로 여럿)를 읽는다. 적은 순서대로 묻고, 전부 실패하면 공개 노드로 간다.
**비어 있으면 공개 노드만 쓴다 — 전과 똑같다.** 그래서 키 없이 먼저 배포해도 된다.

### 키를 받으면 — **web 은 2026-11-30 묶었다 (Alchemy 무료 키 하나)**

> Credentials `NARU_GIWA_RPC_URLS`(Alchemy `naru-server`) → `naru-frontend` 잡 `deployCreds` + 배포 `.env.local` 의 `GIWA_RPC_URLS`.
> 바꾸기 전 잡 설정은 서버 `/root/naru-frontend-config.backup-20261130.xml`. 묶은 뒤 `[rpc]` 집계에 `#1:eth_call` · `#1:eth_sendRawTransaction` 이 찍힌다.
> **naru-backend 는 안 묶었다**(아래 사정). Quicknode 를 받으면 쉼표로 뒤에 더하고, 로그까지 큰 구간을 받으면 `GIWA_RPC_PAID_LOGS=1`.

> 2026-11-30: Alchemy 앱 `naru-server`(`aefunk5ge228bpvo`, GIWA Sepolia)를 만들었다(boxfoxsg619 Google 로그인). **아직 안 묶었다** —
> 무료 요금제는 `eth_getLogs` 를 **10블록**까지만 받는다. 우리 요청 대부분이 1만 블록 단위 로그 조회라 그대로 묶으면 로그 조회가 깨진다.
> 크레딧 코드(메일 11/09 「Your Alchemy credits」, 90일)로 Pay As You Go 로 올린 뒤 묶는다. Quicknode 는 쿠폰(메일 11/11)만 받았고 가입 전이다.
> 그래서 web 은 `eth_getLogs` 를 공개 노드로만 보내고(`GIWA_RPC_PAID_LOGS=1` 이면 유료에도) 나머지만 유료 노드로 보낸다 —
> 무료 키로도 지급 · 영수증 · 상태 읽기는 유료 노드를 탄다. 무료 한도(월 CU)가 차면 429 로 공개 노드에 넘어간다.
> **색인기(naru-backend)에는 묶지 않는다** — 일이 거의 다 로그 조회다.

1. Credentials(Secret text) `NARU_GIWA_RPC_URLS` 를 만든다. 값 예: `https://<quicknode 엔드포인트>/<토큰>/,https://giwa-sepolia.g.alchemy.com/v2/<키>`
   — API 로 만들 수 있다 (`/credentials/store/system/domain/_/createCredentials`). Jenkins 재시작은 필요 없다
2. 두 잡에 StringBinding `NARU_GIWA_RPC_URLS` 를 더한다. **자격증명을 먼저 만든다** — 없는 자격증명을 묶으면 빌드가 깨진다
3. 잡 스크립트에 한 줄씩:
   - `naru-frontend` 의 `.env.local` 히어독: `GIWA_RPC_URLS=$NARU_GIWA_RPC_URLS` (`next start` 가 실행 때 읽는다. 번들에는 안 박힌다)
   - `naru-backend`: `printf 'GIWA_RPC_URLS=%s\n' "$NARU_GIWA_RPC_URLS" >> .env` (`DATABASE_URL` 줄 아래)
4. 두 잡을 빌드한다. 색인기 로그 첫 줄에 `유료 RPC 2개 → 공개 노드 순서로 묻는다` 가 떠야 한다
5. Quicknode · Alchemy 대시보드에서 키를 서버 IP 로 제한하고, Alchemy 에 사용량 알림을 건다

⚠️ **잡 설정을 API 로 올릴 때 XML 선언을 `1.0` 으로 바꾼다.** 받아 온 그대로(`<?xml version="1.1"`) 올리면
Jenkins 2.580 이 500 을 낸다 — 바꾸지 않은 설정을 그대로 올려도 500 이다 (2026-11-09 실측). 1.0 으로 올리면 저장은 1.1 로 된다.

### 동작

- 코드: web 은 `lib/chain/rpc.ts` 의 `giwaTransport` (서버 코드 6곳이 이걸 쓴다), 색인기는
  `backend/src/module/chain/rpc.service.ts`. 유료 노드는 재시도 1회 뒤 다음으로 넘어가고, 공개 노드만 긴 재시도(최대 31초)를 한다
- web 서버 로그의 `[rpc] N req/min` 에 유료 노드 요청은 `#1:eth_call=…` 처럼 순번이 붙는다. URL 은 찍지 않는다 — 키가 들어 있다
- 회귀 테스트: web `test/rpc.mts` (`pnpm check`), 색인기 `src/module/chain/rpc-fallback.spec.ts`

⚠️ **`NEXT_PUBLIC_GIWA_RPC` 에 유료 URL 을 넣지 말 것.** 번들에 박혀 브라우저로 나간다. Alchemy 는 카드에
물려 있어 남이 쓴 만큼 청구된다. 브라우저는 공개 노드를 쓴다 — 거래는 어차피 사용자 지갑이 보낸다.
가짜 키로 `next build` 해서 `.next/static` · `.next/server` 어디에도 안 들어가는 것을 확인했다 (2026-11-09).

⚠️ **로컬 포크면 유료 RPC 를 무시한다.** `NEXT_PUBLIC_GIWA_RPC`(web) · `GIWA_RPC`(색인기)가 `127.0.0.1` 이면
`GIWA_RPC_URLS` 를 안 쓴다. 체인 id 가 같아서, 안 막으면 포크 대신 실체인에 tx 가 나간다.

⚠️ **`LOG_MAX_SPAN` 은 1만 그대로 둔다.** 유료 노드의 `eth_getLogs` 구간 한도가 공개 노드보다 넓을 수 있지만
재 보기 전에는 올리지 않는다. 유료 노드가 구간을 거절하면 공개 노드로 넘어가므로 1만이면 어디서든 통한다.

`attestor/`(사람이 돌리는 CLI)는 그대로다. 유료 노드로 돌리려면 `RPC_URL` 에 URL 하나를 직접 넣는다.

## 에스크로 v2 실배포 (GIWA Sepolia, 2026-10-08) — 적립과 받기

설계는 `ESCROW-V2.md`. v1(#0~#15)과 **같이 산다** — v2 캠페인 id 는 1,000,000 부터라 안 겹친다.

| | |
|---|---|
| 프록시 | `0x431333FF1FacB1224b30d13155FAc87Adf468Aa0` (verify 완료) |
| 구현 | **`0xd09A60bC6fC3bBFad11769931b4570675cb275d8`** · `VERSION` 2.2.0 — 2026-12-01 `upgradeToAndCall` (`migrateBrand` 추가, 아래 「키」 §광고주 이관). 이전 구현 `0x8875EE2304AF9436f9d0527Ad4F9c8C99530B8E0` (2.1.0, verify 완료) · `0x7F36c7DB0aaf129240132BDC300F2e4799268640` (2.0.0) |
| 배포 블록 | **38,095,508** (색인 · 로그 읽기 시작점) |
| 소유자 | **`0xdc0a64763aE15987A25A89d551361885ea894AB7`** — 키체인 `naru:escrow-v2-owner` (2026-11-10 이전, 아래 「키」). 옛 소유자 `0x27Fc…755E` 는 저장소에 커밋됐던 키라 폐기. ⚠️ 메인넷 전에 멀티시그 + 타임락 |
| 믿는 어테스터 | `0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA` (지금 어테스터 · `setTrustedAttestor`) |
| JOIN_V2_SCHEMA_UID | `0x9f4686d5549b7ce7901dbd6a8b16a801964d29413b75403abbcd18f4e812f683` — 리졸버 = 프록시, 철회 불가 |
| PERF_V2_SCHEMA_UID | `0xcb164eaf1e4c9cdc5f0b6595a5e6a6abbef0a38845eee0796d5e25ab8310fedb` — 리졸버 = 프록시, 철회 불가 |
| PREAPPROVAL_V2_SCHEMA_UID | `0x6129028349364d805d7a858b82e65e293351ba60ee1e40efcf1e8de7409d9d4d` — 리졸버 없음, 철회 가능. 데이터 `(campaignId, termId, briefHash, draftHash)` |

```bash
# (최초 배포 기록. 지금 다시 돌린다면 PRIVATE_KEY 는 프로젝트 지갑, V2_OWNER 는 새 v2 owner 주소다 — 「키」)
eval "$(script/env-keychain.sh project)" && V2_OWNER=0xdc0a64763aE15987A25A89d551361885ea894AB7 \
ATTESTOR=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
forge script script/DeployV2.s.sol:DeployV2 --rpc-url giwa_sepolia --broadcast \
  --verify --verifier blockscout --verifier-url https://sepolia-explorer.giwa.io/api/
```

⚠️ **스키마의 리졸버는 영원히 고정이다.** 프록시를 버리면 위 두 스키마도 버린다 — 구현만 바꿀 때는 `upgradeToAndCall`.
⚠️ 관리(`setTrustedAttestor` · `unfreeze` · `setPaused` · 업그레이드)는 v2 owner 키(`script/env-keychain.sh v2-owner`)로 한다. 배포 키·광고주 키가 아니다.
⚠️ v1 `setPaused(true)` 는 웹 · 도구가 v2 로 옮긴 뒤에 한다 (`ESCROW-V2.md` §7).

### 2.1.0 — 마감 늘리기 (`extendDeadline`) · 2026-10-28

구현만 바꿨다. 프록시 · 스키마 · 저장값은 그대로다 (새 저장 칸 없음 — 함수 · 이벤트 `DeadlineExtended` · 오류 `DeadlineNotLater` · `VERSION` 만).

| | |
|---|---|
| 새 구현 배포 | `0x8875EE2304AF9436f9d0527Ad4F9c8C99530B8E0` · tx `0xc126102a14530b0f6d6b33ba039c8bfd1c72a9a4488720f8cf5a0ec3e7810d8d` (배포 키) · Blockscout verify 완료 |
| 소유자 가스 | 소유자 잔고가 0 이었다 — 배포 키에서 0.00001 ETH (tx `0x596186b19437f4d9c0536410a27cdebd8ad83c114b5c8d2bf7610e9569e16ae3`) |
| `upgradeToAndCall` | tx `0x918e825ec0f5a2a63ba9613285655ecdb3133426786cebe176325cda99abc49a` (블록 39,839,413 · 당시 v2 owner `0x27Fc…` — 11-10 폐기) |
| 올리기 전 확인 | `forge test` 전부 · 포크에서 실배포 프록시를 올려 본 `test/GiwaUpgradeV2.t.sol`(#1000000 저장값 동일 · 소유자만 · 광고주만 늘림) · `QA_V2_IMPL=<포크 구현> tools/qaV2Fork.mts` 32/32 · 올린 포크에서 `tools/qaMissionsFork.mts` 35/35 |
| 올린 뒤 확인 | 구현 슬롯 = 새 구현 · `VERSION` 2.1.0 · `nextCampaignId` 1,000,022 그대로 · #1000000 튜플 그대로 |

```bash
eval "$(script/env-keychain.sh project)"     # 구현 배포는 아무 키나 된다 — 프로젝트 지갑으로
forge create contracts/CampaignEscrowV2.sol:CampaignEscrowV2 --rpc-url giwa_sepolia --private-key $PRIVATE_KEY --broadcast
eval "$(script/env-keychain.sh v2-owner)"    # 업그레이드는 v2 owner 만
cast send 0x431333FF1FacB1224b30d13155FAc87Adf468Aa0 "upgradeToAndCall(address,bytes)" <새 구현> 0x \
  --rpc-url giwa_sepolia --private-key $PRIVATE_KEY
forge verify-contract <새 구현> contracts/CampaignEscrowV2.sol:CampaignEscrowV2 \
  --chain-id 91342 --verifier blockscout --verifier-url https://sepolia-explorer.giwa.io/api/ --watch
```

⚠️ **마감을 늘리는 서명은 광고주(캠페인을 예치한 지갑)만 할 수 있다** — 소유자 키가 아니다. NARU 미션 캠페인(#1000000~)의
광고주는 `0xaCAc…dCF2` 다(2026-12-01 `0x0E26` 에서 이관, `env-keychain.sh brand`). 화면은 관리 화면 `/app/p/naru` 의 `마감 늘리기`, 도구는 `web/tools/extendDeadline.mts`.

## NPT — NaruPoint (GIWA Sepolia, 2026-10-29)

미션 보상 포인트를 새로 올렸다. 옛 NPT(`MockToken`, `0x00B127084a80E4762037ACdc17ccC61F6E075b7B`)는 누구나 `mint`
할 수 있어 잔고에 뜻이 없었다. 새 토큰은 **배포 때 10억 개를 소유 지갑에 한 번 발행하고 발행 함수가 없다**
(`contracts/NaruPoint.sol` · `test/NaruPoint.t.sol`).

| | |
|---|---|
| 주소 | `0x0Fb37512EB43FAC134b2c0a0F9ec36D278F9b19A` |
| 배포 tx | `0xa19a4658ee8a46f695202ffe3ddf5da31b6d5b60ead96d813ebdea59af28a610` (배포 키) |
| holder | `0x0E260345BAACF04437775dD407DD63e05772f4a1` — `/naru` 프로젝트 소유 지갑, 10억 개 전부 |
| verify | Blockscout 완료 |

```bash
forge create contracts/NaruPoint.sol:NaruPoint --rpc-url https://sepolia-rpc.giwa.io \
  --private-key $PRIVATE_KEY --broadcast --constructor-args 0x0E260345BAACF04437775dD407DD63e05772f4a1
forge verify-contract 0x0Fb37512EB43FAC134b2c0a0F9ec36D278F9b19A contracts/NaruPoint.sol:NaruPoint \
  --chain-id 91342 --verifier blockscout --verifier-url https://sepolia-explorer.giwa.io/api/ \
  --constructor-args $(cast abi-encode "constructor(address)" 0x0E260345BAACF04437775dD407DD63e05772f4a1) --watch
```

- 웹은 `NPT_ADDRESS`(새) · `NPT_LEGACY_ADDRESS`(옛) 를 둘 다 안다 (`web/lib/chain/index.ts`). 옛 NPT 캠페인(#1000000 · #1000023)의
  적립은 그대로 받을 수 있고, 화면에선 심볼이 `NPT (v1)` 로 갈린다 (`displaySymbol`)
- 예치 도구(`newMissionCampaign` · `addWeeklyMissions` · `topUpSeason`)는 **발행하지 않는다** — 잔고가 모자라면 멈춘다
- 포크 QA 도구(`qa*.mts` · `qa/forkSetup.mts`)는 옛 NPT 를 쓴다 — 포크에서 마음대로 발행해야 해서다

## 컨트랙트 실배포 (GIWA Sepolia, 2026-07-31)

| | |
|---|---|
| CampaignEscrow (프록시) | `0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251` |
| implementation | `0x717aa995aEAe48f0bd70650aA078b8a8E3e2cc0b` |
| MockKRW | `0xdB2d41665926CE5Ca1E6d6F6e912Bbc4461F9F3f` |
| SOCIAL_SCHEMA_UID | `0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df` |
| PREAPPROVAL_SCHEMA_UID | `0xfe0041e27d455cce62db1360aa46a29acf372389c468d6aa86d4033e9627ede5` |
| CREDENTIAL_SCHEMA_UID | `0x5ff3603d2f569ee5324167478fe051361d1b41d64468c580530777098abcabab` (2026-08-02 등록) |
| IDENTITY_SCHEMA_UID | `0x851cca7c4b3e9aaeb917e7b8937fcd08bc9efc4996f6bf50951aab5f88587307` (2026-08-03 등록) |
| CAMPAIGN_META_SCHEMA_UID | `0x9fa7ffc1f5d0e97c0f4269830c33a6ce0a32b742de1d11d1575add8e8e597bfb` (2026-08-03 등록) |
| owner | `0x0E260345BAACF04437775dD407DD63e05772f4a1` (EOA — 메인넷 전에 멀티시그로) |

### 캠페인 메타 스키마 (2026-08-03, 1회 작업 — 이미 끝냈다)

컨트랙트는 제목·규칙 본문·항목 이름을 담지 않는다 (`rulesHash`로 해시만 고정한다).
그래서 캠페인 목록을 체인에서 읽으면 금액만 나오고 무슨 캠페인인지 알 수 없었다.
그 텍스트를 EAS 어테스테이션에 실어 같은 체인에 둔다 (`web/lib/chain/campaignMeta.ts`).

**발급자는 광고주 지갑이다.** 읽는 쪽이 `attester == campaigns(id).brand`로 대조해서
위조를 걸러낸다 — 서버를 믿지 않아도 목록을 검증할 수 있다. 재배포해도 이 스키마는
그대로 쓴다 (에스크로와 무관하다).

```bash
DEF='uint256 campaignId,bytes32 briefHash,string meta'
cast send 0x4200000000000000000000000000000000000020 'register(string,address,bool)' "$DEF" \
  0x0000000000000000000000000000000000000000 true --private-key $PK --rpc-url $RPC
# 등록 tx: 0x23bf6d0f26b7520f4bc78ff4c1f41060656905067e085d0d901ccfc9cef0635d
```

### ⚠️ `eth_getLogs`는 10만 블록까지만 받는다

GIWA RPC가 그보다 넓게 물으면 `query exceeds max block range 100000`으로 통째로
거절한다. 그래서 로그 조회에는 **시작 블록**이 필요하고, 그 값이 `web/lib/chain/index.ts`에
박혀 있다 (`ESCROW_FROM_BLOCK` = 32151557, `CAMPAIGN_META_FROM_BLOCK` = 32378366).

**에스크로를 재배포하면 `ESCROW_FROM_BLOCK`을 같이 고쳐야 한다.** 안 고치면 지급
내역과 캠페인 목록이 조용히 비어 보인다 — 거절이 예외로 오고, 삼키는 쪽에서는
"결과 없음"과 구분되지 않는다.

익스플로러: https://sepolia-explorer.giwa.io/address/0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251

### 소스 verify (2026-07-31 완료)

세 컨트랙트 모두 Blockscout에 소스가 올라가 있다. 심사위원이 익스플로러에서
바로 읽고 Read/Write as Proxy로 호출까지 할 수 있다.

```bash
# 구현체
forge verify-contract 0x717aa995aEAe48f0bd70650aA078b8a8E3e2cc0b \
  contracts/CampaignEscrow.sol:CampaignEscrow \
  --chain-id 91342 --verifier blockscout \
  --verifier-url https://sepolia-explorer.giwa.io/api/ --watch

# MockKRW
forge verify-contract 0xdB2d41665926CE5Ca1E6d6F6e912Bbc4461F9F3f \
  contracts/MockKRW.sol:MockKRW \
  --chain-id 91342 --verifier blockscout \
  --verifier-url https://sepolia-explorer.giwa.io/api/ --watch

# 프록시 — 생성자 인자가 필요하다
INIT=$(cast calldata "initialize(address,address,bytes32,address)" \
  0x4200000000000000000000000000000000000021 \
  0xd5077b67dcb56caC8b270C7788FC3E6ee03F17B9 \
  0xd99b42e778498aa3c9c1f6a012359130252780511687a35982e8e52735453034 \
  0x0E260345BAACF04437775dD407DD63e05772f4a1)
ARGS=$(cast abi-encode "constructor(address,bytes)" \
  0x717aa995aEAe48f0bd70650aA078b8a8E3e2cc0b "$INIT")
forge verify-contract 0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
  lib/openzeppelin-contracts/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy \
  --constructor-args "$ARGS" --skip-is-verified-check \
  --chain-id 91342 --verifier blockscout \
  --verifier-url https://sepolia-explorer.giwa.io/api/ --watch
```

**주의**: 프록시는 forge가 "이미 verified"라고 잘못 판단하고 건너뛴다.
Blockscout이 eip1967 프록시로 인식해 구현체를 먼저 연결하기 때문이다.
`--skip-is-verified-check`를 붙여야 실제로 올라간다.

verify는 가스를 쓰지 않는다.

첫 배포(`0x123222…`)는 claimGrace 하한이 없던 판이다. 쓰지 않는다.

EAS 스키마는 한 번 등록되면 재사용된다. `DeployDemo`가 `getSchema`로 먼저
확인하므로 몇 번을 재배포해도 안전하다.

## 키

**저장소에 키를 두지 않는다** (2026-11-10). 키는 Mac 키체인에 있고 `script/env-keychain.sh` 로 그때그때 환경변수로 꺼낸다.
키체인을 못 쓰는 곳(SSH 세션 · Mac Studio)은 `~/.config/naru/<이름>.env`(chmod 600, `PRIVATE_KEY=0x…` 한 줄)를 읽는다.

| 역할 | 주소 | 키체인 서비스 | `env-keychain.sh` |
|---|---|---|---|
| 에스크로 v1 owner (`0xD8D6…6251`) | `0xaF023A0ac6Ce5DB71753508A63c134A62c31004F` | `naru:escrow-v1-owner` | `v1-owner` |
| 에스크로 v2 owner (`0x4313…8Aa0`) | `0xdc0a64763aE15987A25A89d551361885ea894AB7` | `naru:escrow-v2-owner` | `v2-owner` |
| 프로젝트 지갑 — NPT · mKRW · ETH 보관, 새 배포 | `0x27369b9F11645107A656681B0e2Af0031541Cd7d` | `naru:project-wallet` | `project` |
| 광고주 — 진행 중 캠페인(#1000000~4 · #1000020~25, 12-01 이관) | `0xaCAc15ce971D48012c26aCbDF2ae62DD8446dCF2` | `naru:project-wallet-next` | `brand` (기본) |
| (노출) 옛 광고주 — v1 캠페인 #11~14 회수용으로만 | `0x0E260345BAACF04437775dD407DD63e05772f4a1` | `naru:legacy-brand-0x0E26` | `legacy` |
| (예비, 안 씀) 다음 v1 · v2 owner | `0x6FFA97E110504CabebEb8F28f599aa279Eec60aC` · `0xA418D5433F9504977c77BD1998e07b4D2E4085AD` | `naru:escrow-v1-owner-next` · `naru:escrow-v2-owner-next` | — |
| (폐기) 옛 v2 owner | `0x27FcceD6B858ACD6d620D72a546C66623cA9755E` | `naru:retired-v2-owner-0x27Fc` | — |
| 어테스터 | `0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA` | Jenkins `NARU_ATTESTOR_KEY` | — |

```bash
cd web && eval "$(../script/env-keychain.sh)"           # 기본: 광고주 0xaCAc — 진행 중 캠페인 도구(addWeeklyMissions · extendDeadline …)
cd web && eval "$(../script/env-keychain.sh project)"   # 프로젝트 지갑
```

### 2026-11-10 키 교체

예전엔 배포 키(루트 `.env`)와 v2 owner 키(`.env.v2`)를 일부러 커밋했다(2026-08-01 결정 · 테스트넷 자산뿐).
그 사이 저장소를 받은 기기(82.82 · win2 빌드 에이전트 · Mac · Mac Studio)마다 사본이 퍼졌고, narupay.com 라이브가 이
테스트넷 컨트랙트 위에서 돌아 owner 권한(= 업그레이드 = 금고)이 곧 서비스 전체였다. 그래서 권한과 자산을 새 지갑으로 옮기고
파일을 지웠다. **git 기록에 남은 두 키는 노출된 것으로 본다.**

| 한 일 | tx |
|---|---|
| v1 `transferOwnership` → `0xaF02…004F` | `0x9692458df211ba0b938a83d46f0df010f3aa6bd6d25688630d5445ce23f0fd6e` |
| v2 `transferOwnership` → `0xdc0a…4AB7` | `0x9e92d4156ad64ce7d19ddda61414abcce4aeeb8e14f30b942207161d8bc072c2` |
| NPT 896,500,000 → 프로젝트 지갑 | `0x18548ce0e29ef54b9e8481320e82615bae0ec12a2484725ed08fbcf2594dc10b` |
| mKRW 984,630,000 → 프로젝트 지갑 | `0xffd738c8928b91e380f43b577e9fbfa46e435c5eb5600468612b45fa2aea8677` |
| ETH → 프로젝트 지갑 (옛 광고주에 가스 0.0003 남김) | `0x58a0586c…bec2` · `0x700b6a42…1a` |

**광고주 자리는 2026-12-01 옮겼다** (아래 §광고주 이관). 그 전까지는 광고주를 바꾸는 함수가 없어 진행 중 캠페인이 노출된 `0x0E26` 에 묶여 있었다.

### 광고주 이관 (2026-12-01, v2 2.2.0)

저장소를 공개하기 전에 노출된 `0x0E26` 의 권한을 없앴다. 포크 리허설(`test/GiwaBrandMigration.t.sol` — 저장값 보존 · owner 만 ·
`from` 이 맞는 캠페인만 · 돈과 조건 그대로 · 옛 키는 회수/분쟁/연장 불가 · 새 광고주는 가능)을 실체인 상태로 다시 돌려 통과한 뒤 실행했다.

| 한 일 | tx |
|---|---|
| 구현 2.2.0 배포 `0xd09A…75d8` (v2 owner) | `0x2b75b47569e36f62b11b54c0423d0c1e208992c2629bee5b8b641b3f3faab749` |
| `upgradeToAndCall` | `0xc9504969ac78553c6126cf3752691dfe5b8f6ac0b8250fd4798129a92e6d85dc` |
| `migrateBrand` #1000000~4 · #1000020~25 → `0xaCAc…dCF2` (`BrandMigrated` 11건) | `0x9b600fa411733b3073f93f3dcb1a2b6ef06ec28be466edbd4ea1f115db504b28` |
| 메타 재발급 11건 (`web/tools/reattestMeta.mts`) — 화면은 `attester == brand` 인 메타만 인정한다 | REATTEST_TXS |
| v1 `refundUnreleased` #0 · 1 · 3 · 4 · 5 · 6 · 8 · 9 · 10 · 15 (마감 + 유예 지남) → mKRW 11,340,000 · NPT(v1) 809,900 을 프로젝트 지갑으로 | `0x0E26` nonce 269~280 |

- v1(0.7.0)에는 이관 함수가 없다. #11~14 는 유예가 2026-12-12 께 끝나면 `env-keychain.sh legacy` 로 회수해 프로젝트 지갑으로 옮긴다.
  #0 · #1 · #3 은 어테스터도 `0x0E26` 였지만 회수로 닫혔다.
- owner 키(`0xaF02` · `0xdc0a`)는 git 기록에 없어서(12-01 전수 검사) `transferOwnership` 은 하지 않았다. 다음 owner 키는 예비로만 둔다.
- 키는 Air · Pro 키체인 둘 다에 있다. Pro 키체인은 SSH 접속마다 잠겨 있으니 서명은 Air 에서 한다.

- 광고주에는 **자산을 쌓아 두지 않는다.** 예치 도구(`addWeeklyMissions` · `topUpSeason` 등)를 돌리기 직전에
  `web/tools/fundBrand.mts` 로 프로젝트 지갑에서 모자란 만큼만 보낸다.
- 캠페인이 끝나고 회수하면 바로 프로젝트 지갑으로 옮긴다.
- **새 캠페인은 프로젝트 지갑이 광고주다**(`eval "$(script/env-keychain.sh project)"`, 첫 사례 HodlerStation 11/16). `naru` 프로젝트 기록의 소유 지갑도
  프로젝트 지갑으로 옮겼고, 광고주 `0xaCAc`(이관받은 캠페인) · 옛 `0x0E26`(v1) 의 캠페인은 `PROJECT_LEGACY_BRANDS`(`web/lib/core/project.ts`)로 계속 `/naru` 에 딸려 온다.
  예전 광고주는 목록에만 들어가고 프로젝트 수정 권한은 없다. (브랜드 소개 `setBrandInfo` 는 캠페인마다 붙는 메타라 주소와 상관없다)
- Mac Studio `~/x-watch/repost-watch.mjs`(리포스트 적립)는 `~/.config/naru/legacy-brand.env` 로 광고주 로그인을 한다 — 12-01 부터 그 파일에 `0xaCAc` 키가 들어 있다.

메인넷에서는 owner 를 EOA 가 아니라 멀티시그 + 타임락으로 둔다. 키를 잃어버리면 배포한 에스크로를 업그레이드할 수 없다 —
그때는 새로 배포하고 `web/.env.local`의 주소만 갈아끼운다(테스트넷 데이터는 버려도 되는 값이다).

## 실제 GIWA Sepolia 배포

배포 주소에 가스가 필요하다. 총 **0.0000058 ETH**면 충분하다 (포크에서 실측).

1. https://faucet.giwa.io 에서 배포할 주소(지금은 프로젝트 지갑 `0x27369b9F11645107A656681B0e2Af0031541Cd7d`)로 받는다.
   Cloudflare 봇 검사가 걸려 있어 사람이 직접 열어야 한다.
2. 배포한다.

```bash
eval "$(script/env-keychain.sh project)"
PRIVATE_KEY=$PRIVATE_KEY forge script script/DeployDemo.s.sol:DeployDemo \
  --rpc-url https://sepolia-rpc.giwa.io --broadcast
```

3. 출력된 주소를 `web/.env.local`에 넣는다. `NEXT_PUBLIC_GIWA_RPC`는 지운다.

```
NEXT_PUBLIC_ESCROW_ADDRESS=0x…
NEXT_PUBLIC_TOKEN_ADDRESS=0x…
```

주소가 채워지면 `CHAIN_ENABLED`가 켜지고 예치가 실제 서명 2회로 바뀐다.
비어 있으면 화면에서만 처리된다 — 거짓 tx 해시를 만들지 않는다 (UX.md §8.1).

## 로컬 포크로 먼저 확인하기 (권장)

faucet 없이 전체 흐름이 돈다. **명령 하나면 된다.**

```bash
./script/dev-chain.sh              # 띄우고 배포
./script/dev-chain.sh 0xYourAddr   # 그 주소에 테스트 mKRW도 넣는다
```

anvil이 GIWA를 포크하고, 컨트랙트를 배포하고, 테스트 토큰을 넣고,
`web/.env.local`까지 써 준다. 그다음 `pnpm --dir web dev`.

지갑에서 GIWA Sepolia의 RPC만 `http://localhost:8545`로 바꾸면 연결된다.
chainId가 91342로 같아서 나머지 설정은 그대로다.

포크는 흉내가 아니다. EAS 예치주소·Dojang 같은 GIWA 온체인 상태를 그대로 들고
오고, 지갑 서명도 트랜잭션도 영수증도 진짜다. 다른 건 노드가 어디를 보느냐뿐이다.

### 알아둘 것

- `--state`로 상태를 저장하면 nightly anvil이 `do_mine_block`에서 죽는다.
  그래서 매번 새로 배포한다. 스크립트 한 번이면 되니 문제되지 않는다.
- MockKRW는 누구나 `mint`할 수 있다. **테스트넷 전용이다.**

### 검증 결과 (2026-07-31, 포크)

- EAS 예치주소(`0x42…21`)에 스키마 2개 등록 성공 — GIWA predeploy가 우리 스키마를 받는다
- `web/lib/chain/fund.ts`가 만든 calldata로 `approve` + `createCampaign` 2회 서명 →
  `status=success`, 로그 5건, 에스크로가 mKRW 2,130,000 보유
