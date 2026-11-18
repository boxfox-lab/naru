import {Injectable, Logger} from "@nestjs/common";
import {Cron, CronExpression} from "@nestjs/schedule";
import {parseEther, type Address} from "viem";
import {ALERT_DISCORD_TOKEN, ALERT_LOG_CHANNEL, ALERT_WORK_CHANNEL, ATTESTOR_ADDRESS, ATTESTOR_LOW_ETH} from "@config/env";
import {RpcService} from "@module/chain/rpc.service";
import {INITIAL_STATE, nextAlert, type AlertPost, type AlertState} from "./gas-alert";

/**
 * 어테스터 잔고를 10분마다 보고, 떨어지면 Discord 로 알린다 (`gas-alert.ts`).
 *
 * 상태는 메모리에만 둔다 — 재시작하면 아직 부족한 경우 #봇-로그에 한 번 더 뜬다. 배포마다 한 번이라 받아들인다.
 * 잔고를 못 읽은 틱은 건너뛴다 — RPC 가 흔들린 것을 가스 부족으로 알리지 않는다.
 */
@Injectable()
export class GasAlertService {
  private readonly logger = new Logger(GasAlertService.name);
  private state: AlertState = INITIAL_STATE;
  private readonly threshold = parseEther(ATTESTOR_LOW_ETH);

  constructor(private readonly rpc: RpcService) {
    if (!ALERT_DISCORD_TOKEN) this.logger.warn("ALERT_DISCORD_TOKEN 이 비어 있다 — 가스 경보를 로그로만 남긴다");
  }

  @Cron(CronExpression.EVERY_10_MINUTES, {name: "gas-alert"})
  async tick(): Promise<void> {
    let balance: bigint;
    try {
      balance = await this.rpc.client.getBalance({address: ATTESTOR_ADDRESS as Address});
    } catch (err) {
      this.logger.warn(`어테스터 잔고를 못 읽었다: ${(err as Error).message}`);
      return;
    }
    const {state, post} = nextAlert(this.state, balance, this.threshold, Date.now(), ATTESTOR_ADDRESS);
    this.state = state;
    if (post) await this.send(post);
  }

  private async send(post: AlertPost): Promise<void> {
    this.logger.warn(post.text.split("\n")[0]);
    if (!ALERT_DISCORD_TOKEN) return;
    const channel = post.channel === "work" ? ALERT_WORK_CHANNEL : ALERT_LOG_CHANNEL;
    try {
      const res = await fetch(`https://discord.com/api/v10/channels/${channel}/messages`, {
        method: "POST",
        signal: AbortSignal.timeout(10_000),
        headers: {authorization: `Bot ${ALERT_DISCORD_TOKEN}`, "content-type": "application/json"},
        body: JSON.stringify({content: post.text, allowed_mentions: {parse: []}}),
      });
      if (!res.ok) this.logger.error(`Discord 경보 실패 ${res.status}`);
    } catch (err) {
      this.logger.error(`Discord 경보 실패: ${(err as Error).message}`);
    }
  }
}
