import {Global, Module} from "@nestjs/common";
import {CacheService} from "./cache.service";
import {LockService} from "./lock.service";

@Global()
@Module({
  providers: [LockService, CacheService],
  exports: [LockService, CacheService],
})
export class SharedModule {}
