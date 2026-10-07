import {Injectable} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import {Repository} from "typeorm";
import {SCHEMA_UIDS} from "@config/env";
import {Attestation, Membership, Payout} from "@entity";
import {CacheService} from "@shared/cache.service";
import {CursorService} from "@module/indexer/cursor.service";
import {IndexerService} from "@module/indexer/indexer.service";
import type {AttestationQueryDto, LeaderboardQueryDto, PayoutQueryDto} from "./dto";

/** 색인이 어디까지 왔는지. **모든 응답에 같이 넣는다** */
export interface IndexedAt {
  /** 스트림 이름 → 마지막으로 읽은 블록 */
  cursors: Record<string, string>;
  /**
   * 스트림 이름 → 머리 블록까지 따라붙었는가.
   *
   * ⚠️ **빈 결과를 "없다" 로 읽어도 되는지 가리는 값이다.** 백필 중이거나
   * 읽기가 실패한 스트림은 거짓이다. 이게 없으면 받는 쪽에서
   * "아직 색인 안 됨" 과 "체인에 정말 없음" 이 같은 값이 된다 — 2026-10-07 에
   * 스키마 UID 가 비어 있어 어테스테이션이 0건이었고, 그걸 그대로 믿으면
   * 프로젝트 페이지가 404 가 된다.
   *
   * 스트림 이름이 아예 없으면(= 한 번도 안 돌았으면) 거짓으로 취급한다.
   */
  caughtUp: Record<string, boolean>;
}

export interface LeaderboardRow {
  rank: number;
  influencer: string;
  /** 토큰 최소 단위. **문자열이다** — 18 소수는 2^53 을 넘는다 */
  totalRaw: string;
  payouts: number;
}

@Injectable()
export class ReadService {
  constructor(
    @InjectRepository(Payout) private readonly payouts: Repository<Payout>,
    @InjectRepository(Membership) private readonly memberships: Repository<Membership>,
    @InjectRepository(Attestation) private readonly attestations: Repository<Attestation>,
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
    return {
      cursors: Object.fromEntries(rows.map((c) => [c.stream, c.lastBlock])),
      caughtUp: this.indexer.caughtUp,
    };
  }

  /**
   * 순위표. **`Paid` 합계로만 센다.**
   *
   * NPT 는 누구나 발행할 수 있어서(`MockToken.mint`) 잔고로 세면 직접 찍어서
   * 1등을 한다 (USECASES.md F8). 그래서 토큰 잔고를 쓰지 않는다.
   *
   * 합계는 Postgres 가 `numeric` 으로 더한다 — 자바스크립트로 더하면 큰 금액에서
   * 정밀도가 깨진다.
   */
  async leaderboard(q: LeaderboardQueryDto): Promise<{rows: LeaderboardRow[]} & IndexedAt> {
    const key = `leaderboard:${q.campaignId ?? "all"}:${q.limit}`;
    const rows = await this.cache.wrap(key, async () => {
      const qb = this.payouts
        .createQueryBuilder("p")
        .select("p.influencer", "influencer")
        .addSelect("SUM(p.amount_raw)", "total_raw")
        .addSelect("COUNT(*)", "payouts")
        .groupBy("p.influencer")
        .orderBy("SUM(p.amount_raw)", "DESC")
        .addOrderBy("p.influencer", "ASC")
        .limit(q.limit);
      if (q.campaignId !== undefined) {
        qb.where("p.campaign_id = :campaignId", {campaignId: q.campaignId});
      }
      const raw = await qb.getRawMany<{influencer: string; total_raw: string; payouts: string}>();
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
   * 지급 내역. 오래된 것부터 — 나중 것이 이긴다는 전제를 읽는 쪽이 그대로 쓸 수 있게.
   *
   * `id` 순으로 준다. 색인은 블록 순으로 넣으므로 `id` 순 = 블록 순이고,
   * `afterId` 로 이어 받을 수 있다. `hasMore` 가 참이면 **아직 남았다** —
   * 조용히 잘린 응답을 "전부" 로 읽지 않게 한다.
   */
  async payoutList(q: PayoutQueryDto) {
    const qb = this.payouts.createQueryBuilder("p").orderBy("p.id", "ASC").limit(q.limit + 1);
    if (q.afterId !== undefined) qb.andWhere("p.id > :afterId", {afterId: q.afterId});
    if (q.influencer) {
      qb.andWhere("p.influencer = :who", {who: q.influencer.toLowerCase()});
    }
    if (q.campaignId !== undefined) {
      qb.andWhere("p.campaign_id = :campaignId", {campaignId: q.campaignId});
    }
    const page = await qb.getMany();
    const hasMore = page.length > q.limit;
    const rows = hasMore ? page.slice(0, q.limit) : page;
    return {
      rows,
      hasMore,
      nextAfterId: hasMore ? rows[rows.length - 1].id : null,
      ...(await this.indexedAt()),
    };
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
    const schemaUid = SCHEMA_UIDS[q.schema];
    if (!schemaUid) return {rows: [], ...(await this.indexedAt())};

    const qb = this.attestations
      .createQueryBuilder("a")
      .where("a.schema_uid = :schemaUid", {schemaUid: schemaUid.toLowerCase()})
      /* 오래된 것부터. 같은 대상에 여러 번 붙었으면 나중 것이 이긴다 */
      .orderBy("a.block_number", "ASC")
      .addOrderBy("a.log_index", "ASC")
      .limit(q.limit);
    if (q.attester) qb.andWhere("a.attester = :attester", {attester: q.attester.toLowerCase()});
    if (q.recipient) {
      qb.andWhere("a.recipient = :recipient", {recipient: q.recipient.toLowerCase()});
    }
    if (q.liveOnly) qb.andWhere("a.revocation_time = '0'");

    const rows = await qb.getMany();
    return {rows, ...(await this.indexedAt())};
  }
}
