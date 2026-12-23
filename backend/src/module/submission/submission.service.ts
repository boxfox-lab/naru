import {HttpException, HttpStatus, Injectable} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import {In, Repository} from "typeorm";
import {verifyMessage} from "viem";
import {Accrual, CampaignState, MissionSubmission, Payout} from "@entity";
import {SlidingWindowLimiter} from "./rate-limiter";
import {
  decisionMessage,
  parseDecision,
  parseFilter,
  parseSubmission,
  submissionMessage,
  type SubmissionErrorCode,
  type SubmissionInput,
} from "./submission.message";

/** 한 사람이 한 항목에 낼 수 있는 링크 수. 넘기면 목록이 한 사람으로 덮인다 */
export const MAX_PER_PARTICIPANT = 10;
export const RATE_LIMIT_PER_MIN = 60;
export const LIST_LIMIT = 200;

/* Postgres unique_violation */
const UNIQUE_VIOLATION = "23505";

export type SubmitResult = {ok: true; id: string; duplicate?: true};

export interface SubmissionItem {
  id: string;
  campaignId: number;
  termId: number;
  address: string;
  url: string;
  note: string;
  /** unix 초 */
  createdAt: number;
  /**
   * `paid` 는 체인 적립으로 가른다 — 그 사람이 그 항목에서 받은 건수만큼 오래된 제출부터 지급으로 본다.
   * 지급은 근거(링크)를 체인에 안 싣기 때문에 어느 링크였는지는 순서로 맞춘다. `rejected` 는 프로젝트가 서명해 넘긴 것
   */
  status: "pending" | "paid" | "rejected";
  reason: string;
  resubmit: boolean;
}

const STATUS: Record<SubmissionErrorCode, HttpStatus> = {
  bad_input: HttpStatus.BAD_REQUEST,
  bad_url: HttpStatus.BAD_REQUEST,
  bad_note: HttpStatus.BAD_REQUEST,
  stale: HttpStatus.BAD_REQUEST,
  bad_signature: HttpStatus.BAD_REQUEST,
  no_campaign: HttpStatus.BAD_REQUEST,
  no_term: HttpStatus.BAD_REQUEST,
  no_submission: HttpStatus.NOT_FOUND,
  bad_reason: HttpStatus.BAD_REQUEST,
  too_many: HttpStatus.TOO_MANY_REQUESTS,
  rate_limited: HttpStatus.TOO_MANY_REQUESTS,
};

/** 오류는 문장이 아니라 코드로 낸다 — 서버는 읽는 사람의 언어를 모른다 (CLAUDE.md §화면 문구) */
export function fail(code: SubmissionErrorCode): never {
  throw new HttpException({ok: false, code}, STATUS[code]);
}

/**
 * 미션 제출을 받고 보여 준다.
 *
 * web 과 나눠 가진 비밀이 없으므로 **누가 냈는지는 지갑 서명으로만 믿는다.** web 이 넘겨준
 * 주소를 그대로 믿으면 아무나 남의 이름으로 링크를 낼 수 있다. 서명 문안에 캠페인 · 항목 · 링크 ·
 * 시각이 다 들어가 있어서, 한 서명을 다른 제출에 옮겨 쓸 수 없고 10분이 지나면 못 쓴다.
 *
 * ⚠️ `verifyMessage` 를 클라이언트 없이 부르므로 EOA 서명만 통과한다. 스마트 계정(ERC-1271)은
 * 체인을 물어야 해서 `bad_signature` 가 된다.
 */
@Injectable()
export class SubmissionService {
  private readonly limiter = new SlidingWindowLimiter(RATE_LIMIT_PER_MIN, 60_000);

  constructor(
    @InjectRepository(MissionSubmission) private readonly submissions: Repository<MissionSubmission>,
    @InjectRepository(CampaignState) private readonly campaignStates: Repository<CampaignState>,
    @InjectRepository(Accrual) private readonly accruals: Repository<Accrual>,
    @InjectRepository(Payout) private readonly payouts: Repository<Payout>,
  ) {}

