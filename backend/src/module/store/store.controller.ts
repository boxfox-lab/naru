import {Body, Controller, Get, HttpCode, Post, Query} from "@nestjs/common";
import {StoreService} from "./store.service";

/**
 * web 서버 상태 (MISSION-GAPS.md D2). 바깥에 안 열린다 — `127.0.0.1:3170` 이고 nginx 가 없다.
 * 몸통을 DTO 로 받지 않는 이유는 `SubmissionController` 와 같다 (`{ok:false, code}` 모양을 지킨다).
 */
@Controller("v1/store")
export class StoreController {
  constructor(private readonly store: StoreService) {}

  @Get("kv")
  get(@Query() q: Record<string, unknown>) {
    return this.store.get(q);
  }

  @Get("kv/list")
  list(@Query() q: Record<string, unknown>) {
    return this.store.list(q);
  }

  @Post("kv")
  @HttpCode(200)
  put(@Body() b: Record<string, unknown>) {
    return this.store.put(b ?? {});
  }

  @Post("kv/delete")
  @HttpCode(200)
  remove(@Body() b: Record<string, unknown>) {
    return this.store.remove(b ?? {});
  }

  @Post("kv/take")
  @HttpCode(200)
  take(@Body() b: Record<string, unknown>) {
    return this.store.take(b ?? {});
  }

  @Post("member")
  @HttpCode(200)
  add(@Body() b: Record<string, unknown>) {
    return this.store.addMember(b ?? {});
  }

  @Post("member/delete")
  @HttpCode(200)
  removeMember(@Body() b: Record<string, unknown>) {
    return this.store.removeMember(b ?? {});
  }

  @Get("member/count")
  count(@Query() q: Record<string, unknown>) {
    return this.store.countMembers(q);
  }
}
