import {Injectable, Logger, OnApplicationBootstrap} from "@nestjs/common";
import {Cron} from "@nestjs/schedule";
import {
  ESCROW_FROM_BLOCK,
  ESCROW_V2_FROM_BLOCK,
  INDEX_INTERVAL_S,
  MAX_BLOCKS_PER_TICK,
  SCHEMA_UIDS,
  SCHEMA_UIDS_V2,
} from "@config/env";
import {LockService} from "@shared/lock.service";
import {RpcService} from "@module/chain/rpc.service";
import {CampaignStateService} from "./campaign-state.service";
import {CursorService} from "./cursor.service";
import {EasIndexerService} from "./eas-indexer.service";
import {EscrowIndexerService} from "./escrow-indexer.service";
import {EscrowV2IndexerService} from "./escrow-v2-indexer.service";

/** 줄기 하나. 이름이 커서의 키이고 `/v1/status` 의 `cursors` · `backfilled` 키다 */
interface Stream {
  name: string;
  /** 이 줄기의 이벤트가 처음 나올 수 있는 블록. 바뀌면 커서를 버린다 */
  fromBlock: bigint;
  /** 무엇을 읽는지. 바뀌면 커서를 버린다 (`Cursor.scope`) */
  scope: string;
  work: (from: bigint, to: bigint) => Promise<void>;
}

/** 한 스트림을 한 번 전진시킨 결과 */
interface StepResult {
  stream: string;
  /** 이번 라운드에 더 전진하지 않는다 (머리까지 닿았거나 실패했다) */
  stop: boolean;
  /** 머리 블록까지 읽었다. **실패하면 거짓이다** */
  atHead: boolean;
}

/**
 * 색인기의 입구. 주기적으로 깨어나 새로 쌓인 블록만 읽는다.
 *
 * 스트림마다 커서가 따로 있다. 하나가 실패해도 다른 쪽은 전진한다 — 에스크로
 * 지급을 못 읽는 것과 EAS 를 못 읽는 것은 다른 고장이고, 묶으면 하나가
 * 나머지를 막는다.
 */
/** 캠페인 상태를 머리에서 이만큼 뒤에서 찍는다 (`snapshotCampaigns`) */
const SNAPSHOT_LAG = 5n;

