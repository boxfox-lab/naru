import {Injectable} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import {Repository, type ObjectLiteral, type SelectQueryBuilder} from "typeorm";
import {SCHEMA_UIDS, SCHEMA_UIDS_V2} from "@config/env";
import {Accrual, Attestation, CampaignState, Claim, Membership, Payout, DeadlineExtension} from "@entity";
import {CacheService} from "@shared/cache.service";
import {CursorService} from "@module/indexer/cursor.service";
import {IndexerService} from "@module/indexer/indexer.service";
import type {AttestationQueryDto, ClaimQueryDto, LeaderboardQueryDto, PayoutQueryDto} from "./dto";
import {computeProgress, type Progress} from "./progress";

/** 색인이 어디까지 왔는지. **모든 응답에 같이 넣는다** */
export interface IndexedAt {
  /** 스트림 이름 → 마지막으로 읽은 블록 */
  cursors: Record<string, string>;
  /**
   * 스트림 이름 → **백필이 끝났는가.**
   *
   * ⚠️ **빈 결과를 "없다" 로 읽어도 되는지 가리는 값이다.** 이게 없으면 받는
   * 쪽에서 "아직 색인 안 됨" 과 "체인에 정말 없음" 이 같은 값이 된다 — 2026-10-07 에
   * 스키마 UID 가 비어 있어 어테스테이션이 0건이었고, 그걸 그대로 믿으면 프로젝트
   * 페이지가 404 가 된다.
   *
   * ⚠️ **"지금 머리에 붙어 있다" 는 뜻이 아니다.** 백필이 끝난 뒤의 일시적
   * 실패는 데이터를 비우지 않고 낡게만 하므로 참으로 남는다 — 얼마나 낡았는지는
   * 위 `cursors` 가 보여 준다. 틱 실패마다 거짓이 되게 했더니 GIWA 쿼터가 흔들릴
   * 때마다 페이지가 "못 읽음" 이 됐다.
   *
   * 스트림 이름이 아예 없으면(= 백필 전) 거짓으로 취급한다. 커서 행이 사라졌으면
   * (DB 를 비웠으면) 프로세스가 래치를 들고 있어도 거짓으로 준다.
   */
  backfilled: Record<string, boolean>;
}

export interface LeaderboardRow {
  rank: number;
  influencer: string;
  /** 토큰 최소 단위. **문자열이다** — 18 소수는 2^53 을 넘는다. v1 `Paid` + v2 `Accrued` */
  totalRaw: string;
  /** 건수. v1 `Paid` + v2 `Accrued` (이름은 v1 때 것을 그대로 둔다 — 받는 쪽이 이미 읽는다) */
  payouts: number;
}

/** 이어 받기가 되는 목록 응답. `hasMore` 가 참이면 **아직 남았다** */
export interface Page<T> {
  rows: T[];
  hasMore: boolean;
  nextAfterId: string | null;
}

@Injectable()
export class ReadService {
  constructor(
    @InjectRepository(Payout) private readonly payouts: Repository<Payout>,
    @InjectRepository(Accrual) private readonly accruals: Repository<Accrual>,
    @InjectRepository(Claim) private readonly claims: Repository<Claim>,
    @InjectRepository(Membership) private readonly memberships: Repository<Membership>,
    @InjectRepository(Attestation) private readonly attestations: Repository<Attestation>,
    @InjectRepository(CampaignState) private readonly campaignStates: Repository<CampaignState>,
    @InjectRepository(DeadlineExtension) private readonly extensions: Repository<DeadlineExtension>,
    private readonly cursors: CursorService,
    private readonly indexer: IndexerService,
    private readonly cache: CacheService,
  ) {}

