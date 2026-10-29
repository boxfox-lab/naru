/**
 * 순위의 시간 · 순서 회귀 테스트 — 이번 주 경계 · 블록 환산 · 참여 번호 · 주간 표.
 *
 *   pnpm check
 */
const {weekStartMs, weekStartBlock, firstBlockAtOrAfter, memberNumbers, standingIn, GIWA_GENESIS_TS} = await import("../lib/core/ranking.js");
const {buildLeaderboards, buildMemberNumbers} = await import("../lib/server/projectPage.js");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

console.log("1) 이번 주 시작 — 한국 시간 월요일 0시");
{
  /* 2026-10-29(목) 12:00 KST = 03:00 UTC → 주 시작 2026-10-26(월) 00:00 KST = 10-25 15:00 UTC */
  const thu = Date.UTC(2026, 9, 29, 3, 0);
  ok("목요일 → 그 주 월요일 0시 KST", weekStartMs(thu) === Date.UTC(2026, 9, 25, 15, 0));
  /* 월요일 00:00 KST 정각은 그 주의 시작이다 */
  const mon0 = Date.UTC(2026, 9, 25, 15, 0);
  ok("월요일 0시 정각은 새 주", weekStartMs(mon0) === mon0);
  /* 일요일 23:59 KST 는 지난주 */
  ok("일요일 23:59 KST 는 지난주", weekStartMs(mon0 - 60_000) === mon0 - 7 * 86_400_000);
  /* UTC 로는 아직 일요일인 월요일 새벽(KST) — UTC 기준으로 자르면 틀린다 */
  const monEarlyKst = Date.UTC(2026, 9, 25, 16, 30); // 10-26 01:30 KST, UTC 로는 일요일
  ok("UTC 일요일이어도 KST 월요일이면 이번 주", weekStartMs(monEarlyKst) === mon0);
}

console.log("2) 블록 환산 — 1초에 블록 하나");
{
  /* 2026-10-29 실측: 블록 39,902,500 = 1793247616 */
  ok("실측 블록과 맞는다", firstBlockAtOrAfter(1_793_247_616_000) === 39_902_500);
  ok("소수 초는 다음 블록", firstBlockAtOrAfter(1_793_247_616_500) === 39_902_501);
  ok("제네시스 전은 0", firstBlockAtOrAfter((GIWA_GENESIS_TS - 100) * 1000) === 0);
  const mon0 = Date.UTC(2026, 9, 25, 15, 0);
  ok("주 시작 블록 = 월요일 0시 블록", weekStartBlock(mon0 + 3_600_000) === mon0 / 1000 - GIWA_GENESIS_TS);
}

console.log("3) 참여 번호 — 첫 적립 순서");
{
  const A = "0xAAAA", B = "0xBBBB", C = "0xCCCC";
  const n = memberNumbers([
    {influencer: B, blockNumber: 20n, logIndex: 1},
    {influencer: A, blockNumber: 20n, logIndex: 0},
    {influencer: B, blockNumber: 10n, logIndex: 5},
    {influencer: C, blockNumber: 30n},
    {influencer: A, blockNumber: 5n, logIndex: 9},
  ]);
  ok("가장 이른 적립이 1번", n.get("0xaaaa") === 1 && n.get("0xbbbb") === 2 && n.get("0xcccc") === 3);
  ok("주소는 소문자로", !n.has(A));
  const tie = memberNumbers([{influencer: B, blockNumber: 7n}, {influencer: A, blockNumber: 7n}]);
  ok("같은 블록 · 순서 모름이면 받은 순서", tie.get("0xbbbb") === 1 && tie.get("0xaaaa") === 2);
  const same = memberNumbers([{influencer: B, blockNumber: 7n, logIndex: 3}, {influencer: A, blockNumber: 7n, logIndex: 1}]);
  ok("같은 블록이면 로그 순서", same.get("0xaaaa") === 1 && same.get("0xbbbb") === 2);
  ok("빈 목록이면 빈 번호", memberNumbers([]).size === 0);
}

console.log("4) 내 자리 — 동점 · 한 계단 위");
{
  const rows = [{address: "0xa", amount: 10}, {address: "0xb", amount: 7}, {address: "0xc", amount: 7}, {address: "0xd", amount: 3}];
  const c = standingIn(rows, "0xC");
  ok("동점은 같은 순위", c.rank === 2 && c.amount === 7);
  ok("한 계단 위는 나보다 많은 사람까지", c.gap === 3);
  ok("1위는 계단이 없다", standingIn(rows, "0xa").gap === null);
  const none = standingIn(rows, "0xz");
  ok("표에 없으면 순위 없음", none.rank === null && none.amount === 0 && none.gap === null);
}

console.log("5) 주간 표 · 토큰별 참여 번호");
{
  const camp = (id: number, chainToken: string) => ({onchainId: id, token: "NPT", chainToken, tokenDecimals: 18}) as never;
  const E = 10n ** 18n;
  const paid = [
    {campaignId: 1, influencer: "0xA", amountRaw: 100n * E, blockNumber: 50n, logIndex: 0},
    {campaignId: 1, influencer: "0xB", amountRaw: 5n * E, blockNumber: 150n, logIndex: 0},
    {campaignId: 2, influencer: "0xA", amountRaw: 1n * E, blockNumber: 160n, logIndex: 0},
    {campaignId: 3, influencer: "0xC", amountRaw: 9n * E, blockNumber: 10n, logIndex: 0},
  ];
  const boards = buildLeaderboards([camp(1, "0xnpt"), camp(2, "0xnpt"), camp(3, "0xkrw")], paid, new Map(), 20, 100);
  const npt = boards.find((b: any) => b.tokenAddress === "0xnpt")!;
  ok("누적은 전부", npt.rows[0].address === "0xa" && npt.rows[0].amount === 101 && npt.total === 2);
  ok("주간은 주 시작 블록부터", npt.week?.rows[0].address === "0xb" && npt.week?.rows[0].amount === 5 && npt.week?.rows[1].amount === 1);
  ok("주간에 적립 없는 토큰은 빈 주간 표", boards.find((b: any) => b.tokenAddress === "0xkrw")?.week?.rows.length === 0);
  const noWeek = buildLeaderboards([camp(1, "0xnpt")], paid, new Map());
  ok("주 경계를 안 주면 주간 표 없음", noWeek[0].week === null);
  const members = buildMemberNumbers([camp(1, "0xnpt"), camp(2, "0xnpt"), camp(3, "0xkrw")], paid);
  ok("참여 번호는 토큰별로 센다", members.get("0xnpt")?.get("0xa") === 1 && members.get("0xnpt")?.get("0xb") === 2 && members.get("0xkrw")?.get("0xc") === 1);
  ok("다른 토큰의 적립은 번호에 안 섞인다", !members.get("0xnpt")?.has("0xc"));
}

if (fail) {
  console.error(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 순위 계산 통과");
