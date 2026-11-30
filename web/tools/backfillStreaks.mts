/**
 * 못 나간 연속 출석 보너스(`daily_streak`)를 소급해 적립한다 — 2026-11-30.
 *
 * 체크인 직후 오늘 체크인을 체인에서 다시 읽다가 노드가 늦어 "안 했다" 로 읽혀, 연속을 채운 사람에게 보너스가 거의 안 나갔다
 * (`lib/core/mission.ts` `trustToday` 로 고쳤다). 고친 뒤에도 이미 끊긴 연속은 다음 체크인으로 되살아나지 않으니 여기서 준다.
 *
 * 후보는 익스플로러의 체크인 · 보너스 적립(`Accrued`) 날짜로 고른다 — 연속 L 일마다 floor(L/N) 번에서 그 연속 안에서
 * 받은 만큼 뺀다. **주기 전에 체인에서 다시 확인한다**(그날까지 N일 체크인 근거 · 그날 열쇠 비었나 · 1인 상한).
 * 근거 열쇠는 평소와 같은 `streak:<지갑>:<그날>` 이라 두 번 돌려도 체인이 한 번만 적립한다.
 *
 *   # 어테스터 키가 있는 곳(서버 앱 환경)에서. DRY 는 키 없이도 돈다
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 DRY=1 npx tsx tools/backfillStreaks.mts
 *
 * BRIDGE=20261117,20261128 — 우리 장애로 아무도 체크인할 수 없던 날을 "한 날" 로 친다(사용자 결정이 있을 때만).
 * PAUSE_MS(기본 6000) — 보낼 때 후보마다 쉰다. 라이브 앱과 공개 노드 쿼터를 나눠 쓴다.
 */
import {keccak256, pad, toHex, type Address} from "viem";
import {ESCROW_V2_ADDRESS} from "../lib/chain";
import {readChainCampaign, readUnitsClaimed, readWorkUsed} from "../lib/chain/onchain";
import {dailyKey, roomLeft, shiftDay, streakLength} from "../lib/core/mission";
import {payMission} from "../lib/server/missions";
import {dailyEvidence, streakKey, streakTermsFor} from "../lib/server/streak";

const CAMPAIGN = Number(process.env.CAMPAIGN ?? 1_000_025);
const DAILY_TERM = Number(process.env.DAILY_TERM ?? 0);
const DRY = !!process.env.DRY;
const BRIDGE = new Set((process.env.BRIDGE ?? "").split(",").filter(Boolean));
const EXPLORER = "https://sepolia-explorer.giwa.io/api";
const ACCRUED = keccak256(toHex("Accrued(uint256,uint256,address,uint256,bytes32)"));

type Days = Map<string, Set<string>>;

/** 이 캠페인의 체크인 · 보너스 적립을 지갑 → 한국 날짜 집합으로. 익스플로러는 topic 거르기가 안 돼 전부 받아 거른다 */
async function accruedDays(termIds: number[]): Promise<Days[]> {
  const camp = pad(toHex(CAMPAIGN), {size: 32});
  const seen = new Set<string>();
  const out = termIds.map((): Days => new Map());
  let from = 0;
  for (;;) {
    const url = `${EXPLORER}?module=logs&action=getLogs&address=${ESCROW_V2_ADDRESS}&fromBlock=${from}&toBlock=latest&topic0=${ACCRUED}`;
    const rows: {topics: string[]; timeStamp: string; blockNumber: string; transactionHash: string; logIndex: string}[] =
      (await (await fetch(url)).json()).result ?? [];
    for (const l of rows) {
      const k = l.transactionHash + l.logIndex;
      const slot = termIds.indexOf(parseInt(l.topics[2], 16));
      if (seen.has(k) || l.topics[1] !== camp || slot < 0) continue;
      seen.add(k);
      const who = `0x${l.topics[3].slice(26)}`;
      const m = out[slot];
      (m.get(who) ?? m.set(who, new Set()).get(who)!).add(dailyKey(parseInt(l.timeStamp, 16) * 1000));
    }
    if (rows.length < 1000) return out;
    const next = parseInt(rows[rows.length - 1].blockNumber, 16);
    if (next === from) throw new Error("익스플로러 한 블록에 1000건 넘게 있다 — 나눠 받는 법을 바꿔야 한다");
    from = next;
  }
}

/**
 * 연속마다 못 받은 보너스 날짜. 연속 L 일이면 floor(L/n) 번이 몫이고, 그 연속 안에서 이미 받은 만큼 뺀다
 * (늦게라도 받은 사람 — 10일째에 받았으면 7일째 몫은 그것이다). 날짜는 n · 2n …째(체크인 없는 날이면 다음 체크인 날). 오늘은 고친 서버가 준다
 */
