import {HttpException, HttpStatus, Injectable, Logger} from "@nestjs/common";
import {Cron, CronExpression} from "@nestjs/schedule";
import {InjectDataSource, InjectRepository} from "@nestjs/typeorm";
import {DataSource, Repository} from "typeorm";
import {KvEntry, StoreMember} from "@entity";

/**
 * web 서버 상태 저장소 (MISSION-GAPS.md D2) — 재시작해도 남아야 하는 것만.
 *
 * ⚠️ **누가 썼는지 확인하지 않는다.** 이 서버는 `127.0.0.1` 에만 붙고 web 서버만 부른다 (DEPLOY.md §색인 서버).
 * 그래서 돈의 근거가 될 값은 여기 두지 않는다 — 여기 있는 것은 거르는 쪽(하루 인원 · 오답 횟수)이거나
 * 다시 해 볼 일(초대 재시도 · 미뤄 둔 가입)이다. 지급 여부 · 상한은 늘 체인이 마지막에 판정한다.
 */

/** 이름공간 — 아무 이름이나 받으면 오타가 새 표처럼 쌓인다 */
export const NAMESPACES = ["daily", "quiz", "pending-join", "tg-group", "referral-retry", "ip-wallets", "post-proof"] as const;
const NS = new Set<string>(NAMESPACES);
const KEY_MAX = 200;
const MEMBER_MAX = 120;
const VALUE_MAX_BYTES = 16_384;
const LIST_MAX = 1_000;
/** 구성원은 이만큼 지나면 지운다 — 하루 인원 · 오답 시각은 그보다 오래 볼 일이 없다 */
const MEMBER_KEEP_DAYS = 120;

function bad(code: string): never {
  throw new HttpException({ok: false, code}, HttpStatus.BAD_REQUEST);
}
const str = (v: unknown, max: number, code: string): string => (typeof v === "string" && v.length > 0 && v.length <= max ? v : bad(code));
const ns = (v: unknown): string => (typeof v === "string" && NS.has(v) ? v : bad("bad_ns"));

@Injectable()
export class StoreService {
  private readonly logger = new Logger(StoreService.name);

