/**
 * Flizy 리포트 승인 계획(`tools/partner/approvePlan.mts`) 회귀 테스트 — 같은 지갑 여러 제출 · 같은 이름 다른 지갑 ·
 * 이미 받은 지갑의 선점 시도 · 공개 전 제출 · 제출 목록 이어 읽기(200건 한도) · tx 없는 리포트 행 · 이름 · tx 모양 · 큰따옴표 칸 ·
 * 지급 기록(예약 · 확정 · 틀린 줄) · 계획 지문.
 *
 *   pnpm check
 */
const {LIST_LIMIT, buildPlan, parseLedger, parseReport, normName, planHash, readAllSubmissions, execGate} = await import("../tools/partner/approvePlan.mjs");
type Submission = import("../tools/partner/approvePlan.mjs").Submission;

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const OPENS = 1_000_000;
const A = "0xAaaa000000000000000000000000000000000001";
const B = "0xBbbb000000000000000000000000000000000002";
const C = "0xCccc000000000000000000000000000000000003";
let n = 0;
const sub = (address: string, note: string, createdAt: number, status: Submission["status"] = "pending"): Submission => ({id: String(++n), address, url: "https://flizy.app/i/naru", note, createdAt, status});
const empty = () => parseLedger("");
/** 모양이 맞는 tx 해시 (0x + 64자) */
const tx = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const run = (submissions: Submission[], reportText: string, o: {ledger?: string; claimed?: Record<string, number>} = {}) =>
  buildPlan({
    submissions,
    report: parseReport(reportText),
    opensAt: OPENS,
    ledger: o.ledger ? parseLedger(o.ledger) : empty(),
    claimed: new Map(Object.entries(o.claimed ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
  });
const names = (p: ReturnType<typeof run>) => p.plan.map((x) => `${x.username}@${x.address.slice(0, 6)}`).join(",");
const kinds = (p: ReturnType<typeof run>) => p.skipped.map((s) => s.kind).join(",");

console.log("1) 리포트 읽기");
{
  const r = parseReport(`username,txhash\n@Alice, 0xaa \nBOB,\n\ncarol,${tx(204)}`);
  ok("헤더 · 빈 줄은 건너뛰고 이름은 소문자 · @ 없이", r.map((x) => x.username).join(",") === "alice,bob,carol");
  ok("tx 가 빈 행도 남긴다(계획에서 뺀다)", r[1].tx === "" && r[0].tx === "0xaa");
  ok("이름 정규화", normName(" @Alice ") === "alice");
}

console.log("2) 기본 — 리포트에 있고 tx 가 있는 이름만");
{
  const p = run([sub(A, "alice", OPENS + 10), sub(B, "bob", OPENS + 20)], `alice,${tx(1)}\nbob,${tx(2)}`);
  ok("둘 다 지급", names(p) === "alice@0xAaaa,bob@0xBbbb");
  const q = run([sub(A, "alice", OPENS + 10), sub(B, "zed", OPENS + 20)], `alice,${tx(1)}`);
  ok("리포트에 없는 이름은 보류", names(q) === "alice@0xAaaa" && kinds(q) === "not_in_report");
}

console.log("3) tx 없는 리포트 행");
{
  const p = run([sub(A, "alice", OPENS + 10)], "alice,\n");
  ok("tx 가 비면 지급 대상에서 뺀다", p.plan.length === 0 && kinds(p) === "report_no_tx");
}

console.log("4) 같은 지갑의 여러 제출");
{
  const p = run([sub(A, "alice2", OPENS + 30), sub(A, "alice", OPENS + 10)], `alice,${tx(1)}\nalice2,${tx(2)}`);
  ok("가장 먼저 낸 제출 한 건만 (뒤 제출의 다른 이름은 못 받는다)", names(p) === "alice@0xAaaa" && kinds(p) === "wallet_later_submission");
  const q = run([sub(A, "typo", OPENS + 10), sub(A, "alice", OPENS + 20)], `alice,${tx(1)}`);
  ok("첫 제출이 리포트에 없으면 고쳐 낸 뒤 제출로 갈아타지 않는다", q.plan.length === 0 && kinds(q) === "not_in_report,wallet_later_submission");
  const r = run([sub(A, "alice", OPENS + 10, "rejected"), sub(A, "alice", OPENS + 20)], `alice,${tx(1)}`);
  ok("돌려보낸(rejected) 제출은 건너뛰고 대기 중인 것을 본다", names(r) === "alice@0xAaaa");
}

console.log("5) 같은 이름 · 다른 지갑");
{
  const p = run([sub(B, "Alice", OPENS + 20), sub(A, "@alice", OPENS + 10)], `alice,${tx(1)}`);
  ok("먼저 낸 지갑만 받는다", names(p) === "alice@0xAaaa" && kinds(p) === "name_taken");
}

console.log("6) 이미 받은 지갑");
{
  const p = run([sub(A, "alice", OPENS + 10), sub(B, "alice", OPENS + 20)], `alice,${tx(1)}`, {claimed: {[A]: 1}});
  ok("받은 지갑은 계획에서 빠지고 이름도 선점하지 못한다 → 뒤 지갑이 받는다", names(p) === "alice@0xBbbb" && kinds(p) === "wallet_already_claimed");
  const q = run([sub(A, "alice", OPENS + 10)], `alice,${tx(1)}`, {ledger: `paid alice ${A.toLowerCase()} already:unit_cap_reached\n`});
  ok("지급 기록에 있는 지갑도 받은 것으로 친다", q.plan.length === 0 && kinds(q) === "wallet_already_claimed");
  const r = run([sub(A, "alice", OPENS + 10, "paid"), sub(B, "alice", OPENS + 20)], `alice,${tx(1)}`, {claimed: {[A]: 1}});
  ok("지급된 제출의 이름은 다른 지갑이 못 받는다", r.plan.length === 0 && kinds(r) === "name_paid");
}

console.log("7) 공개 전 제출");
{
  const p = run([sub(A, "alice", OPENS - 1), sub(B, "alice", OPENS)], `alice,${tx(1)}`);
  ok("공개 시각 전에 낸 제출은 건너뛰고 따로 센다(정각은 통과)", names(p) === "alice@0xBbbb" && kinds(p) === "before_open");
  const q = run([sub(A, "alice", OPENS - 5), sub(A, "alice", OPENS + 5)], `alice,${tx(1)}`);
  ok("공개 전 제출이 「가장 먼저 낸 제출」 자리를 차지하지 않는다", names(q) === "alice@0xAaaa");
}

console.log("8) 200건 이상 — 이어 읽은 목록이면 그대로 계획을 낸다");
{
  const many = Array.from({length: LIST_LIMIT + 5}, (_, i) => sub(`0x${String(i + 1).padStart(40, "0")}`, `u${i}`, OPENS + i));
  const p = run(many, `u0,${tx(1)}\nu204,${tx(2)}`);
  ok("한도(200)를 넘는 목록도 막지 않는다 — 첫 · 마지막 제출 모두 계획에", names(p).startsWith("u0@") && names(p).includes("u204@") && p.plan.length === 2);
}

console.log("9) 지급 기록 — 예약 · 확정 · 해제");
{
  const l = parseLedger(`reserve alice ${A}\nreserve bob ${B}\npaid bob ${B}\nreserve carol ${C}\nrelease carol ${C}\n`);
  ok("예약만 남은 줄은 사람이 확인할 대상", l.pending.length === 1 && l.pending[0].name === "alice");
  ok("확정된 이름 · 지갑", l.paidNames.has("bob") && l.paidWallets.has(B.toLowerCase()) && !l.paidNames.has("alice"));
  ok("해제한 예약은 남지 않는다", !l.pending.some((x) => x.name === "carol") && !l.paidNames.has("carol"));
  const p = run([sub(C, "bob", OPENS + 10)], `bob,${tx(1)}`, {ledger: `paid bob ${B}\n`});
  ok("지급 기록의 이름은 다른 지갑이 못 받는다", p.plan.length === 0 && kinds(p) === "name_paid");
}

console.log("10) 이름 · tx 모양");
{
  const OK_NAMES = ["alice", "a", "a_b.c-d", "u".repeat(32), "0x1"];
  const BAD_NAMES = ["al ice", "a/b", "한글", "x".repeat(33), "a@b", "a,b", "a\tb"];
  const okAll = OK_NAMES.every((nm) => run([sub(A, nm, OPENS + 1)], `${nm},${tx(1)}`).plan.length === 1);
  ok("모양이 맞는 이름은 받는다 (영문 소문자 · 숫자 · _ . - 1~32자)", okAll);
  for (const nm of BAD_NAMES) {
    const p = run([sub(A, nm, OPENS + 1)], `${nm.replace(/[,\t]/g, "")},${tx(1)}`);
    ok(`제출 note 의 이름 ${JSON.stringify(nm)} 은 invalid_name`, p.plan.length === 0 && kinds(p) === "invalid_name");
  }
  const q = run([sub(A, "alice", OPENS + 1)], `al ice,${tx(1)}\nalice,${tx(2)}`);
  ok("모양이 틀린 리포트 이름은 계획에 못 들어가고 따로 알린다(다른 행은 그대로)", names(q) === "alice@0xAaaa" && q.reportIssues.length === 1 && q.reportIssues[0].kind === "invalid_name");
  const r = run([sub(A, "Alice", OPENS + 1)], `@ALICE,${tx(7)}`);
  ok("정규화(@ · 대소문자) 뒤에 보므로 통과", r.plan.length === 1 && r.plan[0].username === "alice");

  const BAD_TX = ["0x1", "0xaa", "1".repeat(64), `0x${"g".repeat(64)}`, `0x${"a".repeat(63)}`, `0x${"a".repeat(65)}`, "https://x/0x" + "a".repeat(64)];
  for (const t of BAD_TX) {
    const p = run([sub(A, "alice", OPENS + 1)], `alice,${t}`);
    ok(`tx ${t.slice(0, 14)}… 은 report_bad_tx`, p.plan.length === 0 && kinds(p) === "report_bad_tx");
  }
  const t2 = run([sub(A, "alice", OPENS + 1)], `alice,0x${"AB".repeat(32)}`);
  ok("대문자 16진 tx 는 받고 소문자로 맞춘다", t2.plan.length === 1 && t2.plan[0].tx === `0x${"ab".repeat(32)}`);
}

console.log("11) 큰따옴표 칸");
{
  const r = parseReport(`"username","txhash"\n"@Alice","${tx(1)}"\n" bob ", "${tx(2)}" \n"car""ol",${tx(3)}`);
  ok("헤더 · 칸을 싸고 있는 큰따옴표를 푼다", r[0].username === "alice" && r[0].tx === tx(1) && r[1].username === "bob" && r[1].tx === tx(2));
  ok("칸 안의 \"\" 는 \" 한 개(그 이름은 모양이 틀려 계획에서 빠진다)", r[2].username === 'car"ol' && run([sub(A, 'car"ol', OPENS + 1)], `"car""ol",${tx(3)}`).plan.length === 0);
  const bom = parseReport(`\uFEFFusername,txhash\nalice,${tx(1)}`);
  ok("파일 맨 앞 BOM 이 있어도 헤더를 알아본다", bom.length === 1 && bom[0].username === "alice");
  const p = run([sub(A, "alice", OPENS + 1)], `"alice","${tx(9)}"`);
  ok("따옴표로 싼 이름 · tx 로 계획이 선다", p.plan.length === 1 && p.plan[0].tx === tx(9));
  const q = run([sub(A, "alice", OPENS + 1)], `"alice",""`);
  ok("빈 따옴표 tx 는 tx 없음", kinds(q) === "report_no_tx");
}

console.log("12) 지급 기록 — 틀린 줄은 건너뛰지 않고 멈춘다");
{
  const throws = (text: string) => {
    try {
      parseLedger(text);
      return false;
    } catch (e) {
      return e instanceof Error && /지급 기록 \d+번째 줄/.test(e.message);
    }
  };
  const W = A.toLowerCase();
  ok("이름에 공백이 끼면(칸이 밀린다) 멈춘다", throws(`paid john doe ${W}`));
  ok("알 수 없는 종류", throws(`payed alice ${W}`));
  ok("지갑이 짧거나 0x 가 없다", throws("paid alice 0x1234") && throws(`paid alice ${W.slice(2)}`));
  ok("이름이 비었거나 모양이 틀리다", throws(`paid  ${W}`) && throws(`paid Alice ${W}`) && throws(`paid al!ce ${W}`));
  ok("reserve · release 에 덧붙은 칸", throws(`reserve alice ${W} extra`) && throws(`release alice ${W} already:work_used`));
  ok("paid 의 메모는 already:<코드> 만", throws(`paid alice ${W} whatever`) && throws(`paid alice ${W} already:work_used extra`));
  ok("맞는 줄은 통과 · 빈 줄 · 앞뒤 공백 허용", !throws(`\n  reserve alice ${W}  \npaid alice ${W} already:work_used\n\nrelease bob ${B}\n`));
  ok("틀린 줄이 뒤에 있어도(앞이 멀쩡해도) 멈춘다", throws(`paid alice ${W}\nbroken`));
  ok("틀린 줄이 몇 번째인지 알린다", (() => {
    try {
      parseLedger(`paid alice ${W}\nbroken line here`);
    } catch (e) {
      return e instanceof Error && e.message.includes("2번째 줄");
    }
    return false;
  })());
}

console.log("13) 계획 지문");
{
  const rep = `alice,${tx(1)}\nbob,${tx(2)}`;
  const plan = () => run([sub(A, "alice", OPENS + 10), sub(B, "bob", OPENS + 20)], rep).plan;
  const h = planHash(1_000_030, 4, plan());
  ok("같은 계획이면 같은 지문(64자 16진)", /^[0-9a-f]{64}$/.test(h) && h === planHash(1_000_030, 4, plan()));
  ok("캠페인 · 항목 번호가 다르면 다른 지문", h !== planHash(1_000_031, 4, plan()) && h !== planHash(1_000_030, 5, plan()));
  ok("행이 빠지면 다른 지문", h !== planHash(1_000_030, 4, plan().slice(0, 1)) && h !== planHash(1_000_030, 4, []));
  ok("순서가 바뀌면 다른 지문", h !== planHash(1_000_030, 4, [...plan()].reverse()));
  const t = plan();
  t[1] = {...t[1], tx: tx(3)};
  ok("tx 가 하나 달라지면 다른 지문", h !== planHash(1_000_030, 4, t));
  const w = plan();
  w[0] = {...w[0], address: C};
  ok("지갑이 달라지면 다른 지문", h !== planHash(1_000_030, 4, w));
  const u = plan();
  u[0] = {...u[0], username: "alicf"};
  ok("이름이 달라지면 다른 지문", h !== planHash(1_000_030, 4, u));
  const k = plan();
  k[0] = {...k[0], units: 2};
  ok("건수가 달라지면 다른 지문", h !== planHash(1_000_030, 4, k));
  const c2 = plan();
  c2[0] = {...c2[0], address: A.toLowerCase(), tx: c2[0].tx.toUpperCase().replace("0X", "0x")};
  ok("지갑 · tx 의 대소문자는 같은 지문", h === planHash(1_000_030, 4, c2));
  const later = plan().map((x) => ({...x, createdAt: x.createdAt + 5, id: x.id + "0"}));
  ok("제출 시각 · 제출 번호는 지문에 안 든다(표에 찍힌 것만 묶는다)", h === planHash(1_000_030, 4, later));
}

console.log("13b) 실지급 문턱 — 지문 · 인원 상한");
{
  const plan = run([sub(A, "alice", OPENS + 10), sub(B, "bob", OPENS + 20)], `alice,${tx(1)}\nbob,${tx(2)}`).plan;
  const h = planHash(1_000_030, 4, plan);
  ok("지문이 같고 상한 이내면 통과", execGate(1_000_030, 4, plan, {expectedHash: h, maxPayees: 2}) === null && execGate(1_000_030, 4, plan, {expectedHash: ` ${h.toUpperCase()}\n`, maxPayees: 10}) === null);
  ok("인원이 상한을 넘으면 멈춘다", /MAX_PAYEES=1/.test(execGate(1_000_030, 4, plan, {expectedHash: h, maxPayees: 1}) ?? ""));
  const changed = run([sub(A, "alice", OPENS + 10), sub(B, "bob", OPENS + 20)], `alice,${tx(1)}\nbob,${tx(3)}`).plan;
  ok("DRY 뒤 리포트의 tx 가 바뀌면(계획이 달라지면) 멈춘다", /지문이 사람이 대조한 것과 다르다/.test(execGate(1_000_030, 4, changed, {expectedHash: h, maxPayees: 5}) ?? ""));
  const fewer = run([sub(A, "alice", OPENS + 10)], `alice,${tx(1)}`).plan;
  ok("DRY 뒤 대상이 줄어도 멈춘다(사람이 본 표와 다르다)", execGate(1_000_030, 4, fewer, {expectedHash: h, maxPayees: 5}) !== null);
  ok("다른 항목 번호 · 빈 지문 · 엉뚱한 문자열도 멈춘다", execGate(1_000_030, 3, plan, {expectedHash: h, maxPayees: 5}) !== null && execGate(1_000_030, 4, plan, {expectedHash: "", maxPayees: 5}) !== null && execGate(1_000_030, 4, plan, {expectedHash: "abc", maxPayees: 5}) !== null);
}

console.log("14) 제출 목록 끝까지 읽기");
{
  const mk = (i: number): Submission => ({id: String(i), address: `0x${String(i).padStart(40, "0")}`, url: "u", note: `u${i}`, createdAt: 2_000_000 + i, status: "pending"});
  /* 최근 순(id 큰 것부터)으로 쪼개 주는 가짜 서버. 읽는 동안 새 제출을 들이거나 offset 을 무시하게 바꿀 수 있다 */
  const server = (total: number, o: {size?: number; ignoreOffset?: boolean; inject?: Map<number, number>; failAt?: number; wrong?: unknown} = {}) => {
    const size = o.size ?? 5;
    let count = total;
    let calls = 0;
    const fetchPage = async (offset: number): Promise<unknown[] | null> => {
      calls++;
      const inj = o.inject?.get(calls);
      if (inj) count += inj;
      if (o.failAt === offset) return null;
      const ids = Array.from({length: count}, (_, i) => count - i);
      const from = o.ignoreOffset ? 0 : offset;
      const page = ids.slice(from, from + size).map(mk);
      return o.wrong ? [...page, o.wrong] : page;
    };
    return {fetchPage, calls: () => calls};
  };
  const idsOf = (r: Awaited<ReturnType<typeof readAllSubmissions>>) => (r.ok ? r.items.map((x) => Number(x.id)).sort((a, b) => a - b).join(",") : "");

  const a = await readAllSubmissions(server(12).fetchPage, {pageSize: 5});
  ok("12건 · 쪽당 5건 → 3쪽, 전부", a.ok && a.pages === 3 && idsOf(a) === "1,2,3,4,5,6,7,8,9,10,11,12");
  const b = await readAllSubmissions(server(10).fetchPage, {pageSize: 5});
  ok("꼭 한도의 배수(10건)여도 다음 쪽(빈 쪽)까지 읽고 끝낸다", b.ok && idsOf(b) === "1,2,3,4,5,6,7,8,9,10");
  const c = await readAllSubmissions(server(0).fetchPage, {pageSize: 5});
  ok("제출이 없으면 빈 목록", c.ok && c.items.length === 0);
  const d = await readAllSubmissions(server(12, {ignoreOffset: true}).fetchPage, {pageSize: 5});
  ok("offset 을 무시하는 옛 서버(같은 쪽이 또 온다)는 멈춘다", !d.ok && /offset/.test(d.reason));
  const e = await readAllSubmissions(server(12, {failAt: 5}).fetchPage, {pageSize: 5});
  ok("한 쪽이라도 못 읽으면 멈춘다", !e.ok && /offset 5/.test(e.reason));
  const f = await readAllSubmissions(server(7, {size: 8}).fetchPage, {pageSize: 5});
  ok("서버가 한도보다 큰 쪽을 주면 멈춘다(서버 한도가 바뀌었다)", !f.ok && /한도/.test(f.reason));
  const g = await readAllSubmissions(server(3, {wrong: {id: "x", address: "nope", note: "", createdAt: 1}}).fetchPage, {pageSize: 5, maxPages: 5});
  ok("모양이 틀린 제출이 섞이면 멈춘다", !g.ok && /모양/.test(g.reason));
  /* 읽는 동안 새 제출 3건이 들어온다 — 뒤 쪽이 밀려 겹쳐 읽지만 빠뜨리지 않고, 마무리 확인에서 새 제출을 알아채 처음부터 다시 읽는다 */
  const h = await readAllSubmissions(server(12, {inject: new Map([[2, 3]])}).fetchPage, {pageSize: 5});
  ok("읽는 도중 들어온 새 제출까지 담는다(빠뜨리지 않는다)", h.ok && idsOf(h) === Array.from({length: 15}, (_, i) => i + 1).join(","));
  const i = await readAllSubmissions(server(12, {inject: new Map([[2, 1], [6, 1], [10, 1], [14, 1]])}).fetchPage, {pageSize: 5, attempts: 3});
  ok("계속 새 제출이 들어와 가라앉지 않으면 멈춘다", !i.ok && /가라앉지/.test(i.reason));
  const j = await readAllSubmissions(server(30).fetchPage, {pageSize: 5, maxPages: 3});
  ok("쪽 수 상한을 넘으면 멈춘다", !j.ok && /쪽을 넘게/.test(j.reason));
  const k = await readAllSubmissions(async () => {
    throw new Error("boom");
  });
  ok("읽기가 던져도 멈춘다(예외로 새지 않는다)", !k.ok);
}

if (fail) {
  console.error(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 승인 계획 전부 통과");
