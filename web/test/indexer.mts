/**
 * 색인기의 캠페인 상태 행 → `ChainCampaign` (`lib/server/indexer.ts` · `toChainCampaign`).
 * RPC 경로(`readChainCampaign`)와 같은 모양이어야 부르는 쪽(참여 · 지급 · 진행 조회)이 출처를 몰라도 된다.
 */
const {toChainCampaign} = await import("../lib/server/indexer.js");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const row = {
  campaignId: 1_000_000,
  brand: "0x0e260345baacf04437775dd407dd63e05772f4a1",
  deadline: "1793000000",
  access: 2,
  cancelled: false,
  token: "0x00b127084a80e4762037acdc17ccc61f6e075b7b",
  claimGrace: 1_209_600,
  disputeWindow: 259_200,
  attestor: "0x597756434f628c5cfcdf5797424c4d6a74b0c3da",
  rulesHash: `0x${"ab".repeat(32)}`,
  fundedRaw: "5600000000000000000000000",
  releasedRaw: "600000000000000000000",
  minScore: 0,
  minFollowers: "10",
  category: `0x${"00".repeat(32)}`,
  platform: `0x58${"00".repeat(31)}`,
  terms: [{briefHash: `0x${"cd".repeat(32)}`, unitPriceRaw: "500000000000000000000", maxUnits: 0, requirePreApproval: false, budgetRaw: "2000000000000000000000000", spentRaw: "1000000000000000000000", retentionPeriod: 604_800}],
};
const c = toChainCampaign(row);
ok("금액은 bigint 로 (2^53 넘어도 정확)", c.fundedRaw === 5_600_000n * 10n ** 18n && c.terms[0].budgetRaw === 2_000_000n * 10n ** 18n);
ok("마감 · 팔로워는 number", c.deadline === 1_793_000_000 && c.eligibility.minFollowers === 10);
ok("유지 기간은 일 단위 (초 → 일)", c.terms[0].retentionDays === 7);
ok("v1 번호의 access 를 그대로 둔다", c.access === 2);
ok("남은 예산 = 예산 − 지출", c.terms[0].budgetRaw - c.terms[0].spentRaw === 1_999_000n * 10n ** 18n);
ok("마감을 안 늘렸으면 원래 마감이 없다", c.firstDeadline === undefined);

/* 마감을 늘린 캠페인 — 개설 시점은 원래 마감에서, 끝은 지금 마감에서 (MISSION-GAPS.md C1) */
const {campaignFromChain} = await import("../lib/chain/campaignMeta.js");
const {campaignEnd} = await import("../lib/core/seasonStats.js");
const ext = toChainCampaign({...row, deadline: "1794814400", firstDeadline: "1793000000"});
ok("늘린 캠페인의 원래 마감", ext.firstDeadline === 1_793_000_000 && ext.deadline === 1_794_814_400);
const meta = {v: 1, title: "t", brand: "", product: "", goalId: "", seats: 0, discountCode: "", token: "NPT", tokenRate: 1, tokenDecimals: 18, deadlineDays: 30, eligibility: {minTemp: 0, minFollowers: 0, category: "", platform: ""}, rules: [], terms: []} as never;
const plain = campaignFromChain(c, meta);
const longer = campaignFromChain(ext, meta);
ok("늘려도 개설 시점은 그대로", plain.createdAt === longer.createdAt && plain.createdAt === (1_793_000_000 - 30 * 86400) * 1000);
ok("끝은 지금 마감", campaignEnd(longer) === 1_794_814_400_000 && campaignEnd(plain) === 1_793_000_000_000);
ok("메타의 기간은 그대로 (다시 올릴 때 실린다)", longer.deadlineDays === 30);

/* 적립 내역 — 받은 합계만큼 오래된 적립부터 '받음' (MISSION-GAPS.md A11) */
{
  const {buildEarnings} = await import("../lib/core/earnings.js");
  const NPT = "0x00b127084a80e4762037acdc17ccc61f6e075b7b";
  const camp = {onchainId: 1_000_000, chainToken: NPT, token: "NPT", tokenDecimals: 18, title: "NARU", terms: [{mission: {template: "join", params: {}, rules: []}}, {mission: {template: "tweet", params: {}, rules: []}}]} as never;
  const e = (termId: number, amount: bigint, block: number, v2 = true) => ({campaignId: 1_000_000, termId, amountRaw: amount.toString(), blockNumber: String(block), txHash: `0x${block}`, v2});
  const E18 = 10n ** 18n;
  const {rows, tokens} = buildEarnings([e(1, 500n * E18, 30), e(0, 100n * E18, 10), e(1, 500n * E18, 20)], [{token: NPT, amountRaw: (600n * E18).toString()}], [camp]);
  ok("최신이 위", rows.map((r) => r.blockNumber).join() === "30,20,10");
  ok("받은 600 = 오래된 100 + 500 → 둘은 받음, 마지막 500 은 받기 전", rows.map((r) => r.status).join() === "waiting,received,received");
  ok("토큰 합계 — 모두 1100 · 받음 600 · 받기 전 500", tokens[0].earnedRaw === 1100n * E18 && tokens[0].receivedRaw === 600n * E18 && tokens[0].waitingRaw === 500n * E18);
  ok("템플릿 이름을 꺼낼 수 있다", rows[2].template === "join" && rows[0].template === "tweet");
  const v1 = buildEarnings([e(0, 5n, 1, false)], [], [camp]);
  ok("v1 지급은 처음부터 받음", v1.rows[0].status === "received");
}

if (fail > 0) {
  console.log(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 색인기 캠페인 상태 전부 통과");
