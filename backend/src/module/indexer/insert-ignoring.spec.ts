import {fakeInsertRepo} from "../../../test/logs";
import {insertIgnoring} from "./insert-ignoring";

describe("insertIgnoring", () => {
  it("should insert in batches of 500 to stay under the parameter limit", async () => {
    const {repo, inserted} = fakeInsertRepo();
    const rows = Array.from({length: 1201}, (_, i) => ({i}));
    expect(await insertIgnoring(repo, rows)).toBe(1201);
    expect(inserted.map((b) => b.length)).toEqual([500, 500, 201]);
  });

  it("should count only rows that were actually new", async () => {
    const {repo} = fakeInsertRepo({conflict: (r) => r.i % 2 === 0});
    expect(await insertIgnoring(repo, [{i: 0}, {i: 1}, {i: 2}, {i: 3}])).toBe(2);
  });

  it("should not touch the database when there is nothing to insert", async () => {
    const {repo, inserted} = fakeInsertRepo();
    expect(await insertIgnoring(repo, [])).toBe(0);
    expect(inserted).toEqual([]);
  });
});
