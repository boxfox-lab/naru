/**
 * Flizy 3일 리포트로 「Flizy 가입 + 첫 결제·스왑」 미션(manual, 항목 4)을 승인 · 지급한다. 캠페인 #1000030.
 *
 * 입력: Flizy 리포트 CSV (`username,txhash` — 헤더 있어도 됨). 제출 목록은 라이브 서버에서 읽는다(공개 API, 200건씩 `offset` 으로 끝까지).
 * 기본은 DRY — 누구에게 얼마를 줄지 찍기만 하고 계획의 지문(`PLAN_HASH`)을 낸다. 실지급(`EXEC=1`)은 사람이 대조한 그 지문과 인원 상한(`MAX_PAYEES`)을
 * 받아야 하고, 지급 직전에 다시 계산한 계획의 지문이 다르면 한 건도 보내지 않고 멈춘다. `POST /api/mission/grant`(프로젝트 지갑 로그인, 어테스터가 가스).
 * 계획 정하는 규칙은 `tools/partner/approvePlan.mts`(순수 함수 · `test/approvePlan.mts`).
 *
 *   cd web && export NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA
 *   CAMPAIGN=1000030 TERM=4 REPORT=~/flizy-report-12-31.csv npx tsx tools/approveFlizy.mts          # DRY — 맨 끝 표를 리포트 · 제출과 사람이 대조하고, 끝의 PLAN_HASH 를 적는다
 *   eval "$(../script/env-keychain.sh project)"                                                       # EXEC 때만 필요
 *   EXEC=1 PLAN_HASH=<DRY 가 낸 지문> MAX_PAYEES=<표의 인원 이상, 넉넉하지 않게> CAMPAIGN=1000030 TERM=4 REPORT=... npx tsx tools/approveFlizy.mts
 *   FIRST_RUN=1 ...                                                                                   # 지급 기록 파일이 아직 없을 때 첫 회차만
 *
 * 규칙(리포트가 우선):
 *  - 제출의 note(= Flizy 사용자 이름, 앞의 @ · 대소문자 무시)가 리포트에 있고 그 행에 tx 가 있는 것만 지급한다.
 *    이름은 `[a-z0-9_.-]` 1~32자, tx 는 `0x` + 16진 64자여야 한다 — 아니면 건너뛴다(`invalid_name` · `report_bad_tx`)
 *  - 같은 지갑은 가장 먼저 낸 제출 한 건만 본다. 이미 이 항목을 받은 지갑(체인 `unitsAccrued` · 지급 기록)은 빼고 이름도 선점하지 못한다
 *  - 한 사용자 이름은 한 번만. 같은 이름을 낸 지갑이 둘이면 먼저 낸 쪽만 (지급 근거 열쇠가 지갑마다라 지갑이 다르면 체인이 둘째를 안 막는다 — 이 도구가 막는다)
 *  - 미션 공개 시각 전에 낸 제출 · 이미 지급된 제출(status = paid)은 건너뛴다
 *  - 제출 목록은 끝까지 읽었다고 증명되어야 한다(쪽마다 `offset`, 끝나고 첫 쪽을 다시 읽어 새 제출이 없는지). 증명하지 못하면 멈춘다
 *  - 지급 기록(`PAID_FILE`)은 지급 직전에 `reserve`, 성공 뒤에 `paid` 를 쓴다. 예약만 남은 이름이 있으면(중간에 죽었을 수 있다) 사람이 확인할 때까지 멈춘다.
 *    모양이 틀린 줄이 있어도 멈춘다
 *  - 서버가 「시스템 전체」 거절(`forbidden` · `disabled` · `campaign_closed` · `budget_exhausted` · `not_open` · HTTP 401/403 …)을 주면 그 예약을 거두고 거기서 멈춘다(나머지를 더 돌지 않는다).
 *    지급됐는지 모르는 응답(시간 초과 · 읽지 못한 응답 · `failed`)은 예약을 남기고 멈춘다
 *
 * ⚠️ 이름과 지갑을 묶어 주는 근거는 없다 — 제출한 사람이 그 Flizy 계정의 주인인지는 리포트(Flizy 가 확인한 이름 · tx)에 맡긴다.
 *    남의 이름을 적어 먼저 제출한 지갑이 보상을 받을 수 있다(받아들인 한계, MISSIONS.md). 그래서 지급 전에 표를 사람이 대조한다.
 */
