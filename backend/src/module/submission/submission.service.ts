import {HttpException, HttpStatus, Injectable} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import {Repository} from "typeorm";
import {verifyMessage} from "viem";
import {CampaignState, MissionSubmission} from "@entity";
import {SlidingWindowLimiter} from "./rate-limiter";
import {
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
}

const STATUS: Record<SubmissionErrorCode, HttpStatus> = {
  bad_input: HttpStatus.BAD_REQUEST,
  bad_url: HttpStatus.BAD_REQUEST,
  bad_note: HttpStatus.BAD_REQUEST,
  stale: HttpStatus.BAD_REQUEST,
  bad_signature: HttpStatus.BAD_REQUEST,
  no_campaign: HttpStatus.BAD_REQUEST,
  no_term: HttpStatus.BAD_REQUEST,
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
    const {campaignId, termId, address} = parsed.value;
    const rows = await this.submissions.find({
      where: {campaignId, ...(termId !== undefined && {termId}), ...(address !== undefined && {address})},
      order: {createdAt: "DESC", id: "DESC"},
      take: LIST_LIMIT,
    });
    return {items: rows.map(toItem)};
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

function toItem(r: MissionSubmission): SubmissionItem {
  return {
    id: r.id,
    campaignId: r.campaignId,
    termId: r.termId,
    address: r.address,
    url: r.url,
    note: r.note,
    createdAt: Math.floor(r.createdAt.getTime() / 1000),
  };
}
