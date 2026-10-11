import {IndexerService} from "./indexer.service";

const HEAD = 6000n;

function setup(opts: {failing?: Set<string>; head?: () => Promise<bigint>; snapshot?: jest.Mock} = {}) {
  const failing = opts.failing ?? new Set<string>();
  const committed: string[] = [];
  const work = (name: string) => jest.fn(async () => {
    if (failing.has(name)) throw new Error(`${name} rpc down`);
    return {paid: 0, joined: 0, accrued: 0, claimed: 0, attested: 0, revoked: 0};
  });
  const escrow = {scope: "v1", index: work("escrow")};
  const escrowV2 = {enabled: true, scope: "v2", index: work("escrow-v2")};
  const easIndex = jest.fn(async (uids: Record<string, string>) => {
    const name = "joinV2" in uids ? "eas-v2" : "eas";
    if (failing.has(name)) throw new Error(`${name} rpc down`);
    return {attested: 0, revoked: 0};
  });
  const cursors = {
    window: jest.fn(async (_s: string, from: bigint, _scope: string, head: bigint) => ({from, to: head, backfill: false})),
    commit: jest.fn(async (stream: string) => void committed.push(stream)),
  };
  const rpc = {head: opts.head ?? (async () => HEAD)};
  const lock = {run: async (_n: string, _ttl: number, fn: () => Promise<void>) => fn()};
  const snapshot = opts.snapshot ?? jest.fn(async () => 3);
  const svc = new IndexerService(rpc as any, cursors as any, escrow as any, escrowV2 as any, {index: easIndex} as any, lock as any, {snapshot} as any);
  return {svc, committed, failing, cursors, easIndex, snapshot};
}

describe("IndexerService", () => {
  it("should run all four streams and mark each backfilled once it reaches the head", async () => {
    const {svc, committed} = setup();
    await svc.tick();
    expect(committed).toEqual(["escrow", "escrow-v2", "eas", "eas-v2"]);
    expect(svc.backfilled).toEqual({escrow: true, "escrow-v2": true, eas: true, "eas-v2": true, campaigns: true});
  });

  it("should start the v2 streams at the v2 deploy block", async () => {
    const {svc, cursors} = setup();
    await svc.tick();
    const from = Object.fromEntries(cursors.window.mock.calls.map((c) => [c[0], c[1]]));
    expect(from).toEqual({escrow: 1000n, "escrow-v2": 5000n, eas: 1000n, "eas-v2": 5000n});
  });

  it("should keep the cursor in place for a failing stream and still advance the others", async () => {
    const {svc, committed} = setup({failing: new Set(["escrow-v2"])});
    await svc.tick();
    expect(committed).toEqual(["escrow", "eas", "eas-v2"]);
    expect(svc.backfilled["escrow-v2"]).toBeUndefined();
  });

  it("should never lower backfilled after a later failure (latch)", async () => {
    const s = setup();
    await s.svc.tick();
    s.failing.add("eas");
    await s.svc.tick();
    expect(s.svc.backfilled.eas).toBe(true);
  });

  it("should keep v1 and v2 EAS schemas in separate streams", async () => {
    const {svc, easIndex} = setup();
    await svc.tick();
    const [v1, v2] = easIndex.mock.calls.map((c) => Object.keys(c[0]).sort());
    expect(v1).toEqual(["campaignMeta", "project"]);
    expect(v2).toEqual(["joinV2", "perfV2"]);
  });

  it("should not throw when the head cannot be read (boot must still open the port)", async () => {
    const {svc, committed} = setup({head: async () => Promise.reject(new Error("over rate limit"))});
    await expect(svc.tick()).resolves.toBeUndefined();
    expect(committed).toEqual([]);
    expect(svc.backfilled).toEqual({});
  });

  it("should snapshot campaign state a few blocks behind the head after the log streams", async () => {
    // 머리 블록은 아직 그 블록이 없는 노드에 걸리면 빈 값이 온다 (2026-10-11 실측) — 5블록 뒤를 찍는다
    const {svc, snapshot} = setup();
    await svc.tick();
    expect(snapshot).toHaveBeenCalledWith(HEAD - 5n);
  });

  it("should keep the log cursors and leave the campaigns latch down when the snapshot fails", async () => {
    const {svc, committed} = setup({snapshot: jest.fn(async () => Promise.reject(new Error("multicall failed")))});
    await expect(svc.tick()).resolves.toBeUndefined();
    expect(committed).toEqual(["escrow", "escrow-v2", "eas", "eas-v2"]);
    expect(svc.backfilled.campaigns).toBeUndefined();
  });

  it("should keep the campaigns latch up after a later snapshot failure", async () => {
    const snapshot = jest.fn().mockResolvedValueOnce(3).mockRejectedValue(new Error("multicall failed"));
    const {svc} = setup({snapshot});
    await svc.tick();
    await svc.tick();
    expect(svc.backfilled.campaigns).toBe(true);
  });
});
