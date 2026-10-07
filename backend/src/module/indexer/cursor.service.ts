import {Injectable, Logger} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import {Repository} from "typeorm";
import {Cursor} from "@entity";
import {REORG_OVERLAP} from "@config/env";

/** 색인 한 번이 읽을 구간 */
export interface Window {
  from: bigint;
  to: bigint;
  /** 이 구간 앞은 DB 에 없다 — 처음부터 다시 읽는 중이다 */
  backfill: boolean;
}

@Injectable()
export class CursorService {
  private readonly logger = new Logger(CursorService.name);

  constructor(
    @InjectRepository(Cursor)
    private readonly cursors: Repository<Cursor>,
  ) {}

  /**
   * 이번에 읽을 구간을 정한다.
   *
   * 커서가 있으면 **꼬리를 겹쳐** 다시 읽는다 (재조직 대비). 겹친 로그는 DB 의
   * 유니크 제약이 걸러낸다 — `(tx_hash, log_index)` 가 같으면 같은 로그다.
   *
   * `maxBlocks` 로 한 번에 전진할 양을 끊는다. 백필을 한 틱에 다 하면 잠금을
   * 그만큼 오래 쥐고, 중간에 죽으면 아무것도 안 남는다.
   */
  async window(
    stream: string,
    fromBlock: bigint,
    scope: string,
    head: bigint,
    maxBlocks: bigint,
  ): Promise<Window | null> {
    const prev = await this.cursors.findOne({where: {stream}});

    /*
     * ⚠️ 시작 블록이 달라졌으면(설정 변경·재배포) 커서를 못 믿는다. 앞으로 당긴
     * 구간이 DB 에 없기 때문이다. web 의 `getLogsCached` 와 같은 판단이다.
     */
    const movedStart = prev && BigInt(prev.fromBlock) !== fromBlock;
    /*
     * ⚠️ 읽는 대상이 달라졌으면 같은 이유로 못 믿는다. 스키마를 새로 추가하면
     * 커서는 이미 머리에 있어서 그 스키마의 과거를 영영 안 읽는다 (`Cursor.scope`).
     */
    const movedScope = prev && prev.scope !== scope;

    const stale = movedStart || movedScope;
    if (movedStart) {
      this.logger.warn(
        `${stream}: 시작 블록이 ${prev!.fromBlock} → ${fromBlock} 로 바뀌었다. 처음부터 다시 읽는다`,
      );
    }
    if (movedScope) {
      this.logger.warn(
        `${stream}: 읽는 대상이 바뀌었다. 처음부터 다시 읽는다\n  전: ${prev!.scope || "(빈 값)"}\n  후: ${scope}`,
      );
    }

    let from: bigint;
    let backfill: boolean;
    if (!prev || stale) {
      from = fromBlock;
      backfill = true;
    } else {
      const last = BigInt(prev.lastBlock);
      from = last > REORG_OVERLAP ? last - REORG_OVERLAP + 1n : fromBlock;
      backfill = false;
    }

    if (from > head) return null;
    const to = from + maxBlocks - 1n > head ? head : from + maxBlocks - 1n;
    return {from, to, backfill};
  }

  /** 읽기가 **끝까지 성공한 뒤에만** 부른다. 실패한 구간을 읽은 것으로 만들지 않는다 */
  async commit(stream: string, fromBlock: bigint, scope: string, lastBlock: bigint): Promise<void> {
    await this.cursors.upsert(
      {
        stream,
        fromBlock: fromBlock.toString(),
        scope,
        lastBlock: lastBlock.toString(),
        updatedAt: new Date(),
      },
      ["stream"],
    );
  }

  all(): Promise<Cursor[]> {
    return this.cursors.find({order: {stream: "ASC"}});
  }
}