import {appendFileSync, existsSync, readFileSync} from "node:fs";
import {privateKeyToAccount} from "viem/accounts";
import {readUnitsClaimed} from "../lib/chain/onchain";
import {loginMessage} from "../lib/identity/signedMessages";
import {FLIZY, kstAt} from "./partner/configs.mjs";
import {LIST_LIMIT, buildPlan, execGate, parseLedger, parseReport, planHash, readAllSubmissions, type PlanItem, type Skip, type Submission} from "./partner/approvePlan.mjs";

const SITE = process.env.SITE || "https://narupay.com";
const PROJECT_WALLET = "0x27369b9F11645107A656681B0e2Af0031541Cd7d";
const CAMPAIGN = Number(process.env.CAMPAIGN);
const TERM = Number(process.env.TERM);
const REPORT = process.env.REPORT ?? "";
const EXEC = process.env.EXEC === "1";
const PLAN_HASH = (process.env.PLAN_HASH ?? "").trim().toLowerCase();
const MAX_PAYEES_RAW = process.env.MAX_PAYEES ?? "";
const MAX_PAYEES = /^[1-9]\d{0,3}$/.test(MAX_PAYEES_RAW) ? Number(MAX_PAYEES_RAW) : null;

const stop = (msg: string): never => {
  console.error(`\n⛔ ${msg}`);
  process.exit(1);
};

if (!Number.isSafeInteger(CAMPAIGN) || !Number.isSafeInteger(TERM) || !REPORT) stop("CAMPAIGN · TERM · REPORT 가 필요하다");
const HOME = process.env.HOME;
if (!HOME) stop("HOME 이 없다 — 지급 기록 파일 위치를 정할 수 없다");
const PAID_FILE = process.env.PAID_FILE ?? `${HOME}/.naru-flizy-paid.txt`;
if (!existsSync(PAID_FILE) && process.env.FIRST_RUN !== "1") stop(`지급 기록 파일이 없다: ${PAID_FILE}\n  첫 회차면 FIRST_RUN=1 로 다시. 아니면 파일이 있는 맥에서 돌리거나 PAID_FILE 로 가리킨다 — 잃은 채 돌리면 이미 지급한 이름을 거르지 못한다`);

if (EXEC && !/^[0-9a-f]{64}$/.test(PLAN_HASH)) stop("EXEC=1 에는 PLAN_HASH=<DRY 가 낸 64자 지문> 이 필요하다 — DRY 로 먼저 돌려 표를 대조하고 그 지문을 적는다");
if (EXEC && MAX_PAYEES === null) stop("EXEC=1 에는 MAX_PAYEES=<지급 인원 상한(1 이상의 정수)> 이 필요하다 — DRY 표의 인원이다");

/* ─── 실지급은 프로젝트 지갑 키로만 — 시작에서 확인한다 ─── */
const account = EXEC ? privateKeyToAccount((process.env.PRIVATE_KEY ?? stop('EXEC=1 에는 PRIVATE_KEY 가 필요하다 — eval "$(../script/env-keychain.sh project)"')) as `0x${string}`) : null;
if (account && account.address.toLowerCase() !== PROJECT_WALLET.toLowerCase()) stop(`프로젝트 지갑 키가 아니다: ${account.address}`);

