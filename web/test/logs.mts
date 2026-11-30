/**
 * 로그 조회 회귀 테스트 — 레이트리밋 처방과 누적 캐시.
 *
 * **네트워크를 타지 않는다.** `getLogsCached` 에 가짜 `fetch` 를 넣어 몇 번·어떤
 * 구간을 물었는지만 센다.
 *
 * 여기서 분기를 틀리면 랜딩의 "남은 자리"가 0 으로 굳고 지급 경로가 신원을 못
 * 읽는다 — 2026-09-30 에 실제로 그 상태였다. 원인은 두 실패를 한 처방으로 다룬
 * 것이었다: 구간이 넓어 거절당한 것은 쪼개야 풀리고, 쿼터에 막힌 것은 쪼개면
 * 요청이 늘어 더 나빠진다.
 *
 *   pnpm check
 */
let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const {getLogsCached, clearLogCache, setLogCacheStore} = await import("../lib/chain/onchain.js");
const {LOG_MAX_SPAN: SPAN} = await import("../lib/chain/index.js");

type Log = {blockNumber: bigint; logIndex: number; transactionHash: string};

/** 블록 하나에 로그 하나. 구간을 물으면 그 안에 든 것만 준다 */
function fakeChain(at: bigint[]) {
  return (from: bigint, to: bigint): Promise<Log[]> =>
    Promise.resolve(
      at
        .filter((b) => b >= from && b <= to)
        .map((b) => ({blockNumber: b, logIndex: 0, transactionHash: `0x${b.toString(16)}`})),
    );
}

const rateLimit = () => Object.assign(new Error("over rate limit"), {details: "over rate limit"});

console.log("1) 쿼터에 막히면 같은 구간을 다시 묻는다 (쪼개지 않는다)");
{
  clearLogCache();
  const asked: Array<[bigint, bigint]> = [];
  let thrown = 0;
  const from = 0n;
  const to = SPAN - 1n; /* 한 덩이짜리 구간 */
  const logs = await getLogsCached("t:retry", from, to, (f, t) => {
    asked.push([f, t]);
    /* 처음 두 번은 쿼터에 막힌 것처럼 */
    if (thrown < 2) {
      thrown++;
      return Promise.reject(rateLimit());
    }
    return fakeChain([5n])(f, t);
  });

  ok("끝내 읽어 온다", logs.length === 1 && logs[0].blockNumber === 5n, `${logs.length}건`);
  ok("세 번 물었다 (실패 2 + 성공 1)", asked.length === 3, `${asked.length}회`);
  const same = asked.every(([f, t]) => f === from && t === to);
  ok("구간이 그대로다 — 쪼개지 않았다", same, asked.map(([f, t]) => `${f}~${t}`).join(" · "));
}

console.log("\n2) 쿼터가 안 풀리면 던진다 — 빈 목록으로 바꾸지 않는다");
{
  clearLogCache();
  let calls = 0;
  let threw = false;
  try {
    await getLogsCached("t:giveup", 0n, SPAN - 1n, () => {
      calls++;
      return Promise.reject(rateLimit());
    });
  } catch {
    threw = true;
  }
  ok("던진다", threw);
  ok("무한히 다시 묻지 않는다", calls <= 8, `${calls}회`);
}

console.log("\n3) 구간 거절은 여전히 쪼개서 푼다");
{
  clearLogCache();
  const asked: Array<[bigint, bigint]> = [];
  /* 폭이 절반보다 넓으면 거절하는 RPC 를 흉내낸다 */
  const limit = SPAN / 2n;
  const logs = await getLogsCached("t:split", 0n, SPAN - 1n, (f, t) => {
    asked.push([f, t]);
    if (t - f + 1n > limit) return Promise.reject(new Error("block range is too wide"));
    return fakeChain([1n, SPAN - 2n])(f, t);
  });
  ok("두 건 다 모인다", logs.length === 2, `${logs.length}건`);
  ok("오래된 것이 먼저다", logs[0].blockNumber < logs[1].blockNumber);
  ok("쪼개서 다시 물었다", asked.length > 1, `${asked.length}회`);
}

