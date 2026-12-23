import {HttpException} from "@nestjs/common";
import {privateKeyToAccount} from "viem/accounts";
import {MAX_PER_PARTICIPANT, RATE_LIMIT_PER_MIN, SubmissionService} from "./submission.service";
import {decisionMessage, submissionMessage} from "./submission.message";
import {SlidingWindowLimiter} from "./rate-limiter";

/* 테스트 전용 키. 체인에 돈이 없다 */
const alice = privateKeyToAccount(`0x${"ab".repeat(32)}`);
const mallory = privateKeyToAccount(`0x${"cd".repeat(32)}`);

const NOW_MS = 1_800_000_000_000;
const NOW = NOW_MS / 1000;

type Body = {campaignId: number; termId: number; url: string; note?: string; issuedAt: number};

async function signed(over: Partial<Body> = {}, signer = alice) {
  const b: Body = {campaignId: 1_000_000, termId: 0, url: "https://x.com/alice/status/1", note: "첫 글", issuedAt: NOW, ...over};
  const signature = await signer.signMessage({message: submissionMessage({...b, note: b.note ?? ""})});
  return {...b, address: signer.address, signature};
}

/* 적립 수를 세는 저장소 흉내 — getRawMany 가 주는 줄을 정한다 */
function counter(rows: Array<{term_id: number; influencer: string; n: string}> = []) {
  const qb: any = {};
  for (const m of ["select", "addSelect", "where", "andWhere", "groupBy", "addGroupBy"]) qb[m] = () => qb;
  qb.getRawMany = async () => rows;
  return {createQueryBuilder: () => qb};
}

function setup(opts: {terms?: number | null; existingId?: string; count?: number; brand?: string; accrued?: Array<{term_id: number; influencer: string; n: string}>} = {}) {
  const terms = opts.terms === undefined ? 2 : opts.terms;
  const campaignStates = {
    findOne: jest.fn(async () => (terms === null ? null : {campaignId: 1_000_000, brand: opts.brand ?? alice.address.toLowerCase(), terms: Array.from({length: terms}, () => ({}))})),
  };
  const submissions = {
    findOne: jest.fn(async () => (opts.existingId ? {id: opts.existingId} : null)),
    count: jest.fn(async () => opts.count ?? 0),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => ({...row, id: "7"})),
    find: jest.fn(async () => [] as unknown[]),
  };
  const svc = new SubmissionService(submissions as any, campaignStates as any, counter(opts.accrued) as any, counter() as any);
  return {svc, submissions, campaignStates};
}

async function codeOf(p: Promise<unknown>): Promise<{status: number; code: string}> {
  try {
    await p;
  } catch (err) {
    expect(err).toBeInstanceOf(HttpException);
    const e = err as HttpException;
    const body = e.getResponse() as {ok: boolean; code: string};
    expect(body.ok).toBe(false);
    return {status: e.getStatus(), code: body.code};
  }
  throw new Error("던지지 않았다");
}

