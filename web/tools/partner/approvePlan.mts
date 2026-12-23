/**
 * Flizy 리포트 승인 — 「누구에게 지급하나」를 정하는 순수 함수(`tools/approveFlizy.mts` 가 부른다).
 * 네트워크 · 파일을 건드리지 않는다(제출 목록을 이어 읽는 `readAllSubmissions` 는 쪽을 읽는 함수를 받아서 돈다). 입력(제출 목록 ·
 * 리포트 · 지급 기록 · 체인에서 읽은 받은 건수)만 보고 계획을 낸다.
 * 시험: `test/approvePlan.mts`.
 */
import {createHash} from "node:crypto";

/** 색인 서버 `GET /v1/submissions` 가 한 번에 주는 건수(`backend` `LIST_LIMIT`). 더 오래된 제출은 `offset` 으로 이어 읽는다 */
export const LIST_LIMIT = 200;
/** Flizy 사용자 이름으로 받는 모양 — 정규화(앞의 @ · 공백 · 대소문자) 뒤에 본다. 지급 기록 줄이 공백으로 나뉘므로 공백은 못 들어간다 */
export const NAME_RE = /^[a-z0-9_.-]{1,32}$/;
export const TX_RE = /^0x[0-9a-f]{64}$/i;
export const WALLET_RE = /^0x[0-9a-fA-F]{40}$/;
/** 지급 한 번 = 이 항목 1건 */
export const UNITS_PER_GRANT = 1;

export interface Submission {
  id: string;
  address: string;
  url: string;
  /** Flizy 사용자 이름 */
  note: string;
  /** unix 초 */
  createdAt: number;
  status?: "pending" | "paid" | "rejected";
}

export interface ReportRow {
  username: string;
  tx: string;
}

export interface Ledger {
  /** 지급이 끝난 이름 */
  paidNames: Set<string>;
  /** 지급이 끝난 지갑(소문자) */
  paidWallets: Set<string>;
  /** 예약만 있고 확정도 해제도 없는 줄 — 지급됐는지 사람이 확인해야 한다 */
  pending: {name: string; wallet: string}[];
}

export type SkipKind =
  | "before_open"
  | "wallet_already_claimed"
  | "wallet_later_submission"
  | "no_name"
  | "invalid_name"
  | "not_in_report"
  | "report_no_tx"
  | "report_bad_tx"
  | "name_paid"
  | "name_taken";

export interface Skip {
  kind: SkipKind;
  id: string;
  address: string;
  name: string;
  createdAt: number;
}

export interface PlanItem {
  id: string;
  address: string;
  username: string;
  /** 리포트의 tx(소문자) */
  tx: string;
  createdAt: number;
  /** 이 지급으로 받는 건수 */
  units: number;
}

/** 리포트에서 못 쓰는 행 — 제출과 짝을 짓지 않는다 */
export interface ReportIssue {
  kind: "invalid_name" | "bad_tx";
  /** 정규화한 이름(모양이 틀렸을 수 있다) */
  username: string;
  tx: string;
}

export interface Plan {
  plan: PlanItem[];
  skipped: Skip[];
  reportIssues: ReportIssue[];
}

/** Flizy 사용자 이름 — 앞의 @ · 공백 · 대소문자는 같은 이름으로 본다 */
export const normName = (u: string) => u.trim().replace(/^@/, "").trim().toLowerCase();

/** CSV 한 줄을 칸으로 — 큰따옴표로 감싼 칸(안의 `""` 는 `"`)을 푼다. 칸 앞뒤 공백은 뗀다 */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') cur += ch;
      else if (line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

/** 리포트 CSV(`username,txhash`) — 헤더 · 빈 줄은 건너뛴다. tx 가 비어도 행은 남긴다(계획에서 뺀다). 큰따옴표 칸 · BOM 을 푼다 */
export function parseReport(text: string): ReportRow[] {
  const rows: ReportRow[] = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [u = "", tx = ""] = splitCsvLine(line);
    if (!u || /^username$/i.test(u)) continue;
    rows.push({username: normName(u), tx});
  }
  return rows;
}

function badLine(i: number, raw: string, why: string): never {
  throw new Error(`지급 기록 ${i + 1}번째 줄이 틀렸다(${why}): ${JSON.stringify(raw.slice(0, 120))}`);
}

/**
 * 지급 기록 파일. 한 줄에 하나:
 *   `reserve <이름> <지갑>` 지급을 부르기 직전  ·  `paid <이름> <지갑> [already:<코드>]` 지급이 끝남  ·  `release <이름> <지갑>` 지급이 안 나간 것이 확실해 예약을 거둠
 * 예약만 남은 이름은 중간에 죽었을 수 있어 사람이 확인한다.
 *
 * ⚠️ 모양이 틀린 줄(알 수 없는 종류 · 이름 모양 · 지갑 모양 · 칸 수)은 건너뛰지 않고 던진다 — 틀린 줄을 읽다 말면 이미 지급한 이름을 못 거른다.
 */