const ledgerText = existsSync(PAID_FILE) ? readFileSync(PAID_FILE, "utf8") : "";
const ledger = (() => {
  try {
    return parseLedger(ledgerText);
  } catch (e) {
    return stop(`${e instanceof Error ? e.message : e}\n  ${PAID_FILE} 를 사람이 고친 뒤 다시 — 읽다 만 채로는 이미 지급한 이름을 거르지 못한다`);
  }
})();

if (ledger.pending.length > 0) {
  console.error("\n⛔ 예약만 있고 확정이 없는 이름 — 지급 도중 멈췄을 수 있다. 사람이 확인한다:");
  for (const p of ledger.pending) console.error(`   ${p.name}  ${p.wallet}`);
  stop(`그 지갑이 이 항목을 받았는지 체인에서 확인한 뒤 ${PAID_FILE} 에서 해당 줄을 \`paid <이름> <지갑>\`(받았다) 또는 \`release <이름> <지갑>\`(안 받았다)으로 정리한다`);
}

/* ─── 읽기: 리포트 · 제출 · 체인 ─── */
const report = parseReport(readFileSync(REPORT, "utf8"));

const fetchPage = async (offset: number): Promise<unknown[] | null> => {
  const r = await fetch(`${SITE}/api/mission/submissions?campaign=${CAMPAIGN}&term=${TERM}${offset > 0 ? `&offset=${offset}` : ""}`, {signal: AbortSignal.timeout(15_000)});
  const body = (await r.json().catch(() => null)) as {items?: unknown[]} | null;
  return r.ok && Array.isArray(body?.items) ? body!.items! : null;
};
const all = await readAllSubmissions(fetchPage);
if (!all.ok) stop(`제출 목록을 끝까지 읽었다고 확인하지 못했다: ${all.reason}\n  일부가 빠진 채 지급하면 먼저 낸 사람을 건너뛸 수 있어 멈춘다`);
const items: Submission[] = all.ok ? all.items : [];

const opensAt = kstAt(FLIZY.opensKst);
const claimed = new Map<string, number>();
const wallets = [...new Set(items.filter((s) => (s.status ?? "pending") === "pending" && s.createdAt >= opensAt).map((s) => s.address.toLowerCase()))];
for (const w of wallets) {
  const n = await readUnitsClaimed(CAMPAIGN, TERM, w as `0x${string}`);
  if (n === null) stop(`체인에서 ${w} 가 받은 건수를 못 읽었다 — NEXT_PUBLIC_ESCROW_ADDRESS 가 있나, RPC 가 막히진 않았나. 모른 채로는 계획을 세우지 않는다`);
  claimed.set(w, n!);
}

const {plan, skipped, reportIssues} = buildPlan({submissions: items, report, opensAt, ledger, claimed});
const hash = planHash(CAMPAIGN, TERM, plan);

