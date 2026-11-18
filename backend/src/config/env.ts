import * as dotenv from "dotenv";

/**
 * 환경 변수를 한 곳에서 읽는다.
 *
 * `ConfigService` 를 안 쓰는 이유: 체인 상수(시작 블록·주소)는 DI 가 없는
 * 자리에서도 읽는다 — 마이그레이션 CLI, 로그 조회 유틸. 두 경로가 생기면
 * 한쪽만 고쳐지는 일이 생긴다.
 *
 * ⚠️ **`dotenv` 를 여기서 부른다. `ConfigModule.forRoot()` 에 맡기면 늦다.**
 * 아래 값들은 모듈을 들여올 때 한 번 읽히고, 그 시점은 `app.module.ts` 가
 * `@config` 를 import 하는 순간 — Nest 가 `ConfigModule` 을 초기화하기 전이다.
 * 그래서 전에는 `DATABASE_URL` 이 빈 문자열로 굳었고, pg 가 OS 사용자 이름으로
 * 붙으려다 `database "boxfox" does not exist` 로 죽었다. 검증(`validate`)은
 * 그 뒤에 돌아서 통과했기 때문에 원인이 안 보였다.
 *
 * ⚠️ 여기서 값을 로그에 찍지 않는다.
 */

/* 실제 환경(Jenkins·PM2)이 이미 넣어 둔 값은 덮지 않는다 — dotenv 의 기본 동작이다 */
dotenv.config({path: ".env"});
if (process.env.NODE_ENV) dotenv.config({path: `.env.${process.env.NODE_ENV}`});

const str = (key: string, fallback = ""): string => (process.env[key] ?? "").trim() || fallback;

const num = (key: string, fallback: number): number => {
  const raw = str(key);
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
};

const big = (key: string, fallback: string): bigint => BigInt(str(key, fallback));

export const NODE_ENV = str("NODE_ENV", "development");
export const IS_PRODUCTION = NODE_ENV === "production";

export const PORT = num("PORT", 3170);
export const DATABASE_URL = str("DATABASE_URL");
export const REDIS_URL = str("REDIS_URL");

/* ───────────────────────────── 체인 ───────────────────────────── */

export const GIWA_RPC = str("GIWA_RPC", "https://sepolia-rpc.giwa.io");

/**
 * 유료 RPC (GASOK 파트너 혜택 — Quicknode · Alchemy, 2026-11-09). 쉼표로 여럿.
 * 적은 순서대로 묻고, 전부 실패하면 `GIWA_RPC`(공개 노드)로 간다. 비우면 공개 노드만 쓴다.
 * URL 에 키가 들어 있다 — 로그에 찍지 않는다. web 의 `GIWA_RPC_URLS` 와 같은 값을 쓴다.
 */
export const GIWA_RPC_URLS = str("GIWA_RPC_URLS")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
export const GIWA_CHAIN_ID = num("GIWA_CHAIN_ID", 91342);
export const GIWA_EXPLORER = str("GIWA_EXPLORER", "https://sepolia-explorer.giwa.io");

export const ESCROW_ADDRESS = str("ESCROW_ADDRESS").toLowerCase();

/**
 * 에스크로 v2 프록시. **비우면 v2 줄기를 건너뛴다.**
 *
 * ⚠️ `ESCROW_ADDRESS` 를 v2 로 바꾸지 말 것. v1 줄기의 커서는 주소로 범위가
 * 정해져 있어서(`Cursor.scope`) 주소가 바뀌면 처음부터 다시 읽고, 그 사이 v1
 * 이벤트를 잃는다. v1 과 v2 는 같이 산다 (ESCROW-V2.md §7) — 줄기도 둘이다.
 */
export const ESCROW_V2_ADDRESS = str("ESCROW_V2_ADDRESS").toLowerCase();

/** OP Stack predeploy. GIWA 에 이미 배포돼 있다 (GIWA-INFRA.md) */
export const EAS_ADDRESS = str(
  "EAS_ADDRESS",
  "0x4200000000000000000000000000000000000021",
).toLowerCase();

/**
 * 색인할 EAS 스키마.
 *
 * 빈 값은 걸러진다 — 안 쓰는 스키마를 넣어 두면 그만큼 토픽 필터가 넓어진다.
 * 하나의 `getLogs` 에 토픽 OR 로 묶어서 던지므로 덩이당 요청은 1건이다.
 */
export const SCHEMA_UIDS: Record<string, string> = Object.fromEntries(
  Object.entries({
    campaignMeta: str("CAMPAIGN_SCHEMA_UID"),
    social: str("SOCIAL_SCHEMA_UID"),
    identity: str("IDENTITY_SCHEMA_UID"),
    project: str("PROJECT_SCHEMA_UID"),
    preapproval: str("PREAPPROVAL_SCHEMA_UID"),
    credential: str("CREDENTIAL_SCHEMA_UID"),
  }).filter(([, uid]) => /^0x[0-9a-fA-F]{64}$/.test(uid)),
);

/**
 * 에스크로 v2 와 같이 등록한 스키마 (DEPLOY.md §에스크로 v2 실배포).
 *
 * ⚠️ **위 `SCHEMA_UIDS` 와 따로 둔다 — 줄기(`eas-v2`)도 따로다.** 한 목록에 섞으면
 * `eas` 커서의 `scope` 가 바뀌어 `eas` 를 처음부터(580덩이) 다시 읽고, 그동안
 * `backfilled.eas` 가 거짓이라 프로젝트·신원 화면이 몇 분간 "못 읽음" 이 된다.
 * 이 셋은 v2 배포 때 처음 등록됐으므로 v2 배포 블록부터 읽으면 빠짐이 없다.
 */
