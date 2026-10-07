import {Column, Entity, Index, PrimaryColumn} from "typeorm";

/**
 * EAS 어테스테이션 한 건. 본문(`data`)까지 통째로 들고 있다.
 *
 * **여기서 해독하지 않는다.** 스키마별 해독은 `web/lib/chain/campaignMeta.ts` ·
 * `lib/chain/project.ts` 등에 이미 있고, 거기 필드가 늘어도(v:1 처럼) 색인기는
 * 몰라도 된다. 색인기가 스키마를 알게 되면 필드 하나 늘릴 때마다 서버를 다시
 * 배포해야 한다.
 *
 * 그리고 **검증 재료를 그대로 넘긴다** — `attester` · `data` 가 있으면 읽는 쪽이
 * `attester == campaigns(id).brand` 와 `keccak256(rules) == rulesHash` 를 직접
 * 대조할 수 있다. 우리 서버를 믿지 않고도 목록을 검증할 수 있다는 주장이
 * 색인기를 들인 뒤에도 성립해야 한다 (CLAUDE.md).
 */
@Entity("attestation")
export class Attestation {
  @PrimaryColumn({type: "varchar", length: 66})
  uid: string;

  @Column({name: "schema_uid", type: "varchar", length: 66})
  @Index("IDX_attestation_schema")
  schemaUid: string;

  /** 발급한 지갑. **항상 소문자.** 아무나 같은 스키마를 쓸 수 있으므로 거르는 건 읽는 쪽이다 */
  @Column({type: "varchar", length: 42})
  @Index("IDX_attestation_attester")
  attester: string;

  @Column({type: "varchar", length: 42})
  @Index("IDX_attestation_recipient")
  recipient: string;

  @Column({name: "ref_uid", type: "varchar", length: 66})
  refUid: string;

  /** 어테스테이션이 주장하는 시각 (초). 블록 시각과 다를 수 있다 */
  @Column({name: "attested_at", type: "bigint"})
  attestedAt: string;

  @Column({name: "expiration_time", type: "bigint"})
  expirationTime: string;

  /**
   * 0 이면 살아 있다.
   *
   * ⚠️ **이 값은 색인 뒤에 바뀐다.** 철회는 별도 이벤트(`Revoked`)로 오므로
   * 같은 행을 갱신한다 (`IndexerService.applyRevocations`). 철회된 것을 지우지
   * 않는 이유는, 그 소유자의 앞선 레코드까지 놓게 하는 근거가 되기 때문이다
   * (`web/lib/server/project.ts` 의 `resolveProjects`).
   */
  @Column({name: "revocation_time", type: "bigint", default: "0"})
  revocationTime: string;

  @Column({type: "boolean"})
  revocable: boolean;

  /** ABI 로 인코딩된 본문. `0x…` 16진 문자열 그대로 */
  @Column({type: "text"})
  data: string;

  @Column({name: "block_number", type: "bigint"})
  @Index("IDX_attestation_block")
  blockNumber: string;

  @Column({name: "log_index", type: "integer"})
  logIndex: number;

  @Column({name: "tx_hash", type: "varchar", length: 66})
  txHash: string;

  @Column({name: "indexed_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  indexedAt: Date;
}
