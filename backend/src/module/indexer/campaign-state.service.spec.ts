import {CampaignStateService, campaignIds, normalizeCampaign, normalizeTerm} from "./campaign-state.service";

const H = (b: string) => `0x${b.repeat(32)}` as `0x${string}`;
const BRAND = "0x0E260345BAACF04437775dD407DD63e05772f4a1";
const NPT = "0x00B127084a80E4762037ACdc17ccC61F6E075b7B";
const ATT = "0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA";

/* v1 은 튜플, v2 는 구조체로 온다 — 컨트랙트 ABI 그대로 */
const v1Campaign = (termCount: number) => [BRAND, 1_800_000_000n, 2, false, termCount, NPT, 1_209_600, 259_200, ATT, H("aa"), 560_000n, 100n] as const;
const v2Campaign = (termCount: number, access = 1) => ({
  brand: BRAND, deadline: 1_800_000_000n, access, cancelled: false, termCount, token: NPT, claimGrace: 1_209_600,
  disputeWindow: 259_200, attestor: ATT, rulesHash: H("bb"), funded: 5_600_000n, accrued: 600n, refunded: 0n,
});
const v1Elig = [0, 0, 10n, 0n, H("00"), H("58")] as const;
const v2Elig = {minScore: 0, minCategoryCount: 0, minFollowers: 10n, category: H("00"), platform: H("58")};
const v1Term = (budget: bigint) => [H("01"), H("cc"), 500n, 1n, false, budget, 0n, "0x0000000000000000000000000000000000000000", 0n] as const;
const v2Term = (budget: bigint, spent = 0n) => ({briefHash: H("dd"), unitPrice: 100n, maxUnitsPerInfluencer: 0n, requirePreApproval: false, budget, spent, retentionPeriod: 604_800n});

function setup(responses: unknown[][]) {
  const multicall = jest.fn(async () => responses.shift());
  const upsert = jest.fn(async () => undefined);
  const svc = new CampaignStateService({client: {multicall}} as any, {upsert} as any);
  return {svc, multicall, upsert};
}

describe("campaignIds", () => {
  it("should list v1 from 0 and v2 from 1,000,000 without overlap", () => {
    expect(campaignIds(2, 1_000_002)).toEqual([0, 1, 1_000_000, 1_000_001]);
    expect(campaignIds(0, 1_000_000)).toEqual([]);
  });
});

describe("normalize", () => {
  it("should map v2 access to v1 numbers so readers never see v2 numbering", () => {
    expect(normalizeCampaign(1_000_000, v2Campaign(0, 1)).row.access).toBe(2); // Reputation
    expect(normalizeCampaign(1_000_000, v2Campaign(0, 0)).row.access).toBe(1); // Allowlist
    expect(normalizeCampaign(15, v1Campaign(0)).row.access).toBe(2);
  });

  it("should store v2 accrued as releasedRaw, like the web tuple", () => {
    expect(normalizeCampaign(1_000_000, v2Campaign(0)).row.releasedRaw).toBe("600");
    expect(normalizeCampaign(15, v1Campaign(0)).row.releasedRaw).toBe("100");
  });

  it("should read v1 term fields by tuple position, skipping schema and verifier", () => {
    expect(normalizeTerm(15, v1Term(30_000n))).toEqual({
      briefHash: H("cc"), unitPriceRaw: "500", maxUnits: 1, requirePreApproval: false, budgetRaw: "30000", spentRaw: "0", retentionPeriod: 0,
    });
  });
});

describe("CampaignStateService.snapshot", () => {
  it("should read counts, heads and terms in three multicalls at one block and upsert every campaign", async () => {
    const {svc, multicall, upsert} = setup([
      [1n, 1_000_001n], // nextCampaignId v1 · v2 → #0 · #1000000
      [v1Campaign(1), v1Elig, v2Campaign(2), v2Elig],
      [v1Term(30_000n), v2Term(300_000n, 100n), v2Term(1_500_000n)],
    ]);

    expect(await svc.snapshot(38_000_000n)).toBe(2);

    expect(multicall).toHaveBeenCalledTimes(3);
    for (const [arg] of multicall.mock.calls as any[]) {
      expect(arg.blockNumber).toBe(38_000_000n);
      expect(arg.allowFailure).toBe(false);
      expect(arg.multicallAddress).toBe("0xcA11bde05977b3631167028862bE2a173976CA11");
    }
    const [rows, conflict] = (upsert.mock.calls[0] as any[]);
    expect(conflict).toEqual(["campaignId"]);
    expect(rows.map((r: any) => [r.campaignId, r.version, r.terms.length])).toEqual([[0, 1, 1], [1_000_000, 2, 2]]);
    const s1 = rows[1];
    expect(s1).toEqual(expect.objectContaining({
      brand: BRAND.toLowerCase(), token: NPT.toLowerCase(), attestor: ATT.toLowerCase(), fundedRaw: "5600000",
      minFollowers: "10", platform: H("58"), blockNumber: "38000000",
    }));
    expect(s1.terms[0]).toEqual(expect.objectContaining({budgetRaw: "300000", spentRaw: "100", retentionPeriod: 604_800}));
  });

  it("should send the v1 and v2 calls to their own escrow", async () => {
    const {svc, multicall} = setup([[1n, 1_000_001n], [v1Campaign(0), v1Elig, v2Campaign(0), v2Elig]]);
    await svc.snapshot(1n);
    const heads = (multicall.mock.calls[1] as any[])[0].contracts;
    expect(heads[0].address.toLowerCase()).toBe("0xd8d6c2cc3c9f85d902ddaaefa30597c87d0f6251");
    expect(heads[2].address.toLowerCase()).toBe("0x431333ff1facb1224b30d13155fac87adf468aa0");
  });

  it("should skip an empty struct instead of storing a zero-brand campaign", async () => {
    const empty = [...v1Campaign(0)] as any[];
    empty[0] = "0x0000000000000000000000000000000000000000";
    const {svc, upsert} = setup([[1n, 1_000_000n], [empty, v1Elig]]);
    expect(await svc.snapshot(1n)).toBe(0);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("should not touch the table when a read fails", async () => {
    const multicall = jest.fn(async () => Promise.reject(new Error("rate limit")));
    const upsert = jest.fn();
    const svc = new CampaignStateService({client: {multicall}} as any, {upsert} as any);
    await expect(svc.snapshot(1n)).rejects.toThrow("rate limit");
    expect(upsert).not.toHaveBeenCalled();
  });
});