function owedDays(days: Set<string>, bonuses: Set<string>, n: number, today: string): string[] {
  const has = (d: string) => days.has(d) || BRIDGE.has(d);
  const out: string[] = [];
  const starts = new Set<string>();
  for (const day of [...days].sort()) {
    /* 연속의 첫날 — 이어 붙인 날을 지나 거꾸로 가고, 앞머리의 이어 붙인 날은 뺀다(그 전날 안 온 사람에게 장애일을 얹지 않는다) */
    let start = day;
    while (has(shiftDay(start, -1))) start = shiftDay(start, -1);
    while (!days.has(start)) start = shiftDay(start, 1);
    if (start >= today || starts.has(start)) continue;
    starts.add(start);
    const run: string[] = [];
    for (let d = start; has(d) && d < today; d = shiftDay(d, 1)) run.push(d);
    const got = run.filter((d) => bonuses.has(d)).length;
    /* k 번째 몫은 k·n 째 날 — 그날이 이어 붙인 날(체크인 없음)이면 그 뒤 첫 체크인 날로 민다 */
    const owed = Math.max(0, Math.floor(run.length / n) - got);
    for (let k = 1, i = n - 1; k <= owed && i < run.length; i++) {
      if (i < k * n - 1 || !days.has(run[i]) || bonuses.has(run[i])) continue;
      out.push(run[i]);
      k++;
    }
  }
  return out;
}

const chain = await readChainCampaign(CAMPAIGN);
if (!chain) throw new Error(`#${CAMPAIGN} 를 못 읽었다`);
const [term] = await streakTermsFor(chain, DAILY_TERM);
if (!term) throw new Error(`#${CAMPAIGN} 에 체크인 ${DAILY_TERM} 을 기준으로 한 연속 보너스가 없다`);
const today = dailyKey(Date.now());
/** 공개 노드가 몰리면 읽기가 가끔 실패한다 — 세 번까지 다시 묻고, 그래도 안 되면 멈춘다(모르는 채 주지 않는다) */
async function retry<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (err) {
      if (i >= 3) throw err;
      await new Promise((r) => setTimeout(r, 1_500 * (i + 1)));
    }
  }
}
const used = (key: string) => retry(() => readWorkUsed(chain.id, keccak256(toHex(key))));
const [checkins, bonuses] = await accruedDays([DAILY_TERM, term.termId]);
console.log(`#${CAMPAIGN} 체크인 지갑 ${checkins.size} · 보너스 항목 ${term.termId} (${term.days}일) · 오늘 ${today}${BRIDGE.size ? ` · 이어 붙인 날 ${[...BRIDGE]}` : ""}`);

/*
 * 공개 노드 쿼터(24초 162건)는 이 서버 IP 를 같이 쓰는 라이브 앱과 나눈다 — 위의 캠페인 · 메타 읽기가 쿼터를 다 쓰고
 * 첫 전송이 `over rate limit` 으로 떨어졌다(2026-11-30). 후보마다 쉬고, 첫 전송 전엔 더 쉰다
 */
const PAUSE_MS = Number(process.env.PAUSE_MS ?? 6_000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (!DRY) await sleep(PAUSE_MS * 5);

let paid = 0;
let due = 0;
for (const [who, days] of checkins) {
  for (const day of owedDays(days, bonuses.get(who) ?? new Set(), term.days, today)) {
    if (!DRY) await sleep(PAUSE_MS);
    /* 익스플로러 날짜를 믿지 않는다 — 그날까지 n 일 체크인을 체인 근거로 다시 확인하고, 그날 열쇠가 비었는지 본다 */
    const checked = (d: string) => (BRIDGE.has(d) ? Promise.resolve(true) : used(dailyEvidence(who, d)));
    if ((await streakLength(day, checked, term.days)) < term.days || (await used(streakKey(who, day)))) {
      console.log(`  ${who} ${day} 체인 근거와 안 맞음 — 건너뜀`);
      continue;
    }
    /* 못 읽으면 null 이 온다 — 던져서 다시 묻고, 끝내 못 읽으면 멈춘다 */
    const claimed = await retry(async () => {
      const n = await readUnitsClaimed(chain.id, term.termId, who as Address);
      if (n === null) throw new Error(`${who} 상한을 못 읽었다 — 멈춘다`);
      return n;
    });
    if (roomLeft(chain.terms[term.termId].maxUnits, claimed) === 0) {
      console.log(`  ${who} ${day} 상한 다 참 — 건너뜀`);
      continue;
    }
    due++;
    if (DRY) {
      console.log(`  줄 차례 ${who} ${day}`);
      continue;
    }
    const r = await payMission({chain, termId: term.termId, recipient: who as Address, mission: term.mission, evidence: streakKey(who, day)});
    paid++;
    console.log(`  적립 ${who} ${day} · tx ${r.payTx ?? ""}`);
  }
}
console.log(DRY ? `줄 차례 ${due}건 (DRY — 안 보냈다)` : `적립 ${paid}/${due}건`);