describe("SubmissionService.submit", () => {
  it("should store a submission signed by the claimed address, lowercased", async () => {
    const {svc, submissions} = setup();
    await expect(svc.submit(await signed(), NOW_MS)).resolves.toEqual({ok: true, id: "7"});
    expect(submissions.save).toHaveBeenCalledWith({
      campaignId: 1_000_000, termId: 0, address: alice.address.toLowerCase(), url: "https://x.com/alice/status/1", note: "첫 글",
    });
  });

  it("should accept a missing note as an empty string in the signed message", async () => {
    const {svc, submissions} = setup();
    const body = await signed({note: undefined});
    delete (body as {note?: string}).note;
    await expect(svc.submit(body, NOW_MS)).resolves.toEqual({ok: true, id: "7"});
    expect(submissions.save).toHaveBeenCalledWith(expect.objectContaining({note: ""}));
  });

  it("should reject when the signature belongs to someone else", async () => {
    const {svc, submissions} = setup();
    const body = {...(await signed({}, mallory)), address: alice.address};
    expect(await codeOf(svc.submit(body, NOW_MS))).toEqual({status: 400, code: "bad_signature"});
    expect(submissions.save).not.toHaveBeenCalled();
  });

  it("should reject when any signed field was changed after signing", async () => {
    const {svc} = setup();
    const body = {...(await signed()), url: "https://x.com/alice/status/2"};
    expect(await codeOf(svc.submit(body, NOW_MS))).toEqual({status: 400, code: "bad_signature"});
  });

  it("should reject a malformed signature as bad_signature, not a 500", async () => {
    const {svc} = setup();
    const body = {...(await signed()), signature: "0x1234"};
    expect(await codeOf(svc.submit(body, NOW_MS))).toEqual({status: 400, code: "bad_signature"});
  });

  it("should reject when issuedAt is more than 600 seconds away from now", async () => {
    const {svc} = setup();
    expect(await codeOf(svc.submit(await signed({issuedAt: NOW - 601}), NOW_MS))).toEqual({status: 400, code: "stale"});
    expect(await codeOf(svc.submit(await signed({issuedAt: NOW + 601}), NOW_MS))).toEqual({status: 400, code: "stale"});
    await expect(svc.submit(await signed({issuedAt: NOW - 600}), NOW_MS)).resolves.toMatchObject({ok: true});
  });

  it.each([
    ["http", "http://x.com/a"],
    ["javascript", "javascript:alert(1)"],
    ["newline that could forge a message line", "https://x.com/a\nnote: hi"],
    ["too long", `https://x.com/${"a".repeat(300)}`],
    ["unparseable", "https://"],
  ])("should reject a %s url", async (_label, url) => {
    const {svc} = setup();
    expect(await codeOf(svc.submit(await signed({url}), NOW_MS))).toEqual({status: 400, code: "bad_url"});
  });

  it("should reject a note over 500 characters", async () => {
    const {svc} = setup();
    expect(await codeOf(svc.submit(await signed({note: "가".repeat(501)}), NOW_MS))).toEqual({status: 400, code: "bad_note"});
  });

  it.each([
    ["negative campaign", {campaignId: -1}],
    ["fractional term", {termId: 0.5}],
    ["string campaign", {campaignId: "1"}],
    ["bad address", {address: "0x123"}],
  ])("should reject %s as bad_input", async (_label, over) => {
    const {svc} = setup();
    expect(await codeOf(svc.submit({...(await signed()), ...over}, NOW_MS))).toEqual({status: 400, code: "bad_input"});
  });

  it("should reject an unknown campaign", async () => {
    const {svc} = setup({terms: null});
    expect(await codeOf(svc.submit(await signed(), NOW_MS))).toEqual({status: 400, code: "no_campaign"});
  });

  it("should reject a term index at or past the stored term count", async () => {
    const {svc} = setup({terms: 2});
    expect(await codeOf(svc.submit(await signed({termId: 2}), NOW_MS))).toEqual({status: 400, code: "no_term"});
  });

  it("should return the existing id with duplicate:true instead of inserting again", async () => {
    const {svc, submissions} = setup({existingId: "3"});
    await expect(svc.submit(await signed(), NOW_MS)).resolves.toEqual({ok: true, id: "3", duplicate: true});
    expect(submissions.save).not.toHaveBeenCalled();
    expect(submissions.findOne).toHaveBeenCalledWith(expect.objectContaining({
      where: {campaignId: 1_000_000, termId: 0, address: alice.address.toLowerCase(), url: "https://x.com/alice/status/1"},
    }));
  });

  it("should treat a unique violation from a concurrent insert as a duplicate", async () => {
    const {svc, submissions} = setup();
    submissions.save.mockRejectedValueOnce(Object.assign(new Error("dup"), {driverError: {code: "23505"}}));
    submissions.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({id: "9"});
    await expect(svc.submit(await signed(), NOW_MS)).resolves.toEqual({ok: true, id: "9", duplicate: true});
  });

  it("should reject with 429 once the participant already has the maximum for this term", async () => {
    const {svc, submissions} = setup({count: MAX_PER_PARTICIPANT});
    expect(await codeOf(svc.submit(await signed(), NOW_MS))).toEqual({status: 429, code: "too_many"});
    expect(submissions.save).not.toHaveBeenCalled();
  });

  it("should rate limit an address past the per-minute budget", async () => {
    const {svc} = setup();
    const body = await signed();
    for (let i = 0; i < RATE_LIMIT_PER_MIN; i++) await svc.submit(body, NOW_MS);
    expect(await codeOf(svc.submit(body, NOW_MS))).toEqual({status: 429, code: "rate_limited"});
  });
});