@Injectable()
export class IndexerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IndexerService.name);

  /** 백필이 끝날 때까지 잠금을 쥐어야 하므로 틱 주기보다 훨씬 길게 잡는다 */
  private static readonly LOCK_TTL_MS = 10 * 60 * 1000;

  /**
   * 이번 라운드에 더 전진할 게 남았는가 — **루프 제어용이다.**
   * 남아 있으면 다음 틱을 기다리지 않고 바로 이어 돈다.
   */
  private moreWork = true;

  /**
   * 스트림별로 **백필이 한 번이라도 끝났는가** — **데이터 완전성용이다.**
   *
   * ⚠️ 위 `moreWork` 와 반드시 따로 둔다. 전에는 한 변수였는데, 실패했을 때도
   * "더 안 돈다" 는 뜻으로 참이 됐다 — 즉 **못 읽은 것이 다 읽은 것으로 보였다.**
   * 읽는 쪽이 이 값으로 "비어 있음을 사실로 믿어도 되는가" 를 판단하므로 섞이면
   * 백필 중인 빈 결과가 "프로젝트가 없다"(404) 로 나간다.
   *
   * ⚠️ **한 번 참이 되면 내리지 않는다(래치).** 처음엔 틱마다 덮어썼는데,
   * 그러면 쿼터로 틱 하나가 실패하는 것만으로 거짓이 되고 — **DB 에 데이터가
   * 그대로 있는데** 페이지가 30초 넘게 "못 읽음" 이 됐다. GIWA 쿼터는 상시
   * 흔들리므로 그건 사실상 상시 고장이다.
   *
   * 묻는 것은 "지금 머리에 붙어 있나" 가 아니라 **"비어 있음을 믿어도 되나"** 다.
   * 백필이 끝났으면 뒤에 오는 실패는 데이터를 비우지 않는다 — 몇 블록 낡게 할
   * 뿐이고, 얼마나 낡았는지는 `cursors` 가 그대로 보여 준다.
   */
  private readonly backfillDone = new Map<string, boolean>();

  /**
   * 스트림의 백필이 끝났는가. 읽기 API 가 응답에 같이 실어 보낸다 —
   * 받는 쪽이 빈 결과를 "없다" 로 읽어도 되는지 가리는 근거다.
   */
  get backfilled(): Record<string, boolean> {
    return Object.fromEntries(this.backfillDone);
  }

  constructor(
    private readonly rpc: RpcService,
    private readonly cursors: CursorService,
    private readonly escrow: EscrowIndexerService,
    private readonly escrowV2: EscrowV2IndexerService,
    private readonly eas: EasIndexerService,
    private readonly lock: LockService,
    private readonly campaigns: CampaignStateService,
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
      /*
       * 실패했으면 바로 이어 돌지 않는다 — 쿼터가 원인일 때 더 때리게 된다.
       * ⚠️ `backfillDone` 은 손대지 않는다. 아직 백필 중이면 거짓으로 남아
       * 읽는 쪽이 빈 결과를 사실로 받지 않고, 이미 끝났으면 참으로 남는다.
       */
      this.moreWork = false;
      return;
    }
    if (ran === null) {
      this.logger.debug("앞 틱이 아직 돌고 있다. 건너뛴다");
      return;
    }
    /* 백필 중이면 다음 틱을 기다리지 않고 바로 이어 간다 */
    if (this.moreWork) setImmediate(() => void this.tick());
  }

  private async run(): Promise<void> {
    const head = await this.rpc.head();
    const results: StepResult[] = [];
    /* 순서대로 돈다 — 동시에 돌리면 쿼터를 그만큼 빨리 친다 */
    for (const stream of this.streams()) results.push(await this.step(stream, head));

    const wasDone = results.every((r) => this.backfillDone.get(r.stream));
    /* 래치다 — 올리기만 한다. 내리면 뒤따르는 실패 한 번이 빈 결과로 보인다 */
    for (const r of results) if (r.atHead) this.backfillDone.set(r.stream, true);
    this.moreWork = !results.every((r) => r.stop);

    const nowDone = results.every((r) => r.atHead);
    if (nowDone && !wasDone) this.logger.log(`머리 블록(${head})까지 따라붙었다`);

    await this.snapshotCampaigns(head);
  }

  /**
   * 캠페인 상태를 머리 블록 기준으로 통째로 찍는다 (`CampaignStateService`). 로그 줄기와 달리 커서가 없다 —
   * 매번 전부 읽으니 이어 읽을 자리가 없다.
   *
   * ⚠️ 실패해도 던지지 않는다. 지난 장면이 표에 그대로 있고, 로그 줄기는 이미 커서를 옮겼다 — 여기서
   * 던지면 틱 전체가 실패로 기록돼 다음 틱을 늦춘다. `campaigns` 래치는 한 번이라도 찍혀야 올라간다.
   */
  private async snapshotCampaigns(head: bigint): Promise<void> {
    /*
     * 머리에서 몇 블록 뒤를 찍는다. GIWA RPC 는 한 주소 뒤에 높이가 다른 노드가 여럿이라(머리 번호가 요청마다
     * 앞뒤로 흔들린다), 머리 블록으로 `eth_call` 하면 그 블록이 아직 없는 노드가 빈 값(`0x`)을 준다 —
     * 2026-10-11 실측: 6번 중 1번, 배포 직후 틱 5번 중 3번이 `aggregate3 returned no data` 로 실패했다.
     * 블록이 1초라 몇 초 낡을 뿐이다.
     */
    const at = head > SNAPSHOT_LAG ? head - SNAPSHOT_LAG : head;
    try {
      const n = await this.campaigns.snapshot(at);
      if (!this.backfillDone.get("campaigns")) this.logger.log(`캠페인 상태 ${n}건을 찍었다 (블록 ${at})`);
      this.backfillDone.set("campaigns", true);
    } catch (err) {
      this.logger.error(`캠페인 상태를 못 읽었다. 지난 장면을 둔다: ${(err as Error).message.split("\n")[0]}`);
    }
  }

  /**
   * 이번 틱에 돌 줄기들.
   *
   * - `escrow` — v1 에스크로. **주소·시작 블록을 그대로 둔다** (바꾸면 v1 을 잃는다)
   * - `escrow-v2` — v2 에스크로. `ESCROW_V2_ADDRESS` 가 비면 없다
   * - `eas` — v1 때부터 쓰던 스키마
   * - `eas-v2` — v2 와 같이 등록한 스키마. v2 배포 블록부터 읽는다. 따로 두는
   *   이유는 `SCHEMA_UIDS_V2` 머리말 (`eas` 를 처음부터 다시 읽지 않게)
   *
   * 꺼진 줄기는 결과에도 안 넣는다 — `backfilled` 에 키가 없으면 읽는 쪽이
   * 거짓으로 본다(모르면 못 믿는다).
   */
  private streams(): Stream[] {
    const out: Stream[] = [
      {
        name: "escrow",
        fromBlock: ESCROW_FROM_BLOCK,
        scope: this.escrow.scope,
        work: async (from, to) => {
          const r = await this.escrow.index(from, to);
          if (r.paid || r.joined) {
            this.logger.log(`escrow ${from}~${to}: 지급 +${r.paid} · 참여 +${r.joined}`);
          }
        },
      },
    ];

    if (this.escrowV2.enabled) {
      out.push({
        name: "escrow-v2",
        fromBlock: ESCROW_V2_FROM_BLOCK,
        scope: this.escrowV2.scope,
        work: async (from, to) => {
          const r = await this.escrowV2.index(from, to);
          if (r.accrued || r.claimed || r.joined || r.extended) {
            this.logger.log(
              `escrow-v2 ${from}~${to}: 적립 +${r.accrued} · 받기 +${r.claimed} · 참여 +${r.joined} · 마감 늘림 +${r.extended}`,
            );
          }
        },
      });
    }

    const eas = (name: string, fromBlock: bigint, uids: Record<string, string>): void => {
      if (Object.keys(uids).length === 0) {
        /* `eas-v2` 는 v2 줄기처럼 선택이다 — 비어 있는 게 이상하지 않으므로 경고하지 않는다 */
        if (name === "eas") {
          this.logger.warn("색인할 EAS 스키마가 설정되지 않았다. eas 줄기를 건너뛴다");
        }
        return;
      }
      out.push({
        name,
        fromBlock,
        scope: EasIndexerService.scopeOf(uids),
        work: async (from, to) => {
          const r = await this.eas.index(uids, from, to);
          if (r.attested || r.revoked) {
            this.logger.log(`${name} ${from}~${to}: 어테스테이션 +${r.attested} · 철회 ${r.revoked}`);
          }
        },
      });
    };
    eas("eas", ESCROW_FROM_BLOCK, SCHEMA_UIDS);
    eas("eas-v2", ESCROW_V2_FROM_BLOCK, SCHEMA_UIDS_V2);

    return out;
  }

  /**
   * 한 스트림을 한 구간만큼 전진시킨다.
   *
   * `stop` = **이번 라운드에는 더 안 전진한다** (머리까지 닿았거나 실패했다).
   * 실패에도 `stop` 을 주는 것은 의도다 — 쿼터가 원인일 때 바로 이어 돌면
   * 더 때린다. 30초 뒤 크론이 같은 자리에서 다시 시도한다.
   *
   * `atHead` = **머리 블록까지 읽었다.** 실패하면 거짓이다. 이 둘을 한 값으로
   * 두면 못 읽은 것이 다 읽은 것으로 보인다 (`atHead` 필드 머리말).
   *
   * ⚠️ **읽기가 던지면 커서를 옮기지 않는다.** 못 읽은 구간을 읽은 것으로
   * 만들면 그 구간은 영구히 빈다 — 다시 올 기회가 없다. 다음 틱이 같은 자리에서
   * 다시 시도한다.
   *
   * `fromBlock` 은 줄기마다 다르다 — v2 줄기는 v2 배포 블록부터 읽는다.
   *
   * `scope` 는 이 스트림이 **무엇을 읽는지**다. 바뀌면 커서를 버리고 처음부터
   * 다시 읽는다 (`Cursor.scope`) — 스키마를 새로 추가했을 때 그 과거가
   * 조용히 빠지는 것을 막는다.
   */
  private async step(
    {name: stream, fromBlock, scope, work}: Stream,
    head: bigint,
  ): Promise<StepResult> {
    const win = await this.cursors.window(stream, fromBlock, scope, head, MAX_BLOCKS_PER_TICK);
    /* 읽을 구간이 없다 = 이미 머리를 넘어섰다 */
    if (!win) return {stream, stop: true, atHead: true};
    if (win.backfill) {
      this.logger.log(`${stream}: 백필 ${win.from}~${win.to} (머리 ${head})`);
    }
    try {
      await work(win.from, win.to);
    } catch (err) {
      this.logger.error(
        `${stream} ${win.from}~${win.to} 실패. 커서를 옮기지 않는다: ${(err as Error).message}`,
      );
      return {stream, stop: true, atHead: false};
    }
    await this.cursors.commit(stream, fromBlock, scope, win.to);
    const reachedHead = win.to >= head;
    return {stream, stop: reachedHead, atHead: reachedHead};
  }
}
