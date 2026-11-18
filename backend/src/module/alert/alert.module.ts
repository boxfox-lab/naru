import {Module} from "@nestjs/common";
import {ChainModule} from "@module/chain/chain.module";
import {GasAlertService} from "./gas-alert.service";

@Module({
  imports: [ChainModule],
  providers: [GasAlertService],
})
export class AlertModule {}
