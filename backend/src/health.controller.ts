import {Controller, Get} from "@nestjs/common";
import {DataSource} from "typeorm";

@Controller()
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  /** 살아 있는가. 의존 서비스는 안 본다 — PM2 재시작 판단에 쓴다 */
  @Get("health")
  health() {
    return {status: "ok"};
  }

  /** 받을 수 있는가. DB 가 없으면 읽기 API 가 전부 틀린 값을 낸다 */
  @Get("health/ready")
  async ready() {
    await this.dataSource.query("SELECT 1");
    return {status: "ok", database: "up"};
  }
}
