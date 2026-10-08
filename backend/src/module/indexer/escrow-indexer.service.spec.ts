import type {Address} from "viem";
import {contractEvent, fakeInsertRepo, makeLog} from "../../../test/logs";
import {EscrowIndexerService} from "./escrow-indexer.service";

const V1 = "0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251" as Address;
const BOB = "0x57cf00000000000000000000000000000000c7c7" as Address;
const event = (name: string) => contractEvent("CampaignEscrow.sol", name);

describe("EscrowIndexerService.index (v1)", () => {
  const paid = makeLog(event("Paid"), {campaignId: 15n, termId: 0n, influencer: BOB, amount: 100n * 10n ** 18n}, {address: V1, blockNumber: 7n, logIndex: 5});
  const joined = makeLog(event("Joined"), {campaignId: 15n, influencer: BOB}, {address: V1, blockNumber: 6n, logIndex: 4});
  const created = makeLog(
    event("CampaignCreated"),
    {campaignId: 15n, brand: BOB, token: BOB, funded: 1n, rulesHash: `0x${"00".repeat(32)}`},
    {address: V1, logIndex: 3},
  );

  it("should store Paid as a payout and Joined as a membership, ignoring other events", async () => {
    const payouts = fakeInsertRepo();
    const members = fakeInsertRepo();
    const rpc = {client: {getLogs: jest.fn().mockResolvedValue([created, joined, paid])}, getLogsChunked: (f: bigint, t: bigint, fetch: any) => fetch(f, t)};
    const svc = new EscrowIndexerService(rpc as any, payouts.repo, members.repo);

    expect(await svc.index(1000n, 1100n)).toEqual({paid: 1, joined: 1});
    expect(payouts.inserted.flat()).toEqual([
      {campaignId: 15, termId: 0, influencer: BOB.toLowerCase(), amountRaw: (100n * 10n ** 18n).toString(), blockNumber: "7", logIndex: 5, txHash: `0x${"cd".repeat(32)}`},
    ]);
    expect(members.inserted.flat()).toEqual([expect.objectContaining({campaignId: 15, influencer: BOB.toLowerCase(), blockNumber: "6"})]);
  });

  it("should keep the v1 address as scope so moving to v2 never resets v1", () => {
    expect(new EscrowIndexerService({} as any, {} as any, {} as any).scope).toBe(V1.toLowerCase());
  });
});
