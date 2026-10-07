import {Injectable, Logger, OnApplicationBootstrap} from "@nestjs/common";
import {Cron} from "@nestjs/schedule";
import {ESCROW_FROM_BLOCK, INDEX_INTERVAL_S, MAX_BLOCKS_PER_TICK} from "@config/env";
import {LockService} from "@shared/lock.service";
import {RpcService} from "@module/chain/rpc.service";
import {CursorService} from "./cursor.service";
import {EasIndexerService} from "./eas-indexer.service";
import {EscrowIndexerService} from "./escrow-indexer.service";

/**
 * 색인기의 입구. 주기적으로 깨어나 새로 쌓인 블록만 읽는다.
 *
 * 스트림마다 커서가 따로 있다. 하나가 실패해도 다른 쪽은 전진한다 — 에스크로
 * 지급을 못 읽는 것과 EAS 를 못 읽는 것은 다른 고장이고, 묶으면 하나가
 * 나머지를 막는다.
 */
@Injectable()
export class IndexerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IndexerService.name);

  /** 백필이 끝날 때까지 잠금을 쥐어야 하므로 틱 주기보다 훨씬 길게 잡는다 */
  private static readonly LOCK_TTL_MS = 10 * 60 * 1000;

  /** 백필이 남아 있는가. 남아 있으면 다음 틱을 기다리지 않고 바로 이어 돈다 */
  private caughtUp = false;

  constructor(
    private readonly rpc: RpcService,
    private readonly cursors: CursorService,
    private readonly escrow: EscrowIndexerService,
    private readonly eas: EasIndexerService,
    private readonly lock: LockService,
  ) {}

  /**
   * 뜨자마자 한 번 돌린다.
   *
   * ⚠️ **기다리지 않고, 던지지도 않는다.** Nest 는 이 훅을 `app.listen()` 안에서
   * 부른다 — 여기서 예외가 올라가면 **`listen()` 에 닿지 못해 포트를 안 연다.**
   * 그런데 프로세스는 살아 있어서 PM2 가 `online` 으로 보고 재시작하지 않는다.
   * 부팅 순간 GIWA 가 쿼터로 `eth_blockNumber` 를 거절한 것만으로 서비스가
   * 영구히 죽었다 (2026-10-07 실측: `connection refused`, PM2 는 online).
   *
   * 색인은 30초 뒤 크론이 다시 한다. 포트를 먼저 여는 게 맞다 — 그 사이 들어온
   * 읽기는 `cursors` 가 비어 있는 것으로 "아직 색인 전" 임을 알 수 있다.
   */
  onApplicationBootstrap(): void {
    void this.tick();
  }

  @Cron(`*/${INDEX_INTERVAL_S} * * * * *`, {name: "index"})
  async tick(): Promise<void> {
    /*
     * ⚠️ 이 메서드는 던지지 않는다. 크론이 부를 때 던지면 처리되지 않은 거절이
     * 되고, 아래 `setImmediate` 재귀에서는 프로세스를 죽인다.
     */
    let ran: void | null;
    try {
      ran = await this.lock.run("indexer", IndexerService.LOCK_TTL_MS, () => this.run());
    } catch (err) {
      this.logger.error(`색인 틱 실패. 다음 주기에 다시 한다: ${(err as Error).message}`);
      /* 실패했으면 바로 이어 돌지 않는다 — 쿼터가 원인일 때 더 때리게 된다 */
      this.caughtUp = true;
      return;
    }
    if (ran === null) {
      this.logger.debug("앞 틱이 아직 돌고 있다. 건너뛴다");
      return;
    }
    /* 백필 중이면 다음 틱을 기다리지 않고 바로 이어 간다 */
    if (!this.caughtUp) setImmediate(() => void this.tick());
  }

  private async run(): Promise<void> {
    const head = await this.rpc.head();
    const reached: boolean[] = [];

    reached.push(
      await this.step("escrow", head, async (from, to) => {
        const r = await this.escrow.index(from, to);
        if (r.paid || r.joined) {
          this.logger.log(`escrow ${from}~${to}: 지급 +${r.paid} · 참여 +${r.joined}`);
        }
      }),
    );

    if (this.eas.enabled) {
      reached.push(
        await this.step("eas", head, async (from, to) => {
          const r = await this.eas.index(from, to);
          if (r.attested || r.revoked) {
            this.logger.log(
              `eas ${from}~${to}: 어테스테이션 +${r.attested} · 철회 ${r.revoked}`,
            );
          }
        }),
      );
    } else {
      this.logger.warn("색인할 EAS 스키마가 설정되지 않았다. eas 스트림을 건너뛴다");
    }

    const wasCaughtUp = this.caughtUp;
    this.caughtUp = reached.every(Boolean);
    if (this.caughtUp && !wasCaughtUp) this.logger.log(`머리 블록(${head})까지 따라붙었다`);
  }

  /**
   * 한 스트림을 한 구간만큼 전진시킨다.
   *
   * `true` = **이번 라운드에는 더 안 전진한다** (머리까지 닿았거나 실패했다).
   * 실패에도 `true` 를 주는 것은 의도다 — 쿼터가 원인일 때 바로 이어 돌면
   * 더 때린다. 30초 뒤 크론이 같은 자리에서 다시 시도한다.
   *
   * ⚠️ **읽기가 던지면 커서를 옮기지 않는다.** 못 읽은 구간을 읽은 것으로
   * 만들면 그 구간은 영구히 빈다 — 다시 올 기회가 없다. 다음 틱이 같은 자리에서
   * 다시 시도한다.
   */
  private async step(
    stream: string,
    head: bigint,
    work: (from: bigint, to: bigint) => Promise<void>,
  ): Promise<boolean> {
    const win = await this.cursors.window(stream, ESCROW_FROM_BLOCK, head, MAX_BLOCKS_PER_TICK);
    if (!win) return true;
    if (win.backfill) {
      this.logger.log(`${stream}: 백필 ${win.from}~${win.to} (머리 ${head})`);
    }
    try {
      await work(win.from, win.to);
    } catch (err) {
      this.logger.error(
        `${stream} ${win.from}~${win.to} 실패. 커서를 옮기지 않는다: ${(err as Error).message}`,
      );
      return true;
    }
    await this.cursors.commit(stream, ESCROW_FROM_BLOCK, win.to);
    return win.to >= head;
  }
}
