import {Column, Entity, PrimaryColumn} from "typeorm";

/**
 * 어디까지 읽었는지. **이 한 줄이 색인기의 전부다.**
 *
 * 이게 없으면 조회 구간이 계속 자란다. GIWA 는 1초 블록이라 한 달에 260만
 * 블록씩 벌어지고, `eth_getLogs` 는 1만 블록까지만 받으므로 전체 이력이 580덩이다.
 * 요청 쿼터가 24초에 162건이라 한 번에 끝낼 수 없다 — 그래서 순위표가
 * 8초 안에 못 그려지고 "순위를 못 읽음" 으로 굳었다 (2026-10-06 실배포).
 *
 * 커서가 있으면 30초 폴링은 30블록, 즉 **요청 한 건**이다. 영구히.
 */
@Entity("cursor")
export class Cursor {
  /** 조회를 구분하는 이름. `escrow` · `eas` */
  @PrimaryColumn({type: "varchar", length: 64})
  stream: string;

  /**
   * 이 커서가 전제한 시작 블록.
   *
   * ⚠️ **달라지면 커서를 믿지 않는다.** 시작 블록을 앞으로 당기는 설정 변경
   * (`ESCROW_FROM_BLOCK`)이 있었다면 그 사이 구간이 DB 에 없다. 비교해서
   * 다르면 처음부터 다시 읽는다 — `web` 의 `getLogsCached` 가 하던 것과 같다.
   */
  @Column({name: "from_block", type: "bigint"})
  fromBlock: string;

  /** 여기까지 읽었다 (포함). 다음은 `lastBlock - REORG_OVERLAP + 1` 부터 겹쳐 읽는다 */
  @Column({name: "last_block", type: "bigint"})
  lastBlock: string;

  @Column({name: "updated_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  updatedAt: Date;
}