  /**
   * 색인 진척.
   *
   * ⚠️ **응답에 반드시 붙인다.** 안 붙이면 "지급이 아직 없다" 와 "색인이 아직
   * 거기까지 안 갔다" 가 같은 값이 된다. 화면이 0 을 띄울지 "읽는 중" 을 띄울지
   * 가르는 유일한 단서다.
   */
  async indexedAt(): Promise<IndexedAt> {
    const rows = await this.cursors.all();
    const known = new Set(rows.map((c) => c.stream));
    /*
     * 캠페인 상태는 커서가 없다 (매번 통째로 찍는다). 표에 찍힌 장면이 있으면 "있다" 로 보고,
     * 그 장면의 블록을 커서 자리에 싣는다 — 얼마나 낡았는지를 같은 칸에서 보게.
     */
    const snap = await this.campaignStates
      .createQueryBuilder("s")
      .select("MAX(s.block_number)", "block")
      .getRawOne<{block: string | null}>();
    const snapshotAt = snap?.block ?? null;
    if (snapshotAt) known.add("campaigns");
    /*
     * 래치는 프로세스가 들고 있다. DB 를 비웠는데 프로세스가 살아 있으면 래치만
     * 보고 "다 읽었다" 고 답하게 되므로, 커서 행이 있는 것만 참으로 준다.
     */
    const backfilled = Object.fromEntries(
      Object.entries(this.indexer.backfilled).map(([s, done]) => [s, done && known.has(s)]),
    );
    return {
      cursors: {
        ...Object.fromEntries(rows.map((c) => [c.stream, c.lastBlock])),
        ...(snapshotAt ? {campaigns: snapshotAt} : {}),
      },
      backfilled,
    };
  }

  /**
   * 순위표. **v1 `Paid` + v2 `Accrued` 합계로만 센다.**
   *
   * NPT 는 누구나 발행할 수 있어서(`MockToken.mint`) 잔고로 세면 직접 찍어서
   * 1등을 한다 (USECASES.md F8). 그래서 토큰 잔고를 쓰지 않는다.
   *
   * v2 는 `Claimed`(받기)가 아니라 `Accrued`(적립)로 센다 — 받기는 받는 사람이
   * 원할 때 하므로, 받기로 세면 아직 안 받은 사람이 순위에서 빠진다.
   *
   * 묶는 기준은 v1 때와 같다 — 지갑 하나에 한 줄, 캠페인을 지정하면 그 캠페인만.
   * 토큰을 가르지 않는 것도 같다(캠페인을 안 고르면 서로 다른 토큰 금액이 더해진다).
   * v1 · v2 캠페인 id 대역이 안 겹치므로 `campaignId` 하나로 어느 쪽이든 거른다.
   *
   * 합계는 Postgres 가 `numeric` 으로 더한다 — 자바스크립트로 더하면 큰 금액에서
   * 정밀도가 깨진다.
   */
  async leaderboard(q: LeaderboardQueryDto): Promise<{rows: LeaderboardRow[]} & IndexedAt> {
    const key = `leaderboard:${q.campaignId ?? "all"}:${q.limit}`;
    const rows = await this.cache.wrap(key, async () => {
      /* 캠페인 조건은 각 표 안에서 건다 — 묶은 뒤에 걸면 인덱스를 못 탄다 */
      const byCampaign = q.campaignId !== undefined ? "WHERE campaign_id = $2" : "";
      const params: unknown[] = [q.limit];
      if (q.campaignId !== undefined) params.push(q.campaignId);
      const raw: Array<{influencer: string; total_raw: string; payouts: string}> =
        await this.payouts.query(
          `SELECT influencer,
                  SUM(amount_raw)::text AS total_raw,
                  COUNT(*)              AS payouts
             FROM (
               SELECT influencer, amount_raw FROM "payout"  ${byCampaign}
               UNION ALL
               SELECT influencer, amount_raw FROM "accrual" ${byCampaign}
             ) t
            GROUP BY influencer
            ORDER BY SUM(amount_raw) DESC, influencer ASC
            LIMIT $1`,
          params,
        );
      return raw.map((r, i) => ({
        rank: i + 1,
        influencer: r.influencer,
        totalRaw: r.total_raw,
        payouts: Number(r.payouts),
      }));
    });
    return {rows, ...(await this.indexedAt())};
  }