describe("SubmissionService.list", () => {
  it("should require campaign", async () => {
    const {svc} = setup();
    expect(await codeOf(svc.list({}))).toEqual({status: 400, code: "bad_input"});
    expect(await codeOf(svc.list({campaign: "abc"}))).toEqual({status: 400, code: "bad_input"});
  });

  it("should filter by term and lowercased address, newest first, at most 200", async () => {
    const {svc, submissions} = setup();
    submissions.find.mockResolvedValueOnce([
      {id: "2", campaignId: 5, termId: 1, address: "0xab", url: "https://a", note: "", createdAt: new Date(1_800_000_000_500)},
    ]);
    const res = await svc.list({campaign: "5", term: "1", address: alice.address});
    expect(submissions.find).toHaveBeenCalledWith({
      where: {campaignId: 5, termId: 1, address: alice.address.toLowerCase()},
      order: {createdAt: "DESC", id: "DESC"},
      take: 200,
    });
    expect(res).toEqual({
      items: [{id: "2", campaignId: 5, termId: 1, address: "0xab", url: "https://a", note: "", createdAt: 1_800_000_000, status: "pending", reason: "", resubmit: true}],
    });
  });

  it("should mark the oldest submissions paid up to the number accrued on chain, skipping rejected ones", async () => {
    const {svc, submissions} = setup({accrued: [{term_id: 1, influencer: "0xab", n: "1"}]});
    const row = (id: string, ms: number, status = "pending") => ({id, campaignId: 5, termId: 1, address: "0xab", url: `https://a/${id}`, note: "", createdAt: new Date(ms), status, reason: status === "rejected" ? "캡처가 안 보여요" : "", resubmit: true});
    submissions.find.mockResolvedValueOnce([row("3", 3000), row("2", 2000), row("1", 1000, "rejected")]);
    const res = await svc.list({campaign: "5", term: "1"});
    expect(res.items.map((i) => [i.id, i.status, i.reason])).toEqual([["3", "pending", ""], ["2", "paid", ""], ["1", "rejected", "캡처가 안 보여요"]]);
  });
});

describe("SubmissionService.list offset", () => {
  const row = (id: string, ms: number, address = "0xab") => ({id, campaignId: 5, termId: 1, address, url: `https://a/${id}`, note: "", createdAt: new Date(ms), status: "pending", reason: "", resubmit: true});

  it("should skip that many newest rows and leave the default call unchanged without offset", async () => {
    const {svc, submissions} = setup();
    submissions.find.mockResolvedValueOnce([row("1", 1000)]).mockResolvedValueOnce([row("1", 1000)]);
    await svc.list({campaign: "5", term: "1", offset: "200"});
    expect(submissions.find).toHaveBeenNthCalledWith(1, {where: {campaignId: 5, termId: 1}, order: {createdAt: "DESC", id: "DESC"}, take: 200, skip: 200});
    submissions.find.mockClear();
    submissions.find.mockResolvedValueOnce([row("1", 1000)]);
    await svc.list({campaign: "5", term: "1", offset: "0"});
    expect(submissions.find).toHaveBeenCalledTimes(1);
    expect(submissions.find).toHaveBeenCalledWith({where: {campaignId: 5, termId: 1}, order: {createdAt: "DESC", id: "DESC"}, take: 200});
  });

  it("should reject a malformed or oversized offset as bad_input", async () => {
    const {svc} = setup();
    for (const offset of ["-1", "1.5", "abc", "", "100001", "1000000", " 5"]) {
      expect(await codeOf(svc.list({campaign: "5", offset}))).toEqual({status: 400, code: "bad_input"});
    }
    expect(await codeOf(svc.list({campaign: "5", offset: ["1"]}))).toEqual({status: 400, code: "bad_input"});
  });

  it("should judge paid from all of the wallet's submissions, not only the rows on this page", async () => {
    /* 지갑 0xab 이 1건 받았다. 오래된 제출(1)이 다음 쪽에 있어도, 이 쪽의 새 제출(2)이 paid 로 잘못 보이면 안 된다 */
    const {svc, submissions} = setup({accrued: [{term_id: 1, influencer: "0xab", n: "1"}]});
    submissions.find.mockResolvedValueOnce([row("2", 2000)]).mockResolvedValueOnce([row("2", 2000), row("1", 1000)]);
    const res = await svc.list({campaign: "5", term: "1", offset: "1"});
    expect(submissions.find).toHaveBeenNthCalledWith(2, {where: {campaignId: 5, termId: 1, address: expect.anything()}});
    expect(res.items.map((i) => [i.id, i.status])).toEqual([["2", "pending"]]);
  });

  it("should do the same when the page is full, and return only the page's rows in order", async () => {
    const {svc, submissions} = setup({accrued: [{term_id: 1, influencer: "0xab", n: "1"}]});
    const page = Array.from({length: 200}, (_, i) => row(String(1000 - i), 5_000_000 - i * 1000, i === 199 ? "0xab" : `0x${(i + 1).toString(16).padStart(2, "0")}`));
    submissions.find.mockResolvedValueOnce(page).mockResolvedValueOnce([...page, row("1", 1000)]);
    const res = await svc.list({campaign: "5", term: "1"});
    expect(res.items).toHaveLength(200);
    expect(res.items.map((i) => i.id)).toEqual(page.map((r) => r.id));
    expect(res.items[199].status).toBe("pending");
  });
});

