import {Module} from "@nestjs/common";
import {TypeOrmModule} from "@nestjs/typeorm";
import {KvEntry, StoreMember} from "@entity";
import {StoreController} from "./store.controller";
import {StoreService} from "./store.service";

@Module({
  imports: [TypeOrmModule.forFeature([KvEntry, StoreMember])],
  controllers: [StoreController],
  providers: [StoreService],
})
export class StoreModule {}
