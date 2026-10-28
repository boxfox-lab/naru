import {Body, Controller, Get, HttpCode, Post, Query} from "@nestjs/common";
import {SubmissionService} from "./submission.service";

/**
 * 미션 제출. 이 서버의 **유일한 쓰기 경로**다 (나머지는 전부 체인을 색인한 읽기).
 *
 * 몸통을 DTO 클래스로 받지 않는다. 전역 `ValidationPipe` 가 끼어들면 오류가 Nest 기본 모양으로
 * 나가는데, web 은 `{ok:false, code}` 의 `code` 로 화면 문구를 고른다. 검사는 서비스가 한다.
 */
@Controller("v1/submissions")
export class SubmissionController {
  constructor(private readonly submissions: SubmissionService) {}

  /** 중복 제출도 200 이다 (`duplicate: true`) — 다시 눌러도 오류가 아니다 */
  @Post()
  @HttpCode(200)
  submit(@Body() body: unknown) {
    return this.submissions.submit(body);
  }

  /** 넘김 · 되돌림 — 프로젝트 지갑 서명 (MISSION-GAPS.md C2) */
  @Post("decide")
  @HttpCode(200)
  decide(@Body() body: unknown) {
    return this.submissions.decide(body);
  }

  /** 공개 읽기. 링크는 어차피 공개 게시물이다 */
  @Get()
  list(@Query() query: Record<string, unknown>) {
    return this.submissions.list(query);
  }
}