describe("SubmissionService.decide", () => {
  async function decision(over: Partial<{id: string; status: "rejected" | "pending"; reason: string; resubmit: boolean; issuedAt: number}> = {}, signer = alice) {
    const b = {id: "4", status: "rejected" as const, reason: "할 일과 다른 화면", resubmit: true, issuedAt: NOW, ...over};
    return {...b, signature: await signer.signMessage({message: decisionMessage(b)})};
  }
  const stored = () => ({id: "4", campaignId: 1_000_000, termId: 0, address: "0xbb", url: "https://x/1", note: "", createdAt: new Date(NOW_MS - 1000), status: "pending", reason: "", resubmit: true, decidedAt: null});

  it("should store a rejection signed by the campaign brand", async () => {
    const {svc, submissions} = setup();
    submissions.findOne.mockResolvedValueOnce(stored() as any);
    const r = await svc.decide(await decision(), NOW_MS);
    expect(r.item).toMatchObject({id: "4", status: "rejected", reason: "할 일과 다른 화면", resubmit: true});
    expect(submissions.save).toHaveBeenCalledWith(expect.objectContaining({status: "rejected", reason: "할 일과 다른 화면"}));
  });

  it("should refuse a decision signed by anyone but the brand", async () => {
    const {svc, submissions} = setup();
    submissions.findOne.mockResolvedValueOnce(stored() as any);
    expect(await codeOf(svc.decide(await decision({}, mallory), NOW_MS))).toEqual({status: 400, code: "bad_signature"});
    expect(submissions.save).not.toHaveBeenCalled();
  });

  it("should require a one-line reason to reject", async () => {
    const {svc} = setup();
    expect(await codeOf(svc.decide(await decision({reason: ""}), NOW_MS))).toEqual({status: 400, code: "bad_reason"});
    expect(await codeOf(svc.decide(await decision({reason: "a\nreason: forged"}), NOW_MS))).toEqual({status: 400, code: "bad_reason"});
  });

  it("should not reject a submission that was already paid on chain", async () => {
    const {svc, submissions} = setup({accrued: [{term_id: 0, influencer: "0xbb", n: "1"}]});
    submissions.findOne.mockResolvedValueOnce(stored() as any);
    expect(await codeOf(svc.decide(await decision(), NOW_MS))).toEqual({status: 400, code: "bad_input"});
  });

  it("should let a repeat submission be rejected when the earlier one took the payout", async () => {
    const {svc, submissions} = setup({accrued: [{term_id: 0, influencer: "0xbb", n: "1"}]});
    const earlier = {...stored(), id: "3", createdAt: new Date(NOW_MS - 5000)};
    submissions.findOne.mockResolvedValueOnce(stored() as any);
    submissions.find.mockResolvedValue([earlier, stored()] as any);
    const r = await svc.decide(await decision(), NOW_MS);
    expect(r.item).toMatchObject({id: "4", status: "rejected"});
    expect(submissions.save).toHaveBeenCalledWith(expect.objectContaining({id: "4", status: "rejected"}));
  });

  it("should answer no_submission for an unknown id", async () => {
    const {svc} = setup();
    expect(await codeOf(svc.decide(await decision(), NOW_MS))).toEqual({status: 404, code: "no_submission"});
  });
});

describe("SlidingWindowLimiter", () => {
  it("should let requests through again once the window passes", () => {
    const l = new SlidingWindowLimiter(2, 1000);
    expect([l.take("a", 0), l.take("a", 1), l.take("a", 2)]).toEqual([true, true, false]);
    expect(l.take("b", 2)).toBe(true);
    expect(l.take("a", 1001)).toBe(true);
  });
});
