import {isRateLimited, RpcService} from "./rpc.service";

/* LOG_MAX_SPAN = 100 · LOG_CONCURRENCY = 2 (test/setup-env.ts) */

describe("isRateLimited", () => {
  it.each([
    [{code: -32016}],
    [{code: -32005}],
    [{status: 429}],
    [{details: "over rate limit"}],
    [{shortMessage: "Too Many Requests"}],
    [{message: "HTTP request failed. Status: 429"}],
  ])("should treat %j as a quota error", (err) => {
    expect(isRateLimited(err)).toBe(true);
  });

  it.each([[{message: "block range too large"}], [{code: -32000}], [null], [undefined]])(
    "should not treat %j as a quota error",
    (err) => {
      expect(isRateLimited(err)).toBe(false);
    },
  );
});

describe("RpcService.getLogsChunked", () => {
  const rpc = new RpcService();

  it("should cut the range by LOG_MAX_SPAN and return results oldest first", async () => {
    const seen: Array<[bigint, bigint]> = [];
    const out = await rpc.getLogsChunked(1000n, 1250n, async (f, t) => {
      seen.push([f, t]);
      return [f];
    });
    expect(seen.sort((a, b) => Number(a[0] - b[0]))).toEqual([
      [1000n, 1099n],
      [1100n, 1199n],
      [1200n, 1250n],
    ]);
    expect(out).toEqual([1000n, 1100n, 1200n]);
  });

  it("should split a rejected range in half instead of retrying it as is", async () => {
    const seen: string[] = [];
    const out = await rpc.getLogsChunked(0n, 99n, async (f, t) => {
      seen.push(`${f}-${t}`);
      if (t - f > 30n) throw new Error("query returned more than 10000 results");
      return [`${f}-${t}`];
    });
    expect(seen[0]).toBe("0-99");
    expect(out.join(",")).toBe("0-24,25-49,50-74,75-99");
  });

  it("should wait and ask the same range again on a quota error, never splitting it", async () => {
    const seen: string[] = [];
    let calls = 0;
    const out = await rpc.getLogsChunked(0n, 99n, async (f, t) => {
      seen.push(`${f}-${t}`);
      if (calls++ === 0) throw Object.assign(new Error("over rate limit"), {code: -32016});
      return ["ok"];
    });
    expect(seen).toEqual(["0-99", "0-99"]);
    expect(out).toEqual(["ok"]);
  }, 10_000);

  it("should throw instead of returning a partial result when a range keeps failing", async () => {
    await expect(
      rpc.getLogsChunked(0n, 99n, async () => {
        throw new Error("internal error");
      }),
    ).rejects.toThrow("internal error");
  });
});
