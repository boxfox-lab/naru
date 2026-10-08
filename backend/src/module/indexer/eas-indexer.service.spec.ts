import type {Hex} from "viem";
import {EasIndexerService} from "./eas-indexer.service";

const uid = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;
const body = (u: Hex, revocationTime = 0n) => ({
  uid: u,
  schema: `0x${"AA".repeat(32)}` as Hex,
  time: 100n,
  expirationTime: 0n,
  revocationTime,
  refUID: `0x${"00".repeat(32)}` as Hex,
  recipient: "0x00000000000000000000000000000000000000Bb",
  attester: "0x00000000000000000000000000000000000000Cc",
  revocable: true,
  data: "0x1234" as Hex,
});
const attestedLog = (u: Hex) => ({args: {uid: u, schemaUID: `0x${"AA".repeat(32)}` as Hex}, blockNumber: 9n, logIndex: 1, transactionHash: `0x${"cd".repeat(32)}` as Hex});

function setup(opts: {known?: Hex[]; attested?: any[]; revoked?: any[]; readContract?: jest.Mock; stored?: any} = {}) {
  const inserted: any[] = [];
  const updates: any[] = [];
  const repo = {
    find: jest.fn(async () => (opts.known ?? []).map((u) => ({uid: u}))),
    findOne: jest.fn(async () => opts.stored ?? null),
    create: (row: any) => row,
    update: jest.fn(async (where: any, set: any) => void updates.push([where, set])),
    createQueryBuilder: () => {
      const qb: any = {insert: () => qb, values: (v: any[]) => (inserted.push(...v), qb), orIgnore: () => qb, execute: async () => ({raw: inserted.map(() => ({}))})};
      return qb;
    },
  };
  let call = 0;
  const getLogs = jest.fn(async () => (call++ === 0 ? opts.attested ?? [] : opts.revoked ?? []));
  const readContract = opts.readContract ?? jest.fn(async ({args: [u]}: any) => body(u));
  const rpc = {client: {getLogs, readContract}, getLogsChunked: (f: bigint, t: bigint, fetch: any) => fetch(f, t)};
  return {svc: new EasIndexerService(rpc as any, repo as any), inserted, updates, readContract, getLogs};
}

describe("EasIndexerService.scopeOf", () => {
  it("should not change when only the key order of the schema config changes", () => {
    expect(EasIndexerService.scopeOf({a: "0xBB", b: "0xaa"})).toBe(EasIndexerService.scopeOf({b: "0xAA", a: "0xbb"}));
    expect(EasIndexerService.scopeOf({a: "0xBB", b: "0xaa"})).toBe("0xaa,0xbb");
  });
});

describe("EasIndexerService.index", () => {
  it("should ask once per chunk for all schemas together and store new bodies lowercased", async () => {
    const {svc, inserted, getLogs} = setup({attested: [attestedLog(uid(1))]});
    const r = await svc.index({x: `0x${"AA".repeat(32)}`, y: `0x${"BB".repeat(32)}`}, 1n, 2n);
    expect(r).toEqual({attested: 1, revoked: 0});
    expect((getLogs.mock.calls[0] as any)[0].args.schemaUID).toHaveLength(2);
    expect(inserted[0]).toEqual(expect.objectContaining({uid: uid(1), schemaUid: `0x${"aa".repeat(32)}`, attester: "0x00000000000000000000000000000000000000cc", revocationTime: "0", blockNumber: "9"}));
  });

  it("should skip uids already stored so each body is read once in its lifetime", async () => {
    const {svc, readContract} = setup({attested: [attestedLog(uid(1)), attestedLog(uid(2))], known: [uid(1)]});
    await svc.index({x: `0x${"AA".repeat(32)}`}, 1n, 2n);
    expect(readContract).toHaveBeenCalledTimes(1);
  });

  it("should throw rather than drop an attestation whose body cannot be read", async () => {
    const readContract = jest.fn(async () => {
      throw new Error("rpc down");
    });
    const {svc, inserted} = setup({attested: [attestedLog(uid(1))], readContract});
    await expect(svc.index({x: `0x${"AA".repeat(32)}`}, 1n, 2n)).rejects.toThrow("본문을 못 읽었다");
    expect(readContract).toHaveBeenCalledTimes(2);
    expect(inserted).toEqual([]);
  });

  it("should mark a stored attestation as revoked without deleting it", async () => {
    const readContract = jest.fn(async ({args: [u]}: any) => body(u, 777n));
    const {svc, updates} = setup({revoked: [{args: {uid: uid(3)}}], stored: {uid: uid(3), revocationTime: "0"}, readContract});
    expect(await svc.index({x: `0x${"AA".repeat(32)}`}, 1n, 2n)).toEqual({attested: 0, revoked: 1});
    expect(updates).toEqual([[{uid: uid(3)}, {revocationTime: "777"}]]);
  });

  it("should leave a revocation for later when the attestation itself is not stored yet", async () => {
    const {svc, updates} = setup({revoked: [{args: {uid: uid(4)}}], stored: null});
    expect((await svc.index({x: `0x${"AA".repeat(32)}`}, 1n, 2n)).revoked).toBe(0);
    expect(updates).toEqual([]);
  });

  it("should do nothing when no schema is configured", async () => {
    const {svc, getLogs} = setup();
    expect(await svc.index({}, 1n, 2n)).toEqual({attested: 0, revoked: 0});
    expect(getLogs).not.toHaveBeenCalled();
  });
});