  async submit(body: unknown, nowMs = Date.now()): Promise<SubmitResult> {
    const parsed = parseSubmission(body, Math.floor(nowMs / 1000));
    if (!parsed.ok) fail(parsed.code);
    const input = parsed.value;

    if (!(await this.isSignedBy(input))) fail("bad_signature");
    /* 서명 확인 뒤에 센다 — 서명 없는 요청으로 남의 한도를 깎지 못하게 */
    if (!this.limiter.take(input.address, nowMs)) fail("rate_limited");

    await this.assertTermExists(input.campaignId, input.termId);

    const key = {campaignId: input.campaignId, termId: input.termId, address: input.address, url: input.url};
    const existing = await this.submissions.findOne({where: key, select: {id: true}});
    if (existing) return {ok: true, id: existing.id, duplicate: true};

    const count = await this.submissions.count({
      where: {campaignId: input.campaignId, termId: input.termId, address: input.address},
    });
    if (count >= MAX_PER_PARTICIPANT) fail("too_many");

    return this.insert({...key, note: input.note});
  }

  async list(query: Record<string, unknown>): Promise<{items: SubmissionItem[]}> {
    const parsed = parseFilter(query);
    if (!parsed.ok) fail(parsed.code);
    const {campaignId, termId, address, offset = 0} = parsed.value;
    const scope = {campaignId, ...(termId !== undefined && {termId})};
    const rows = await this.submissions.find({
      where: {...scope, ...(address !== undefined && {address})},
      order: {createdAt: "DESC", id: "DESC"},
      take: LIST_LIMIT,
      ...(offset > 0 && {skip: offset}),
    });
    /*
     * 지급 여부는 같은 지갑의 제출을 오래된 것부터 세어 가른다(`withPaid`). 한 쪽만 보면 그 지갑의 더 오래된 제출이
     * 다른 쪽에 있어 새 제출이 지급으로 잘못 보인다 — 한 쪽이 다 차거나 이어 읽는 중이면 그 지갑들의 제출을 전부 모아 가른다
     */
    const partial = offset > 0 || rows.length >= LIST_LIMIT;
    const basis = partial && rows.length > 0 ? await this.submissions.find({where: {...scope, address: In([...new Set(rows.map((r) => r.address))])}}) : rows;
    const paid = await this.paidCounts(campaignId, basis);
    const byId = new Map(withPaid(basis, paid).map((i) => [i.id, i]));
    return {items: rows.map((r) => byId.get(r.id)!)};
  }

  /**
   * 프로젝트가 넘긴다(또는 되돌린다). 서명자가 그 캠페인을 예치한 지갑이어야 한다 (`campaign_state.brand`).
   * 지급된 제출은 못 넘긴다 — 돈은 이미 나갔고, 참여자 화면에 '지급 안 됨' 이 뜨면 거짓이다.
   */
  async decide(body: unknown, nowMs = Date.now()): Promise<{ok: true; item: SubmissionItem}> {
    const parsed = parseDecision(body, Math.floor(nowMs / 1000));
    if (!parsed.ok) fail(parsed.code);
    const input = parsed.value;
    const row = await this.submissions.findOne({where: {id: input.id}});
    if (!row) fail("no_submission");
    const state = await this.campaignStates.findOne({where: {campaignId: row.campaignId}, select: {campaignId: true, brand: true}});
    if (!state) fail("no_campaign");
    let ok = false;
    try {
      ok = await verifyMessage({address: state.brand as `0x${string}`, message: decisionMessage(input), signature: input.signature});
    } catch {
      ok = false;
    }
    if (!ok) fail("bad_signature");
    const paidItem = await this.itemOf(row);
    if (paidItem.status === "paid" && input.status === "rejected") fail("bad_input");
    row.status = input.status;
    row.reason = input.status === "rejected" ? input.reason.trim() : "";
    row.resubmit = input.status === "rejected" ? input.resubmit : true;
    row.decidedAt = new Date(nowMs);
    await this.submissions.save(row);
    return {ok: true, item: await this.itemOf(row)};
  }

  /**
   * 한 제출의 상태를 목록(`list`)과 같은 기준으로 정한다 — 같은 지갑 · 같은 항목의 제출을 오래된 것부터
   * 지급 건수만큼 paid 로 본다. 예전엔 이 행 하나만 보고 세서, 이미 지급된 제출 뒤에 같은 지갑이 다시 낸
   * 제출까지 paid 로 판정해 넘길 수 없었다(2026-12-19 #95, 목록에선 pending).
   */
  private async itemOf(row: MissionSubmission): Promise<SubmissionItem> {
    const siblings = await this.submissions.find({where: {campaignId: row.campaignId, termId: row.termId, address: row.address}});
    const rows = siblings.some((s) => s.id === row.id) ? siblings.map((s) => (s.id === row.id ? row : s)) : [...siblings, row];
    return withPaid(rows, await this.paidCounts(row.campaignId, rows)).find((i) => i.id === row.id)!;
  }