export function parseLedger(text: string): Ledger {
  const paidNames = new Set<string>();
  const paidWallets = new Set<string>();
  const open = new Map<string, {name: string; wallet: string}>();
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const [kind, name, wallet, memo, ...more] = line.split(/\s+/);
    if (kind !== "reserve" && kind !== "release" && kind !== "paid") return badLine(i, raw, "종류는 reserve · paid · release");
    if (!name || !NAME_RE.test(name)) return badLine(i, raw, "이름 모양");
    if (!wallet || !WALLET_RE.test(wallet)) return badLine(i, raw, "지갑 모양");
    if (more.length > 0 || (kind !== "paid" && memo !== undefined) || (memo !== undefined && !/^already:[a-z_]+$/.test(memo))) return badLine(i, raw, "칸 수 · 메모 모양");
    const key = `${name}|${wallet.toLowerCase()}`;
    if (kind === "reserve") open.set(key, {name, wallet: wallet.toLowerCase()});
    else if (kind === "release") open.delete(key);
    else {
      open.delete(key);
      paidNames.add(name);
      paidWallets.add(wallet.toLowerCase());
    }
  }
  return {paidNames, paidWallets, pending: [...open.values()]};
}

export interface PlanInput {
  submissions: Submission[];
  report: ReportRow[];
  /** 미션 공개 시각(unix 초). 이보다 먼저 낸 제출은 건너뛴다 */
  opensAt: number;
  ledger: Ledger;
  /** 체인에서 읽은 이 항목의 지갑별 받은 건수(소문자 주소). 키가 없으면 0 으로 본다 */
  claimed: Map<string, number>;
}

export function buildPlan(input: PlanInput): Plan {
  const skipped: Skip[] = [];
  const skip = (kind: SkipKind, s: Submission, name = "") => skipped.push({kind, id: s.id, address: s.address, name, createdAt: s.createdAt});

  /* 리포트: 이름 → tx. 이름 · tx 모양이 틀린 행과 tx 가 빈 행은 받은 것으로 치지 않는다 */
  const report = new Map<string, string>();
  const noTx = new Set<string>();
  const badTx = new Set<string>();
  const reportIssues: ReportIssue[] = [];
  for (const r of input.report) {
    if (!NAME_RE.test(r.username)) {
      reportIssues.push({kind: "invalid_name", username: r.username, tx: r.tx});
      continue;
    }
    if (!r.tx) noTx.add(r.username);
    else if (!TX_RE.test(r.tx)) {
      badTx.add(r.username);
      reportIssues.push({kind: "bad_tx", username: r.username, tx: r.tx});
    } else report.set(r.username, r.tx.toLowerCase());
  }

  /* 이미 지급된 제출의 이름도 「받은 이름」이다(색인 서버가 체인 적립으로 가른 paid) */
  const taken = new Set(input.ledger.paidNames);
  for (const s of input.submissions) if (s.status === "paid" && normName(s.note)) taken.add(normName(s.note));

  const wallet = (a: string) => a.toLowerCase();
  const alreadyClaimed = (a: string) => (input.claimed.get(wallet(a)) ?? 0) > 0 || input.ledger.paidWallets.has(wallet(a));

  const pending = input.submissions
    .filter((s) => (s.status ?? "pending") === "pending")
    .sort((a, b) => a.createdAt - b.createdAt || Number(a.id) - Number(b.id));

  const seenWallet = new Set<string>();
  const plan: PlanItem[] = [];
  for (const s of pending) {
    /* 공개 전에 낸 제출 */
    if (s.createdAt < input.opensAt) {
      skip("before_open", s, normName(s.note));
      continue;
    }
    /* 이미 받은 지갑 — 계획에서 빼고, 그 지갑의 제출은 이름을 선점하지도 못한다 */
    if (alreadyClaimed(s.address)) {
      skip("wallet_already_claimed", s, normName(s.note));
      continue;
    }
    /* 같은 지갑은 가장 먼저 낸 제출 한 건만 본다 */
    if (seenWallet.has(wallet(s.address))) {
      skip("wallet_later_submission", s, normName(s.note));
      continue;
    }
    seenWallet.add(wallet(s.address));

    const name = normName(s.note);
    if (!name) {
      skip("no_name", s);
      continue;
    }
    if (!NAME_RE.test(name)) {
      skip("invalid_name", s, name);
      continue;
    }
    if (taken.has(name)) {
      skip(plan.some((p) => p.username === name) ? "name_taken" : "name_paid", s, name);
      continue;
    }
    const tx = report.get(name);
    if (!tx) {
      skip(badTx.has(name) ? "report_bad_tx" : noTx.has(name) ? "report_no_tx" : "not_in_report", s, name);
      continue;
    }
    taken.add(name);
    plan.push({id: s.id, address: s.address, username: name, tx, createdAt: s.createdAt, units: UNITS_PER_GRANT});
  }
  return {plan, skipped, reportIssues};
}

/**
 * 계획의 지문 — 사람이 대조한 표(DRY)와 지급 직전에 다시 계산한 계획이 같은 것인지 본다.
 * 캠페인 · 항목 번호와 순서대로의 (이름 · 지갑 · tx · 건수) 를 해시한다. 행 하나 · 순서 · 번호가 달라도 달라진다.
 */