  /**
   * 캠페인 상태 전부 (`campaign_state`) — v1 · v2, id 순. 캠페인은 수십 건이라 쪽을 나누지 않는다.
   * 모양은 web 의 `ChainCampaign` 과 같고 금액은 10진 문자열이다. 받는 쪽은 `backfilled.campaigns` 를 본다.
   */
  async campaignStateList(): Promise<{rows: CampaignStateRow[]} & IndexedAt> {
    const rows = await this.campaignStates.find({order: {campaignId: "ASC"}});
    const first = await this.firstDeadlines();
    return {rows: rows.map((r) => withFirstDeadline(r, first)), ...(await this.indexedAt())};
  }

  /** 캠페인 한 건. 없으면 `row: null` — 아직 안 찍혔는지는 `backfilled.campaigns` 로 가린다 */
  async campaignState(id: number): Promise<{row: CampaignStateRow | null} & IndexedAt> {
    const row = Number.isSafeInteger(id) && id >= 0 ? await this.campaignStates.findOne({where: {campaignId: id}}) : null;
    const first = row ? await this.firstDeadlines(id) : new Map<number, string>();
    return {row: row ? withFirstDeadline(row, first) : null, ...(await this.indexedAt())};
  }

  /**
   * 캠페인마다 **원래 마감** — 첫 `DeadlineExtended` 의 `from`. 늘린 적이 없으면 없다(지금 마감이 원래 마감이다).
   * web 이 개설 시점을 `원래 마감 − 기간` 으로 역산한다 (`DeadlineExtension` 주석).
   */
  private async firstDeadlines(id?: number): Promise<Map<number, string>> {
    const rows: Array<{campaign_id: number; first: string}> = await this.extensions.query(
      `SELECT campaign_id, MIN(from_deadline)::text AS first FROM "deadline_extension" ${id !== undefined ? "WHERE campaign_id = $1" : ""} GROUP BY campaign_id`,
      id !== undefined ? [id] : [],
    );
    return new Map(rows.map((r) => [Number(r.campaign_id), r.first]));
  }

  /**
   * v1 지급 내역 (`Paid`). 오래된 것부터, `afterId` 로 이어 받는다 (`page`).
   * v2 적립은 여기 없고 `accrualList` 에 있다 — 섞지 않는 이유가 거기 있다.
   */
  async payoutList(q: PayoutQueryDto): Promise<Page<Payout> & IndexedAt> {
    const qb = this.payouts.createQueryBuilder("p");
    if (q.influencer) qb.andWhere("p.influencer = :who", {who: q.influencer.toLowerCase()});
    if (q.campaignId !== undefined) {
      qb.andWhere("p.campaign_id = :campaignId", {campaignId: q.campaignId});
    }
    return {...(await this.page(qb, "p", q.limit, q.afterId)), ...(await this.indexedAt())};
  }

  /**
   * v2 적립 내역 (`Accrued`). `payoutList` 와 같은 모양 · 같은 이어 받기다.
   *
   * **`/v1/payouts` 에 섞지 않고 따로 낸다.** 두 표의 `id` 는 서로 다른 시퀀스라
   * 한 목록에 섞으면 `afterId` 로 이어 받을 수 없다 — 이어 받기가 깨지면 조용히
   * 잘린 응답이 "전부" 로 읽힌다 (`PayoutQueryDto.afterId`). 그리고 v1 지급은 이미
   * 지갑에 간 돈이고 v2 적립은 아직 받기 전이라, 화면이 둘을 다르게 그린다.
   */
  async accrualList(q: PayoutQueryDto): Promise<Page<Accrual> & IndexedAt> {
    const qb = this.accruals.createQueryBuilder("a");
    if (q.influencer) qb.andWhere("a.influencer = :who", {who: q.influencer.toLowerCase()});
    if (q.campaignId !== undefined) {
      qb.andWhere("a.campaign_id = :campaignId", {campaignId: q.campaignId});
    }
    return {...(await this.page(qb, "a", q.limit, q.afterId)), ...(await this.indexedAt())};
  }

