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

if (fail > 0) {
  console.log(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 색인기 캠페인 상태 전부 통과");
