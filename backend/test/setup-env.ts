import {readFileSync} from "node:fs";
import {join} from "node:path";

/*
 * 테스트가 읽을 설정을 여기서 고정한다. `@config/env` 는 들여오는 순간 값을 굳히고,
 * dotenv 는 **이미 있는 키는 빈 값이어도 덮지 않는다** — 그래서 여기서 먼저 넣으면 `.env` 가 못 끼어든다.
 *
 * ⚠️ 여기 적지 않은 키도 전부 빈 값으로 막는다. 처음엔 쓰는 키만 넣었는데, Jenkins 는 워크스페이스에
 * 실서버 `.env` 를 깔아 두고 테스트를 돌려서 안 적은 스키마 uid 가 그대로 들어왔다 (2026-10-08 #15 실패).
 * 키 목록은 `env.ts` 에서 읽는다 — 설정이 늘어도 여기를 안 고쳐도 된다.
 */
const fixed: Record<string, string> = {
  NODE_ENV: "test",
  DATABASE_URL: "postgres://test@127.0.0.1:1/test",
  ESCROW_ADDRESS: "0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251",
  ESCROW_V2_ADDRESS: "0x431333FF1FacB1224b30d13155FAc87Adf468Aa0",
  ESCROW_FROM_BLOCK: "1000",
  ESCROW_V2_FROM_BLOCK: "5000",
  LOG_MAX_SPAN: "100",
  LOG_CONCURRENCY: "2",
  REORG_OVERLAP: "10",
  CAMPAIGN_SCHEMA_UID: `0x${"11".repeat(32)}`,
  PROJECT_SCHEMA_UID: `0x${"22".repeat(32)}`,
  JOIN_V2_SCHEMA_UID: `0x${"33".repeat(32)}`,
  PERF_V2_SCHEMA_UID: `0x${"44".repeat(32)}`,
};

const src = readFileSync(join(__dirname, "../src/config/env.ts"), "utf8");
const keys = [...src.matchAll(/\b(?:str|num|big)\(\s*"([A-Z0-9_]+)"/g)].map((m) => m[1]);
for (const key of keys) process.env[key] = fixed[key] ?? "";
Object.assign(process.env, fixed);