  /** 사람 · 항목마다 체인에 적립된 건수 (v2 `Accrued` + v1 `Paid`) */
  private async paidCounts(campaignId: number, rows: MissionSubmission[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (rows.length === 0) return out;
    const who = [...new Set(rows.map((r) => r.address))];
    for (const repo of [this.accruals, this.payouts] as Repository<Accrual | Payout>[]) {
      const counted: Array<{term_id: number; influencer: string; n: string}> = await repo
        .createQueryBuilder("a")
        .select("a.term_id", "term_id")
        .addSelect("a.influencer", "influencer")
        .addSelect("COUNT(*)", "n")
        .where("a.campaign_id = :campaignId", {campaignId})
        .andWhere("a.influencer IN (:...who)", {who})
        .groupBy("a.term_id")
        .addGroupBy("a.influencer")
        .getRawMany();
      for (const c of counted) {
        const k = `${c.term_id}:${c.influencer}`;
        out.set(k, (out.get(k) ?? 0) + Number(c.n));
      }
    }
    return out;
  }

  private async isSignedBy(input: SubmissionInput): Promise<boolean> {
    try {
      return await verifyMessage({address: input.address, message: submissionMessage(input), signature: input.signature});
    } catch {
      /* 길이가 틀린 서명은 던진다. 그것도 "서명이 맞지 않다" 다 */
      return false;
    }
  }

  /** 캠페인 본문은 색인기가 찍어 둔 표를 본다 — 30초쯤 낡을 수 있지만 없는 번호를 거르기엔 충분하다 */
  private async assertTermExists(campaignId: number, termId: number): Promise<void> {
    const state = await this.campaignStates.findOne({where: {campaignId}, select: {campaignId: true, terms: true}});
    if (!state) fail("no_campaign");
    if (termId >= (state.terms?.length ?? 0)) fail("no_term");
  }

  /**
   * 넣는다. 앞의 조회와 넣기 사이에 같은 제출이 먼저 들어가면 유니크 키가 막는다 —
   * 그때는 오류가 아니라 먼저 들어간 행을 돌려준다.
   */
  private async insert(row: Pick<MissionSubmission, "campaignId" | "termId" | "address" | "url" | "note">): Promise<SubmitResult> {
    try {
      const saved = await this.submissions.save(this.submissions.create(row));
      return {ok: true, id: saved.id};
    } catch (err) {
      if ((err as {driverError?: {code?: string}}).driverError?.code !== UNIQUE_VIOLATION) throw err;
      const {note: _note, ...key} = row;
      const existing = await this.submissions.findOne({where: key, select: {id: true}});
      if (!existing) throw err;
      return {ok: true, id: existing.id, duplicate: true};
    }
  }
}

function toItem(r: MissionSubmission, status: SubmissionItem["status"]): SubmissionItem {
  return {
    id: r.id,
    campaignId: r.campaignId,
    termId: r.termId,
    address: r.address,
    url: r.url,
    note: r.note,
    createdAt: Math.floor(r.createdAt.getTime() / 1000),
    status,
    reason: status === "rejected" ? r.reason : "",
    /* 칸이 생기기 전 행(또는 칸이 빠진 조회)은 다시 낼 수 있는 것으로 본다 */
    resubmit: r.resubmit !== false,
  };
}

/**
 * 받은 건수만큼 **넘기지 않은** 오래된 제출부터 지급으로 본다. 결과는 들어온 순서 그대로 돌려준다.
 * (넘긴 뒤 다시 지급한 경우 — 넘김이 이긴다. 프로젝트가 넘김을 되돌리면 지급으로 보인다)
 */
export function withPaid(rows: MissionSubmission[], paid: Map<string, number>): SubmissionItem[] {
  const left = new Map(paid);
  const status = new Map<string, SubmissionItem["status"]>();
  const oldestFirst = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || Number(a.id) - Number(b.id));
  for (const r of oldestFirst) {
    if (r.status === "rejected") {
      status.set(r.id, "rejected");
      continue;
    }
    const k = `${r.termId}:${r.address}`;
    const n = left.get(k) ?? 0;
    if (n > 0) {
      left.set(k, n - 1);
      status.set(r.id, "paid");
    } else status.set(r.id, "pending");
  }
  return rows.map((r) => toItem(r, status.get(r.id) ?? "pending"));
}