export const SCHEMA_UIDS_V2: Record<string, string> = Object.fromEntries(
  Object.entries({
    joinV2: str("JOIN_V2_SCHEMA_UID"),
    perfV2: str("PERF_V2_SCHEMA_UID"),
    preapprovalV2: str("PREAPPROVAL_V2_SCHEMA_UID"),
  }).filter(([, uid]) => /^0x[0-9a-fA-F]{64}$/.test(uid)),
);

/* ─────────────────────── 로그 조회 기준점 ───────────────────────
 * 값의 근거는 web/lib/chain/index.ts 와 같다. 숫자를 양쪽에 두고 있는 것은
 * 색인기가 web 의 읽기를 대체하는 중이기 때문이다 — 전환이 끝나면 web 쪽이
 * 사라진다 (backend/README.md §옮기는 중).
 * ──────────────────────────────────────────────────────────── */

/** 에스크로 프록시가 배포된 블록. 이 앞에 우리 이벤트는 없다 */
export const ESCROW_FROM_BLOCK = big("ESCROW_FROM_BLOCK", "32151557");

/**
 * 에스크로 v2 프록시가 배포된 블록. `eas-v2` 줄기도 여기서 시작한다 —
 * v2 스키마가 이 배포에서 처음 등록됐기 때문이다.
 */
export const ESCROW_V2_FROM_BLOCK = big("ESCROW_V2_FROM_BLOCK", "38095508");

/**
 * `eth_getLogs` 한 번에 볼 수 있는 블록 수.
 *
 * GIWA 가 2026-09-30 에 10만에서 1만으로 낮췄다. 또 바뀔 수 있으므로 설정으로 둔다.
 */
export const LOG_MAX_SPAN = big("LOG_MAX_SPAN", "10000");

/**
 * 한 번에 던질 덩이 수.
 *
 * ⚠️ 올려도 총 시간은 안 줄어든다. 쿼터가 동시성이 아니라 **누적 요청 수**에
 * 걸리므로(24초 162건) 동시성을 올리면 더 빨리 막히고 그만큼 더 쉰다.
 */
export const LOG_CONCURRENCY = num("LOG_CONCURRENCY", 8);

/**
 * Multicall3. OP Stack 체인에 같은 주소로 있다 (GIWA 에서 2026-10-08 코드 확인).
 * 캠페인 상태를 한 번에 읽는 데 쓴다 (`CampaignStateService`).
 */
export const MULTICALL3_ADDRESS = str("MULTICALL3_ADDRESS", "0xcA11bde05977b3631167028862bE2a173976CA11");

/** 재조직으로 뒤집힐 수 있는 꼬리는 겹쳐 다시 읽는다 */
export const REORG_OVERLAP = big("REORG_OVERLAP", "128");

/** 폴링 주기 (초). 30초면 한 번에 30블록 — 요청 1건이다 */
export const INDEX_INTERVAL_S = num("INDEX_INTERVAL_S", 30);

/**
 * 한 번에 전진할 수 있는 블록 수 상한.
 *
 * 첫 기동(백필)은 580덩이라 몇 분 걸린다. 그걸 한 틱에 다 하면 잠금을 그만큼
 * 오래 쥐고, 중간에 죽으면 아무것도 안 남는다. 끊어서 전진하면 매 틱마다
 * 커서가 저장되므로 죽은 자리에서 이어진다.
 */
export const MAX_BLOCKS_PER_TICK = big("MAX_BLOCKS_PER_TICK", "500000");

/** 읽기 응답을 Redis 에 얼마나 들고 있을지 (초). 0 이면 캐시 안 함 */
export const READ_CACHE_TTL_S = num("READ_CACHE_TTL_S", 15);

/* ───────────────────────────── 경보 ───────────────────────────── */

/**
 * 어테스터 지갑 — web 이 이 키로 참여 · 지급 · 받기 트랜잭션을 낸다(가스 우리). 잔고가 떨어지면 지급이 전부 멈추는데
 * 노드는 잔고 부족을 `execution reverted` 로 돌려줘서 로그만 봐서는 컨트랙트 문제처럼 보인다 (2026-11-16, 이틀 동안 몰랐다).
 */
export const ATTESTOR_ADDRESS = str("ATTESTOR_ADDRESS", "0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA");

/** 이 아래로 떨어지면 알린다 (ETH). 평소 하루 0.00002 · 파밍이 몰리면 3시간에 0.0014 를 썼다 */
export const ATTESTOR_LOW_ETH = str("ATTESTOR_LOW_ETH", "0.0003");

/**
 * 경보를 보낼 Discord 봇 토큰. **비밀이다 — Jenkins Credentials `NARU_ALERT_DISCORD_TOKEN`.** 비면 로그로만 남긴다.
 * 채널 기본값은 LAEM #봇-로그(고장) · #업무(하루 넘게 안 풀린 고장). #업무에는 사람이 할 일만 둔다.
 */
export const ALERT_DISCORD_TOKEN = str("ALERT_DISCORD_TOKEN");
export const ALERT_LOG_CHANNEL = str("ALERT_LOG_CHANNEL", "1562279271051829288");
export const ALERT_WORK_CHANNEL = str("ALERT_WORK_CHANNEL", "1557047824439320788");
