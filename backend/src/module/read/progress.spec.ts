import {computeProgress} from "./progress";

const NPT = "0x00b127084a80e4762037acdc17ccc61f6e075b7b";
const KRW = "0xdb2d41665926ce5ca1e6d6f6e912bbc4461f9f3f";
const E18 = 10n ** 18n;
const campaigns = [
  {campaignId: 1_000_000, token: NPT, unitPrices: [(100n * E18).toString(), (500n * E18).toString(), "0"]},
  {campaignId: 1_000_001, token: KRW, unitPrices: [(30_000n * E18).toString()]},
  {campaignId: 1_000_002, token: NPT, unitPrices: [(10n * E18).toString()]},
  {campaignId: 15, token: KRW, unitPrices: [(30_000n * E18).toString()]},
];

describe("computeProgress", () => {
  it("should count units as floor(amount / unitPrice) like the contract", () => {
    // Arrange — 두 번째 적립은 예산 절삭으로 단가보다 적게 들어왔다
    const earned = [
      {campaignId: 1_000_000, termId: 1, amountRaw: (500n * E18).toString(), v2: true},
      {campaignId: 1_000_000, termId: 1, amountRaw: (300n * E18).toString(), v2: true},
      {campaignId: 1_000_000, termId: 2, amountRaw: "7", v2: true},
    ];
    // Act
    const p = computeProgress({campaignIds: [1_000_000], campaigns, joined: [1_000_000], earned, claims: []});
    // Assert
    expect(p.units[1_000_000]).toEqual({0: 0, 1: 1, 2: 7});
    expect(p.joined[1_000_000]).toBe(true);
  });

  it("should compute claimable per token across all campaigns of that token minus claims", () => {
    const earned = [
      {campaignId: 1_000_000, termId: 0, amountRaw: (100n * E18).toString(), v2: true},
      {campaignId: 1_000_002, termId: 0, amountRaw: (10n * E18).toString(), v2: true},
      {campaignId: 1_000_001, termId: 0, amountRaw: (30_000n * E18).toString(), v2: true},
    ];
    const p = computeProgress({campaignIds: [1_000_000], campaigns, joined: [], earned, claims: [{token: NPT, amountRaw: (50n * E18).toString()}]});
    expect(p.claimable).toEqual([{token: NPT, raw: (60n * E18).toString()}]);
    expect(p.joined[1_000_000]).toBe(false);
  });

  it("should not give claimable for v1 campaigns and should count v1 payouts as units", () => {
    const earned = [{campaignId: 15, termId: 0, amountRaw: (30_000n * E18).toString(), v2: false}];
    const p = computeProgress({campaignIds: [15], campaigns, joined: [15], earned, claims: []});
    expect(p.units[15]).toEqual({0: 1});
    expect(p.claimable).toEqual([]);
  });

  it("should never report negative claimable", () => {
    const p = computeProgress({campaignIds: [1_000_000], campaigns, joined: [], earned: [], claims: [{token: NPT, amountRaw: "5"}]});
    expect(p.claimable).toEqual([{token: NPT, raw: "0"}]);
  });

  it("should return zeroed terms for an unknown-yet campaign without throwing", () => {
    const p = computeProgress({campaignIds: [1_000_009], campaigns, joined: [], earned: [], claims: []});
    expect(p.units[1_000_009]).toEqual({});
  });
});
