import type {Address, Hex} from "viem";
import {contractEvent, fakeInsertRepo, makeLog} from "../../../test/logs";
import {accrualRows, claimRows, deadlineRows, EscrowV2IndexerService, joinedRows} from "./escrow-v2-indexer.service";

const V2 = "0x431333FF1FacB1224b30d13155FAc87Adf468Aa0" as Address;
const ALICE = "0xE82820793257AdAbd793b7993c8EeB6e6511b659" as Address;
const NPT = "0x00B127084a80E4762037ACdc17ccC61F6E075b7B" as Address;
const UID = `0x${"AB".repeat(32)}` as Hex;
/* 받는 주소는 주인 · 토큰과 전부 달라야 한다 — 같으면 필드를 바꿔 읽어도 테스트가 못 잡는다 */
const COLD = "0x00000000000000000000000000000000000c01d0" as Address;
const event = (name: string) => contractEvent("CampaignEscrowV2.sol", name);

const joined = makeLog(event("Joined"), {campaignId: 1_000_000n, influencer: ALICE}, {address: V2, blockNumber: 10n, logIndex: 1});
const accrued = makeLog(
  event("Accrued"),
  {campaignId: 1_000_000n, termId: 2n, influencer: ALICE, amount: 500n * 10n ** 18n, uid: UID},
  {address: V2, blockNumber: 11n, logIndex: 2},
);
const claimed = makeLog(
  event("Claimed"),
  {who: ALICE, token: NPT, to: COLD, amount: 600n * 10n ** 18n},
  {address: V2, blockNumber: 12n, logIndex: 3},
);
const extended = makeLog(event("DeadlineExtended"), {campaignId: 1_000_000n, from: 1_793_860_625n, to: 1_795_675_199n}, {address: V2, blockNumber: 13n, logIndex: 5});
/* ABI 에 없는 이벤트(예: TermConfigured) — 같은 응답에 섞여 와도 무시돼야 한다 */
const foreign = {...joined, topics: [`0x${"99".repeat(32)}`] as [Hex], logIndex: 4};
const all = [joined, accrued, claimed, extended, foreign];

describe("에스크로 v2 로그 → 행", () => {
  it("should turn Accrued into an accrual row with lowercase addresses when the log is mixed with others", () => {
    expect(accrualRows(all)).toEqual([
      {
        campaignId: 1_000_000,
        termId: 2,
        influencer: ALICE.toLowerCase(),
        amountRaw: (500n * 10n ** 18n).toString(),
        uid: UID.toLowerCase(),
        blockNumber: "11",
        logIndex: 2,
        txHash: `0x${"cd".repeat(32)}`,
      },
    ]);
  });

  it("should turn Claimed into a claim row keeping who and to apart", () => {
    expect(claimRows(all)).toEqual([
      expect.objectContaining({who: ALICE.toLowerCase(), token: NPT.toLowerCase(), to: COLD, amountRaw: (600n * 10n ** 18n).toString(), blockNumber: "12", logIndex: 3}),
    ]);
  });

  it("should turn Joined into a membership row so v2 joins count with v1", () => {
    expect(joinedRows(all)).toEqual([expect.objectContaining({campaignId: 1_000_000, influencer: ALICE.toLowerCase(), blockNumber: "10"})]);
  });

  it("should turn DeadlineExtended into a row keeping the original deadline (from)", () => {
    expect(deadlineRows(all)).toEqual([expect.objectContaining({campaignId: 1_000_000, fromDeadline: "1793860625", toDeadline: "1795675199", blockNumber: "13", logIndex: 5})]);
  });

  it("should return nothing when there are no known events", () => {
    expect([...accrualRows([foreign]), ...claimRows([foreign]), ...joinedRows([foreign]), ...deadlineRows([foreign])]).toEqual([]);
  });

  it("should keep amounts above 2^53 exact", () => {
    const huge = 2n ** 200n + 1n;
    const log = makeLog(event("Accrued"), {campaignId: 1_000_001n, termId: 0n, influencer: ALICE, amount: huge, uid: UID}, {address: V2});
    expect(accrualRows([log])[0].amountRaw).toBe(huge.toString());
  });
});

describe("EscrowV2IndexerService.index", () => {
  it("should read the v2 address only and store each kind in its own table", async () => {
    const accruals = fakeInsertRepo();
    const claims = fakeInsertRepo();
    const members = fakeInsertRepo();
    const extensions = fakeInsertRepo();
    const getLogs = jest.fn().mockResolvedValue(all);
    const rpc = {client: {getLogs}, getLogsChunked: (f: bigint, t: bigint, fetch: (a: bigint, b: bigint) => Promise<unknown[]>) => fetch(f, t)};
    const svc = new EscrowV2IndexerService(rpc as any, accruals.repo, claims.repo, members.repo, extensions.repo);

    const r = await svc.index(5000n, 5100n);

    expect(getLogs).toHaveBeenCalledWith({address: V2.toLowerCase(), fromBlock: 5000n, toBlock: 5100n});
    expect(r).toEqual({accrued: 1, claimed: 1, joined: 1, extended: 1});
    expect(extensions.inserted.flat()).toHaveLength(1);
    expect(accruals.inserted.flat()).toHaveLength(1);
    expect(claims.inserted.flat()).toHaveLength(1);
    expect(members.inserted.flat()).toHaveLength(1);
  });

  it("should count only new rows when the overlapped tail returns logs already stored", async () => {
    const accruals = fakeInsertRepo({conflict: () => true});
    const rpc = {client: {getLogs: jest.fn().mockResolvedValue([accrued])}, getLogsChunked: (f: bigint, t: bigint, fetch: any) => fetch(f, t)};
    const svc = new EscrowV2IndexerService(rpc as any, accruals.repo, fakeInsertRepo().repo, fakeInsertRepo().repo, fakeInsertRepo().repo);
    expect(await svc.index(1n, 2n)).toEqual({accrued: 0, claimed: 0, joined: 0, extended: 0});
  });

  it("should expose the lowercase address as its cursor scope", () => {
    const svc = new EscrowV2IndexerService({} as any, {} as any, {} as any, {} as any, {} as any);
    expect(svc.enabled).toBe(true);
    expect(svc.scope).toBe(V2.toLowerCase());
  });
});
