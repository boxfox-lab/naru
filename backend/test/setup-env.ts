/*
 * 테스트가 읽을 설정을 여기서 고정한다. `@config/env` 는 들여오는 순간 값을 굳히고,
 * dotenv 는 이미 있는 값을 덮지 않는다 — 그래서 여기서 먼저 넣으면 로컬 `.env`
 * (실서버 주소 · DB) 가 테스트에 섞이지 않는다.
 */
Object.assign(process.env, {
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
});
