import {BadRequestException, Controller, Get, Param, ParseIntPipe, Query} from "@nestjs/common";
import {AttestationQueryDto, ClaimQueryDto, LeaderboardQueryDto, PayoutQueryDto} from "./dto";
import {ReadService} from "./read.service";

/**
 * 색인된 데이터를 읽는 API.
 *
 * 인증이 없다. 전부 체인에 공개된 것을 모아 둔 것이고, 같은 값을 누구나 RPC 로
 * 직접 읽을 수 있다 — 색인기는 **빠르게** 읽게 하는 것뿐이다. 쓰기 경로는 미션 제출 하나뿐이고
 * 그건 `module/submission` 에 있다 (`backend/README.md`).
 */
@Controller("v1")
export class ReadController {
  constructor(private readonly read: ReadService) {}

  /** 색인이 어디까지 왔는지. 배포 확인용 */
  @Get("status")
  status() {
    return this.read.indexedAt();
  }

  @Get("leaderboard")
  leaderboard(@Query() q: LeaderboardQueryDto) {
    return this.read.leaderboard(q);
  }

  /** v1 지급 (`Paid`) 만. v2 적립은 `/v1/accruals` */
  @Get("payouts")
  payouts(@Query() q: PayoutQueryDto) {
    return this.read.payoutList(q);
  }

  /** v2 적립 (`Accrued`). `/v1/payouts` 와 같은 질의 · 같은 모양이다 */
  @Get("accruals")
  accruals(@Query() q: PayoutQueryDto) {
    return this.read.accrualList(q);
  }

  /** v2 받기 (`Claimed`) */
  @Get("claims")
  claims(@Query() q: ClaimQueryDto) {
    return this.read.claimList(q);
  }

  /**
   * 한 사람의 미션 진행 — `?who=0x…&campaigns=1000000,1000001`. web 진행 조회가 쓴다 (`progress.ts`).
   * 캠페인은 8개까지 — 프로젝트 페이지 하나가 보는 시즌 수보다 넉넉하다.
   */
  @Get("progress")
  progress(@Query("who") who: string, @Query("campaigns") campaigns: string) {
    if (typeof who !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(who)) throw new BadRequestException("who must be an address");
    const ids = String(campaigns ?? "")
      .split(",")
      .filter(Boolean)
      .map(Number);
    if (ids.length > 8 || !ids.every((n) => Number.isSafeInteger(n) && n >= 0)) throw new BadRequestException("campaigns must be up to 8 ids");
    return this.read.progress(who, [...new Set(ids)]);
  }

  @Get("joined/counts")
  joinedCounts() {
    return this.read.joinedCounts();
  }

  @Get("joined")
  joined(@Query("influencer") influencer: string) {
    return this.read.joinedBy(influencer ?? "");
  }

  /** 캠페인 상태 전부 — 예산 · 지출 · 자격 · 항목 (`campaign_state`). 색인기 틱마다 통째로 갱신된다 */
  @Get("campaigns")
  campaigns() {
    return this.read.campaignStateList();
  }

  @Get("campaigns/:id")
  campaign(@Param("id", ParseIntPipe) id: number) {
    return this.read.campaignState(id);
  }

  @Get("attestations")
  attestations(@Query() q: AttestationQueryDto) {
    return this.read.attestationList(q);
  }
}