  constructor(
    @InjectRepository(KvEntry) private readonly kv: Repository<KvEntry>,
    @InjectRepository(StoreMember) private readonly members: Repository<StoreMember>,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  async get(q: Record<string, unknown>): Promise<{value: unknown}> {
    const row = await this.kv.findOne({where: {ns: ns(q.ns), key: str(q.key, KEY_MAX, "bad_key")}});
    return {value: row && !expired(row) ? row.value : null};
  }

  async list(q: Record<string, unknown>): Promise<{rows: {key: string; value: unknown}[]}> {
    const prefix = typeof q.prefix === "string" ? q.prefix.slice(0, KEY_MAX) : "";
    const rows: KvEntry[] = await this.kv
      .createQueryBuilder("k")
      .where("k.ns = :ns", {ns: ns(q.ns)})
      .andWhere("k.key LIKE :p", {p: `${escapeLike(prefix)}%`})
      .andWhere("(k.expires_at IS NULL OR k.expires_at > NOW())")
      .orderBy("k.key", "ASC")
      .limit(LIST_MAX)
      .getMany();
    return {rows: rows.map((r) => ({key: r.key, value: r.value}))};
  }

  async put(b: Record<string, unknown>): Promise<{ok: true}> {
    const value = b.value;
    if (value === undefined) bad("bad_value");
    if (Buffer.byteLength(JSON.stringify(value)) > VALUE_MAX_BYTES) bad("value_too_big");
    const ttl = b.ttlSec === undefined ? null : Number(b.ttlSec);
    if (ttl !== null && (!Number.isSafeInteger(ttl) || ttl <= 0)) bad("bad_ttl");
    await this.kv.upsert(
      {ns: ns(b.ns), key: str(b.key, KEY_MAX, "bad_key"), value: value as object, expiresAt: ttl ? new Date(Date.now() + ttl * 1000) : null, updatedAt: new Date()},
      ["ns", "key"],
    );
    return {ok: true};
  }

  async remove(b: Record<string, unknown>): Promise<{removed: number}> {
    const r = await this.kv.delete({ns: ns(b.ns), key: str(b.key, KEY_MAX, "bad_key")});
    return {removed: r.affected ?? 0};
  }

  /** 접두사가 같은 것을 꺼내면서 지운다 — 한 번만 처리할 일(미뤄 둔 가입)을 두 프로세스가 같이 집지 않게 */
  async take(b: Record<string, unknown>): Promise<{rows: {key: string; value: unknown}[]}> {
    const prefix = str(b.prefix, KEY_MAX, "bad_prefix");
    const rows: Array<{key: string; value: unknown; expires_at: Date | null}> = await this.db.query(
      `DELETE FROM "kv_store" WHERE "ns" = $1 AND "key" LIKE $2 RETURNING "key", "value", "expires_at"`,
      [ns(b.ns), `${escapeLike(prefix)}%`],
    );
    /* 지운 직후의 결과라 배열이다 (`DELETE … RETURNING`) — 드라이버마다 [rows, count] 로 오기도 한다 */
    const list = Array.isArray(rows[0]) ? (rows[0] as unknown as typeof rows) : rows;
    return {rows: list.filter((r) => !r.expires_at || new Date(r.expires_at) > new Date()).map((r) => ({key: r.key, value: r.value}))};
  }

  /**
   * 묶음에 하나 넣는다. `cap` 이 있으면 **묶음을 잠그고 센 뒤** 넣는다 — 동시에 들어온 둘이 같은 빈자리를 보지 않게.
   * 이미 있으면 `exists` (다시 눌러도 자리를 하나 더 먹지 않는다).
   */
  async addMember(b: Record<string, unknown>): Promise<{status: "added" | "exists" | "full"; count: number}> {
    const n = ns(b.ns);
    const key = str(b.key, KEY_MAX, "bad_key");
    const member = str(b.member, MEMBER_MAX, "bad_member");
    const cap = b.cap === undefined || b.cap === null ? null : Number(b.cap);
    if (cap !== null && (!Number.isSafeInteger(cap) || cap < 0)) bad("bad_cap");
    return this.db.transaction(async (m) => {
      await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${n}|${key}`]);
      const [{count}] = await m.query(`SELECT COUNT(*)::int AS count FROM "store_member" WHERE "ns" = $1 AND "key" = $2`, [n, key]);
      const has = await m.query(`SELECT 1 FROM "store_member" WHERE "ns" = $1 AND "key" = $2 AND "member" = $3`, [n, key, member]);
      if (has.length > 0) return {status: "exists" as const, count};
      if (cap !== null && cap > 0 && count >= cap) return {status: "full" as const, count};
      await m.query(`INSERT INTO "store_member" ("ns", "key", "member") VALUES ($1, $2, $3)`, [n, key, member]);
      return {status: "added" as const, count: count + 1};
    });
  }

  async removeMember(b: Record<string, unknown>): Promise<{removed: number}> {
    const r = await this.members.delete({ns: ns(b.ns), key: str(b.key, KEY_MAX, "bad_key"), member: str(b.member, MEMBER_MAX, "bad_member")});
    return {removed: r.affected ?? 0};
  }

  /** 묶음의 개수 — `sinceSec` 를 주면 그 뒤에 들어온 것만. 가장 오래된 것의 시각(초)도 준다 (퀴즈: 언제 풀리나) */
  async countMembers(q: Record<string, unknown>): Promise<{count: number; oldest: number | null}> {
    const since = q.sinceSec === undefined ? 0 : Number(q.sinceSec);
    if (!Number.isFinite(since) || since < 0) bad("bad_since");
    const [row] = await this.db.query(
      `SELECT COUNT(*)::int AS count, EXTRACT(EPOCH FROM MIN("at"))::bigint AS oldest
         FROM "store_member" WHERE "ns" = $1 AND "key" = $2 AND "at" >= to_timestamp($3)`,
      [ns(q.ns), str(q.key, KEY_MAX, "bad_key"), since],
    );
    return {count: Number(row?.count ?? 0), oldest: row?.oldest === null || row?.oldest === undefined ? null : Number(row.oldest)};
  }

  @Cron(CronExpression.EVERY_HOUR)
  async sweep(): Promise<void> {
    try {
      const a = await this.db.query(`DELETE FROM "kv_store" WHERE "expires_at" IS NOT NULL AND "expires_at" < NOW()`);
      const b = await this.db.query(`DELETE FROM "store_member" WHERE "at" < NOW() - ($1 || ' days')::interval`, [String(MEMBER_KEEP_DAYS)]);
      const n = (x: unknown) => (Array.isArray(x) && typeof x[1] === "number" ? x[1] : 0);
      if (n(a) || n(b)) this.logger.log(`만료 정리: kv ${n(a)} · member ${n(b)}`);
    } catch (err) {
      this.logger.error(`만료 정리 실패: ${(err as Error).message}`);
    }
  }
}

function expired(r: KvEntry): boolean {
  return r.expiresAt !== null && r.expiresAt.getTime() <= Date.now();
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