  /** v2 받기 내역 (`Claimed`). 잔고는 (주인, 토큰) 으로 쌓이므로 캠페인 조건이 없다 */
  async claimList(q: ClaimQueryDto): Promise<Page<Claim> & IndexedAt> {
    const qb = this.claims.createQueryBuilder("c");
    if (q.who) qb.andWhere("c.who = :who", {who: q.who.toLowerCase()});
    if (q.token) qb.andWhere("c.token = :token", {token: q.token.toLowerCase()});
    return {...(await this.page(qb, "c", q.limit, q.afterId)), ...(await this.indexedAt())};
  }

  /**
   * 오래된 것부터 한 쪽. 나중 것이 이긴다는 전제를 읽는 쪽이 그대로 쓸 수 있게.
   *
   * `id` 순으로 준다. 색인은 블록 순으로 넣으므로 `id` 순 = 블록 순이고,
   * `afterId` 로 이어 받을 수 있다. 하나 더 읽어서 `hasMore` 를 정한다 —
   * 조용히 잘린 응답을 "전부" 로 읽지 않게 한다.
   */
  private async page<T extends ObjectLiteral & {id: string}>(
    qb: SelectQueryBuilder<T>,
    alias: string,
    limit: number,
    afterId: number | undefined,
  ): Promise<Page<T>> {
    qb.orderBy(`${alias}.id`, "ASC").limit(limit + 1);
    if (afterId !== undefined) qb.andWhere(`${alias}.id > :afterId`, {afterId});
    const found = await qb.getMany();
    const hasMore = found.length > limit;
    const rows = hasMore ? found.slice(0, limit) : found;
    return {rows, hasMore, nextAfterId: hasMore ? rows[rows.length - 1].id : null};
  }

  /**
   * 캠페인별 참여자 수. 랜딩의 "남은 자리" 가 쓴다.
   *
   * 전에는 요청마다 전체 이력을 훑다 쿼터에 막혀 0 으로 굳었고, 자리가 다 찬
   * 것처럼 보였다.
   */
  async joinedCounts(): Promise<{counts: Record<number, number>} & IndexedAt> {
    const counts = await this.cache.wrap("joinedCounts", async () => {
      const raw = await this.memberships
        .createQueryBuilder("m")
        .select("m.campaign_id", "campaign_id")
        .addSelect("COUNT(DISTINCT m.influencer)", "n")
        .groupBy("m.campaign_id")
        .getRawMany<{campaign_id: number; n: string}>();
      return Object.fromEntries(raw.map((r) => [Number(r.campaign_id), Number(r.n)]));
    });
    return {counts, ...(await this.indexedAt())};
  }

  /**
   * 한 사람의 미션 진행 (`progress.ts`). 질의 넷 — 참여 · v2 적립(전부, 잔고 계산용) · v1 지급(요청분) · 받기.
   * 캠페인 상태는 통째로 읽는다 (수십 건). 받는 쪽은 `escrow` · `escrow-v2` · `campaigns` 의 `backfilled` 를 본다.
   */
  async progress(who: string, campaignIds: number[]): Promise<Progress & IndexedAt> {
    const addr = who.toLowerCase();
    const [members, accruals, payouts, claims, states] = await Promise.all([
      campaignIds.length ? this.memberships.createQueryBuilder("m").where("m.influencer = :addr", {addr}).andWhere("m.campaign_id IN (:...ids)", {ids: campaignIds}).getMany() : [],
      this.accruals.find({where: {influencer: addr}, select: {campaignId: true, termId: true, amountRaw: true}}),
      campaignIds.length ? this.payouts.createQueryBuilder("p").where("p.influencer = :addr", {addr}).andWhere("p.campaign_id IN (:...ids)", {ids: campaignIds}).getMany() : [],
      this.claims.find({where: {who: addr}, select: {token: true, amountRaw: true}}),
      this.campaignStates.find(),
    ]);
    const progress = computeProgress({
      campaignIds,
      campaigns: states.map((s) => ({campaignId: s.campaignId, token: s.token.toLowerCase(), unitPrices: s.terms.map((t) => t.unitPriceRaw)})),
      joined: members.map((m) => m.campaignId),
      earned: [
        ...accruals.map((a) => ({campaignId: a.campaignId, termId: a.termId, amountRaw: a.amountRaw, v2: true})),
        ...payouts.map((p) => ({campaignId: p.campaignId, termId: p.termId, amountRaw: p.amountRaw, v2: false})),
      ],
      claims: claims.map((c) => ({token: c.token.toLowerCase(), amountRaw: c.amountRaw})),
    });
    return {...progress, ...(await this.indexedAt())};
  }

