import {CursorService} from "./cursor.service";

/* REORG_OVERLAP = 10 (test/setup-env.ts) */
function service(prev: {fromBlock: string; scope: string; lastBlock: string} | null) {
  const repo = {findOne: jest.fn().mockResolvedValue(prev), upsert: jest.fn().mockResolvedValue(undefined)};
  return {svc: new CursorService(repo as any), repo};
}

describe("CursorService.window", () => {
  it("should backfill from the start block when there is no cursor yet", async () => {
    const {svc} = service(null);
    expect(await svc.window("escrow", 1000n, "a", 5000n, 500n)).toEqual({from: 1000n, to: 1499n, backfill: true});
  });

  it("should re-read the overlapped tail when the cursor is valid", async () => {
    const {svc} = service({fromBlock: "1000", scope: "a", lastBlock: "4000"});
    expect(await svc.window("escrow", 1000n, "a", 4030n, 500n)).toEqual({from: 3991n, to: 4030n, backfill: false});
  });

  it("should start over when the start block changed (redeploy)", async () => {
    const {svc} = service({fromBlock: "900", scope: "a", lastBlock: "4000"});
    expect(await svc.window("escrow", 1000n, "a", 4030n, 10_000n)).toEqual({from: 1000n, to: 4030n, backfill: true});
  });

  it("should start over when the scope changed so a newly added schema's past is read", async () => {
    const {svc} = service({fromBlock: "1000", scope: "a", lastBlock: "4000"});
    expect((await svc.window("eas", 1000n, "a,b", 4030n, 10_000n))?.backfill).toBe(true);
  });

  it("should return null when the window would start past the head", async () => {
    const {svc} = service(null);
    expect(await svc.window("escrow-v2", 5000n, "a", 4999n, 500n)).toBeNull();
  });

  it("should fall back to the start block when the cursor is inside the overlap", async () => {
    const {svc} = service({fromBlock: "1", scope: "a", lastBlock: "5"});
    expect(await svc.window("escrow", 1n, "a", 100n, 500n)).toEqual({from: 1n, to: 100n, backfill: false});
  });
});

describe("CursorService.commit", () => {
  it("should upsert by stream with block numbers as strings", async () => {
    const {svc, repo} = service(null);
    await svc.commit("escrow", 1000n, "a", 4030n);
    expect(repo.upsert).toHaveBeenCalledWith(
      expect.objectContaining({stream: "escrow", fromBlock: "1000", scope: "a", lastBlock: "4030"}),
      ["stream"],
    );
  });
});