console.log("\n4) 두 번째 호출은 새로 쌓인 블록만 묻는다");
{
  clearLogCache();
  const blocks = [10n, SPAN + 10n];
  const head1 = SPAN * 2n;
  const asked1: Array<[bigint, bigint]> = [];
  const first = await getLogsCached("t:warm", 0n, head1, (f, t) => {
    asked1.push([f, t]);
    return fakeChain(blocks)(f, t);
  });
  ok("1회차가 전부 읽는다", first.length === 2, `${first.length}건`);
  ok("1회차는 구간을 다 돈다", asked1.length === 3, `${asked1.length}덩이`);

  /* 새 블록에 로그가 하나 더 붙었다 */
  const head2 = head1 + SPAN;
  const asked2: Array<[bigint, bigint]> = [];
  const second = await getLogsCached("t:warm", 0n, head2, (f, t) => {
    asked2.push([f, t]);
    return fakeChain([...blocks, head1 + 5n])(f, t);
  });
  ok("2회차에 새 로그가 붙는다", second.length === 3, `${second.length}건`);
  ok("2회차는 꼬리만 묻는다", asked2.length < asked1.length, `${asked2.length}덩이`);
  const startedLate = asked2[0][0] > 0n;
  ok("처음부터 다시 읽지 않는다", startedLate, `${asked2[0][0]}부터`);
  ok("순서가 유지된다", second.every((l, i) => i === 0 || second[i - 1].blockNumber < l.blockNumber));
}

console.log("\n5) 겹쳐 읽은 꼬리를 두 번 세지 않는다");
{
  clearLogCache();
  /* 꼬리 겹침(128블록) 안에 로그를 둔다 */
  const head1 = SPAN * 2n;
  const tail = head1 - 10n;
  const first = await getLogsCached("t:dup", 0n, head1, fakeChain([tail]));
  ok("1회차 1건", first.length === 1, `${first.length}건`);
  const second = await getLogsCached("t:dup", 0n, head1 + 50n, fakeChain([tail]));
  ok("2회차도 1건이다 (중복 없음)", second.length === 1, `${second.length}건`);
}

console.log("\n6) 시작 블록이 바뀌면 캐시를 버린다 (재배포)");
{
  clearLogCache();
  await getLogsCached("t:from", 0n, SPAN, fakeChain([5n]));
  const asked: Array<[bigint, bigint]> = [];
  const again = await getLogsCached("t:from", SPAN, SPAN * 2n, (f, t) => {
    asked.push([f, t]);
    return fakeChain([SPAN + 5n])(f, t);
  });
  ok("옛 시작 블록의 로그를 물려받지 않는다", again.every((l) => l.blockNumber >= SPAN), `${again.length}건`);
  ok("새 구간을 처음부터 읽는다", asked[0][0] === SPAN, `${asked[0][0]}부터`);
}

console.log("\n7) 한도는 GIWA 가 실제로 받는 폭이다");
{
  /* 2026-09-30 에 10만 → 1만으로 내려갔다. 다시 바뀌면 여기가 먼저 알려 준다 */
  ok("10,000 블록", SPAN === 10_000n, String(SPAN));
}

console.log("\n8) 중간에 실패해도 다 읽은 배치는 남는다 — 다음엔 그 뒤부터 묻는다 (2026-11-30)");
{
  clearLogCache();
  const head = SPAN * 12n - 1n; // 12덩이 = 배치 두 개(8 + 4)
  const blocks = [5n, SPAN * 9n + 5n];
  await getLogsCached("t:resume", 0n, head, (f, t) => {
    if (f >= SPAN * 8n) return Promise.reject(new Error("boom"));
    return fakeChain(blocks)(f, t);
  }).then(
    () => ok("실패를 던진다", false),
    () => ok("실패를 던진다", true),
  );
  const asked: Array<[bigint, bigint]> = [];
  const again = await getLogsCached("t:resume", 0n, head, (f, t) => {
    asked.push([f, t]);
    return fakeChain(blocks)(f, t);
  });
  ok("두 건 다 모인다", again.length === 2, `${again.length}건`);
  ok("첫 배치를 다시 묻지 않는다", asked[0][0] > SPAN * 7n, `${asked[0][0]}부터 · ${asked.length}덩이`);
}

console.log("\n9) 뒤처진 노드가 준 머리면 새로 묻지 않는다 (처음부터 다시 훑지 않는다)");
{
  clearLogCache();
  await getLogsCached("t:lag", 0n, SPAN * 2n, fakeChain([5n]));
  let asked = 0;
  const lagged = await getLogsCached("t:lag", 0n, SPAN * 2n - 3n, (f, t) => {
    asked++;
    return fakeChain([5n])(f, t);
  });
  ok("묻지 않는다", asked === 0, `${asked}회`);
  ok("들고 있던 것을 준다", lagged.length === 1);
}