  /** 이 주소가 참여한 캠페인 번호 */
  async joinedBy(influencer: string): Promise<{campaignIds: number[]} & IndexedAt> {
    const rows = await this.memberships.find({
      where: {influencer: influencer.toLowerCase()},
      select: {campaignId: true},
    });
    const campaignIds = [...new Set(rows.map((r) => r.campaignId))].sort((a, b) => a - b);
    return {campaignIds, ...(await this.indexedAt())};
  }

  /**
   * 어테스테이션 원본. **해독하지 않고 그대로 준다.**
   *
   * `attester` 와 `data` 가 같이 가므로 읽는 쪽이 `attester == campaigns(id).brand`
   * 와 `keccak256(rules) == rulesHash` 를 직접 대조할 수 있다. 우리 서버를 믿지
   * 않고도 검증된다는 주장이 색인기를 들인 뒤에도 성립해야 한다.
   */
  async attestationList(q: AttestationQueryDto) {
    /* v1 때 스키마와 v2 스키마는 줄기가 다르다 (`eas` · `eas-v2`). 이름은 겹치지 않는다 */
    const schemaUid = SCHEMA_UIDS[q.schema] ?? SCHEMA_UIDS_V2[q.schema];
    if (!schemaUid) return {rows: [], hasMore: false, nextAfter: null, ...(await this.indexedAt())};

    const qb = this.attestations
      .createQueryBuilder("a")
      .where("a.schema_uid = :schemaUid", {schemaUid: schemaUid.toLowerCase()})
      /* 오래된 것부터. 같은 대상에 여러 번 붙었으면 나중 것이 이긴다 */
      .orderBy("a.block_number", "ASC")
      .addOrderBy("a.log_index", "ASC")
      /* 하나 더 읽어 `hasMore` 를 정한다 — 잘린 응답을 "전부" 로 읽지 않게 */
      .limit(q.limit + 1);
    if (q.attester) qb.andWhere("a.attester = :attester", {attester: q.attester.toLowerCase()});
    if (q.recipient) {
      qb.andWhere("a.recipient = :recipient", {recipient: q.recipient.toLowerCase()});
    }
    if (q.liveOnly) qb.andWhere("a.revocation_time = '0'");
    /*
     * 이어 받기 — 정렬과 같은 (블록, 로그순번) 으로 자른다. 한 스키마는 한 줄기(`eas` · `eas-v2`)에만 있고
     * 로그순번은 블록 안에서 유일하니 둘이 겹치지 않는다는 가정이다 — 겹치면 쪽 경계에서 한 건이 빠진다.
     */
    if (q.after) {
      const [afterBlock, afterLog] = q.after.split(":");
      qb.andWhere("(a.block_number, a.log_index) > (:afterBlock, :afterLog)", {afterBlock, afterLog: Number(afterLog)});
    }

    const found = await qb.getMany();
    const hasMore = found.length > q.limit;
    const rows = hasMore ? found.slice(0, q.limit) : found;
    const last = rows[rows.length - 1];
    return {rows, hasMore, nextAfter: hasMore && last ? `${last.blockNumber}:${last.logIndex}` : null, ...(await this.indexedAt())};
  }
}

/** `campaign_state` 한 줄 + 원래 마감 (늘린 적이 있을 때만) */
export type CampaignStateRow = CampaignState & {firstDeadline?: string};

function withFirstDeadline(r: CampaignState, first: Map<number, string>): CampaignStateRow {
  const f = first.get(r.campaignId);
  return f ? {...r, firstDeadline: f} : r;
}
