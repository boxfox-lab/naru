import type {ObjectLiteral, Repository} from "typeorm";
import type {QueryDeepPartialEntity} from "typeorm/query-builder/QueryPartialEntity";

/** 한 번에 넣는 행 수. 파라미터 상한(65535)에 걸리지 않게 끊는다 */
const BATCH = 500;

/**
 * 넣고, 이미 있는 행은 조용히 버린다. 새로 들어간 수를 돌려준다.
 *
 * 꼬리를 겹쳐 읽으므로 같은 로그가 다시 온다 — 유니크 키가 `(tx_hash, log_index)`
 * 라 같으면 같은 로그다.
 */
export async function insertIgnoring<T extends ObjectLiteral>(
  repo: Repository<T>,
  rows: QueryDeepPartialEntity<T>[],
): Promise<number> {
  let inserted = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH);
    const result = await repo.createQueryBuilder().insert().values(slice).orIgnore().execute();
    /*
     * `ON CONFLICT DO NOTHING` 은 버린 행을 RETURNING 에 안 넣는다. 그래서
     * `raw` 의 길이가 실제로 새로 들어간 수다. `identifiers` 를 세면 안 된다 —
     * 생성 컬럼이 없는 테이블(uid 가 기본키인 attestation)에서 빈 객체가 온다.
     */
    inserted += Array.isArray(result.raw) ? result.raw.length : 0;
  }
  return inserted;
}