console.log("\n10) 저장소가 있으면 재시작 뒤에도 이어 읽는다");
{
  clearLogCache();
  const disk = new Map<string, unknown>();
  setLogCacheStore({
    load: async (k) => (disk.get(k) as never) ?? null,
    save: async (k, e) => void disk.set(k, structuredClone(e)),
  });
  const head1 = SPAN * 3n;
  await getLogsCached("t:disk", 0n, head1, fakeChain([5n, SPAN + 5n]));
  await new Promise((r) => setTimeout(r, 0));
  ok("처음 읽은 것을 저장한다", disk.has("t:disk"));

  /* 재시작 — 메모리를 비우고 저장소를 다시 꽂는다 */
  clearLogCache();
  const asked: Array<[bigint, bigint]> = [];
  const after = await getLogsCached("t:disk", 0n, head1 + SPAN, (f, t) => {
    asked.push([f, t]);
    return fakeChain([5n, SPAN + 5n, head1 + 7n])(f, t);
  });
  ok("저장분 + 새 로그", after.length === 3, `${after.length}건`);
  ok("꼬리만 묻는다", asked.length <= 2 && asked[0][0] > SPAN * 2n, `${asked[0]?.[0]}부터 · ${asked.length}덩이`);
  setLogCacheStore(null);
}

console.log("\n11) 디스크 저장소는 bigint 를 그대로 되살린다");
{
  const {mkdtemp, rm} = await import("node:fs/promises");
  const {tmpdir} = await import("node:os");
  const {join} = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "naru-logs-"));
  process.env.NARU_LOG_CACHE_DIR = dir;
  const {fileLogCacheStore} = await import("../lib/server/logCacheStore.js");
  const entry = {from: 1n, head: 99n, logs: [{blockNumber: 7n, logIndex: 0, transactionHash: "0x1", args: {amount: 10n ** 20n, who: "0xab"}}]};
  await fileLogCacheStore.save("t:file", entry);
  const back = await fileLogCacheStore.load("t:file");
  const log = back?.logs[0] as {blockNumber: bigint; args: {amount: bigint; who: string}} | undefined;
  ok("머리 · 시작이 bigint", back?.from === 1n && back?.head === 99n);
  ok("로그 안 bigint 도 되살린다", log?.blockNumber === 7n && log?.args.amount === 10n ** 20n && log?.args.who === "0xab");
  ok("없는 열쇠는 null", (await fileLogCacheStore.load("t:none")) === null);

  /* 겹쳐 저장해도 파일이 안 깨진다 */
  await Promise.all([1n, 2n, 3n, 4n].map((h) => fileLogCacheStore.save("t:race", {from: 0n, head: h, logs: []})));
  ok("겹쳐 저장해도 읽힌다", (await fileLogCacheStore.load("t:race")) !== null);

  /* 깨진 파일은 null — 처음부터 다시 읽으면 된다 */
  const {readdir, writeFile} = await import("node:fs/promises");
  const raceFile = (await readdir(dir)).find((f) => f.endsWith("t_race.json"))!;
  await writeFile(join(dir, raceFile), "{not json");
  ok("깨진 파일은 null", (await fileLogCacheStore.load("t:race")) === null);

  /* 조회 조건(주소 · 스키마 · 어테스터)이 바뀌면 옛 파일을 안 읽는다 */
  const before = process.env.NEXT_PUBLIC_ESCROW_V2_ADDRESS;
  process.env.NEXT_PUBLIC_ESCROW_V2_ADDRESS = "0x000000000000000000000000000000000000dEaD";
  ok("설정이 바뀌면 옛 캐시를 안 읽는다", (await fileLogCacheStore.load("t:file")) === null);
  if (before === undefined) delete process.env.NEXT_PUBLIC_ESCROW_V2_ADDRESS;
  else process.env.NEXT_PUBLIC_ESCROW_V2_ADDRESS = before;
  ok("설정을 되돌리면 다시 읽는다", (await fileLogCacheStore.load("t:file")) !== null);
  await rm(dir, {recursive: true, force: true});
}

console.log(fail === 0 ? "\n전부 통과" : `\n실패 ${fail}건`);
process.exit(fail === 0 ? 0 : 1);