/* ─── 출력 ─── */
const kst = (s: number) => new Date(s * 1000 + 9 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
const WHY: Record<Skip["kind"], string> = {
  before_open: "공개 전에 낸 제출",
  wallet_already_claimed: "이 항목을 이미 받은 지갑",
  wallet_later_submission: "같은 지갑의 뒤 제출(가장 먼저 낸 한 건만 본다)",
  no_name: "note 에 사용자 이름이 없다",
  invalid_name: "note 의 사용자 이름 모양이 틀렸다(영문 소문자 · 숫자 · _ . - 1~32자)",
  not_in_report: "리포트에 없다",
  report_no_tx: "리포트 행에 tx 가 비었다",
  report_bad_tx: "리포트 행의 tx 모양이 틀렸다(0x + 16진 64자)",
  name_paid: "이미 지급한 이름",
  name_taken: "앞선 지갑이 받는다(같은 이름)",
};
const rep = (kind: Skip["kind"]) => skipped.filter((s) => s.kind === kind);
console.log(`제출 ${items.length}건 (${all.ok ? all.pages : 0}쪽 · 쪽당 ${LIST_LIMIT}) · 리포트 ${report.length}행 · 공개 ${kst(opensAt)} KST · 지급 기록 ${PAID_FILE}`);
const before = rep("before_open");
if (before.length > 0) {
  console.log(`\n공개 전에 낸 제출 ${before.length}건 — 건너뜀:`);
  for (const s of before) console.log(`  ${s.address} @${s.name || "-"} ${kst(s.createdAt)} KST`);
}
for (const kind of Object.keys(WHY) as Skip["kind"][]) {
  if (kind === "before_open") continue;
  for (const s of rep(kind)) console.log(`${WHY[kind]} · ${s.address} @${s.name || "-"} (제출 ${kst(s.createdAt)})`);
}
for (const x of reportIssues) console.log(`리포트 행을 못 쓴다 · ${x.kind === "invalid_name" ? "이름 모양" : "tx 모양"} · @${x.username} ${x.tx || "-"}`);
console.log(`\n지급 대상 ${plan.length}명`);

const table = () => {
  console.log("\n── 지급 전 사람이 대조할 것 (이름 · 지갑 · 제출 시각 KST · 리포트의 tx · 건수) ──");
  console.log(["이름", "지갑", "제출 시각", "리포트 tx", "건수"].join("\t"));
  for (const p of plan) console.log([`@${p.username}`, p.address, kst(p.createdAt), p.tx, p.units].join("\t"));
  console.log("대조: ① 리포트의 이름이 그 사람의 Flizy 계정인지 ② 지갑이 그 사람 것인지(제출 목록 · 대화) ③ tx 가 첫 결제 · 스왑인지. 이름과 지갑을 묶는 근거는 이 도구에 없다.");
};

if (!EXEC) {
  table();
  console.log(`\n계획 지문  PLAN_HASH=${hash}  (${plan.length}명)`);
  if (MAX_PAYEES !== null && plan.length > MAX_PAYEES) console.log(`⚠️ MAX_PAYEES=${MAX_PAYEES} 보다 많다(${plan.length}명) — EXEC 는 멈춘다`);
  console.log(`\nDRY — 지급하려면 위 표를 대조한 뒤: EXEC=1 PLAN_HASH=${hash} MAX_PAYEES=${plan.length} (나머지 환경 변수는 그대로)`);
  process.exit(0);
}

/* ─── 지급 ─── */
table();
console.log(`\n계획 지문  ${hash}  (${plan.length}명 · 상한 ${MAX_PAYEES})`);
const gate = execGate(CAMPAIGN, TERM, plan, {expectedHash: PLAN_HASH, maxPayees: MAX_PAYEES!});
if (gate) stop(`${gate}\n  한 건도 보내지 않고 멈춘다. DRY 를 다시 돌려 표를 새로 대조한다 — 사이에 제출 · 리포트 · 체인 · 지급 기록이 바뀌었을 수 있다`);
if (plan.length === 0) {
  console.log("지급할 사람이 없다");
  process.exit(0);
}
let cookie = "";
const keep = (res: Response) => {
  const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c] as const));
  for (const c of res.headers.getSetCookie?.() ?? []) jar.set(c.split("=")[0], c.split(";")[0]);
  cookie = [...jar.values()].join("; ");
};
const n = await fetch(`${SITE}/api/session/nonce`, {signal: AbortSignal.timeout(15_000)});
keep(n);
const {nonce} = (await n.json()) as {nonce: string};
const signature = await account!.signMessage({message: loginMessage(nonce)});
const l = await fetch(`${SITE}/api/session`, {method: "POST", headers: {"content-type": "application/json", cookie}, body: JSON.stringify({address: account!.address, signature, nonce}), signal: AbortSignal.timeout(15_000)});
keep(l);
if (!l.ok) stop(`로그인 실패 ${l.status}`);