export function planHash(campaign: number, term: number, plan: PlanItem[]): string {
  const rows = plan.map((p) => [p.username, p.address.toLowerCase(), p.tx.toLowerCase(), String(p.units)].join("\t"));
  return createHash("sha256")
    .update([`naru-flizy-plan/v1 ${campaign} ${term}`, ...rows].join("\n"))
    .digest("hex");
}

/**
 * 실지급 문턱 — 사람이 대조한 계획(`expectedHash`)과 지금 계산한 계획이 같고 인원이 상한 안인지 본다.
 * 통과하면 null, 아니면 멈출 이유(한 건도 보내지 않는다).
 */
export function execGate(campaign: number, term: number, plan: PlanItem[], o: {expectedHash: string; maxPayees: number}): string | null {
  if (plan.length > o.maxPayees) return `지급 대상 ${plan.length}명이 MAX_PAYEES=${o.maxPayees} 를 넘는다`;
  const now = planHash(campaign, term, plan);
  if (now !== o.expectedHash.trim().toLowerCase()) return `지금 계산한 계획의 지문이 사람이 대조한 것과 다르다\n  지금   ${now}\n  받은   ${o.expectedHash}`;
  return null;
}

const isSubmission = (x: unknown): x is Submission => {
  const s = x as Partial<Submission> | null;
  return !!s && typeof s.id === "string" && s.id !== "" && typeof s.address === "string" && WALLET_RE.test(s.address) && typeof s.note === "string" && typeof s.createdAt === "number" && Number.isFinite(s.createdAt);
};

export type ReadAll = {ok: true; items: Submission[]; pages: number} | {ok: false; reason: string};

/**
 * 제출 목록을 처음부터 끝까지 읽는다. 색인 서버는 최근 순으로 `LIST_LIMIT` 건씩만 주므로 `offset` 으로 이어 읽는다.
 * `fetchPage(offset)` 은 그 쪽의 제출을 돌려주고, 못 읽으면 null.
 *
 * 「다 읽었다」를 증명하지 못하면 `ok:false` 다 — 호출자는 지급하지 않고 멈춘다:
 *  - 한 쪽이라도 못 읽었거나 모양이 틀렸다 · 쪽이 한도보다 크다(서버 한도가 바뀌었다)
 *  - 한도만큼 찬 쪽이 이미 본 제출뿐이다 — offset 이 먹지 않는 옛 색인 서버거나 읽는 동안 한 쪽만큼 새 제출이 들어왔다
 *  - 다 읽은 뒤 첫 쪽을 다시 읽었더니 못 본 제출이 있다(읽는 동안 새 제출이 들어왔다) — 처음부터 다시 읽고, 3번 해도 안 가라앉으면 멈춘다
 * 새 제출은 목록 맨 앞에 들어가 뒤 쪽이 밀리므로 겹쳐 읽을 수는 있어도(id 로 합친다) 빠뜨리지는 않는다.
 */
export async function readAllSubmissions(fetchPage: (offset: number) => Promise<unknown[] | null>, o: {pageSize?: number; maxPages?: number; attempts?: number} = {}): Promise<ReadAll> {
  const size = o.pageSize ?? LIST_LIMIT;
  const maxPages = o.maxPages ?? 100;
  const fail = (reason: string): ReadAll => ({ok: false, reason});
  const read = async (offset: number): Promise<Submission[] | string> => {
    const raw = await fetchPage(offset).catch(() => null);
    if (!raw) return `offset ${offset} 쪽을 못 읽었다`;
    if (raw.length > size) return `offset ${offset} 쪽이 ${raw.length}건 — 한 쪽 한도(${size})보다 크다. 서버 한도가 바뀌었으니 도구의 LIST_LIMIT 를 먼저 맞춘다`;
    if (!raw.every(isSubmission)) return `offset ${offset} 쪽에 모양이 틀린 제출이 있다`;
    return raw;
  };
  for (let attempt = 0; attempt < (o.attempts ?? 3); attempt++) {
    const seen = new Map<string, Submission>();
    let pages = 0;
    for (let offset = 0; ; offset += size) {
      if (pages >= maxPages) return fail(`${maxPages}쪽을 넘게 읽어도 끝이 없다`);
      const page = await read(offset);
      if (typeof page === "string") return fail(page);
      pages++;
      let fresh = 0;
      for (const it of page) {
        if (!seen.has(it.id)) {
          seen.set(it.id, it);
          fresh++;
        }
      }
      if (page.length < size) break;
      if (fresh === 0) return fail(`offset ${offset} 쪽이 이미 읽은 제출뿐이다 — 색인 서버가 offset 을 아직 모르는 버전이거나(배포 전), 읽는 동안 새 제출이 많이 들어왔다`);
    }
    const head = await read(0);
    if (typeof head === "string") return fail(`마무리 확인: ${head}`);
    if (head.every((it) => seen.has(it.id))) return {ok: true, items: [...seen.values()], pages};
  }
  return fail("읽는 동안 새 제출이 계속 들어와 목록이 가라앉지 않았다 — 잠시 뒤 다시");
}