const note = (kind: "reserve" | "paid" | "release", p: PlanItem, extra = "") => appendFileSync(PAID_FILE, `${kind} ${p.username} ${p.address.toLowerCase()}${extra ? ` ${extra}` : ""}\n`);
/** 서버가 지급을 시도하기 전에 거절한 응답 — 돈이 안 나갔다고 확신할 수 있는 것 */
const NOT_ATTEMPTED = new Set(["disabled", "forbidden", "no_brief", "wrong_template", "invalid", "not_joined", "unavailable", "campaign_closed", "budget_exhausted", "not_open", "mission_closed"]);
/** 그중 한 사람이 아니라 시스템 전체(권한 · 설정 · 캠페인 · 예산 · 시각)에 걸린 것 — 다음 사람도 같은 답을 받는다. 첫 번에 멈춘다 */
const SYSTEM_WIDE = new Set(["disabled", "forbidden", "no_brief", "wrong_template", "unavailable", "campaign_closed", "budget_exhausted", "not_open", "mission_closed"]);
/** 지급 요청 하나의 시간 제한 — 넘기면 지급됐는지 모른다(예약을 남기고 멈춘다) */
const GRANT_TIMEOUT_MS = 90_000;

for (const [index, p] of plan.entries()) {
  note("reserve", p);
  let http: number | null = null;
  let body: {status?: string; code?: string} | null = null;
  try {
    const g = await fetch(`${SITE}/api/mission/grant`, {
      method: "POST",
      headers: {"content-type": "application/json", cookie},
      body: JSON.stringify({campaignId: CAMPAIGN, termId: TERM, to: p.address, ref: `flizy:${p.username}`}),
      signal: AbortSignal.timeout(GRANT_TIMEOUT_MS),
    });
    http = g.status;
    body = (await g.json().catch(() => null)) as {status?: string; code?: string} | null;
  } catch (e) {
    console.error(`❓ @${p.username} ${p.address} 응답을 못 읽었다(시간 초과 포함) — 지급됐는지 모른다: ${e instanceof Error ? e.message : e}`);
  }
  if (body?.status === "paid") {
    note("paid", p);
    console.log(`✅ @${p.username} ${p.address} ${JSON.stringify(body)}`);
  } else if (body?.code === "unit_cap_reached" || body?.code === "work_used") {
    /* 이 지갑은 이미 받았다 — 지급 완료로 친다 */
    note("paid", p, `already:${body.code}`);
    console.log(`☑️ @${p.username} ${p.address} 이미 받음 ${JSON.stringify(body)}`);
  } else if (http === 401 || http === 403 || (body?.status && SYSTEM_WIDE.has(body.status))) {
    /* 시스템 전체 거절 — 이 예약만 거두고 거기서 멈춘다. 나머지에게 같은 요청을 되풀이하지 않는다 */
    note("release", p);
    console.error(`❌ @${p.username} ${p.address} 지급 안 나감 · HTTP ${http} ${JSON.stringify(body)}`);
    stop(`시스템 전체에 걸린 거절이다(HTTP ${http} · ${body?.status ?? "-"}) — 여기서 멈춘다. 이 사람의 예약은 거뒀고 남은 ${plan.length - index - 1}명은 시도하지 않았다. 원인(로그인 · 권한 · 캠페인 · 예산 · 시작 시각)을 고친 뒤 DRY 부터 다시`);
  } else if (body?.status && NOT_ATTEMPTED.has(body.status)) {
    note("release", p);
    console.log(`❌ @${p.username} ${p.address} 지급 안 나감 ${JSON.stringify(body)}`);
  } else {
    /* `failed` · 읽지 못한 응답 · 시간 초과 — 체인에 나갔는지 모른다. 예약을 남기고 멈춘다(다음 실행이 사람에게 확인을 요구한다) */
    stop(`@${p.username} ${p.address} 결과를 알 수 없다 (HTTP ${http}) ${JSON.stringify(body)} — 예약을 남기고 멈춘다. 체인에서 확인한 뒤 ${PAID_FILE} 를 정리한다`);
  }
}
