// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {MockToken} from "../contracts/MockToken.sol";

/**
 * @notice 정산 수단 대역 4종을 올린다 — USDT · USDC · WBTC · WETH.
 *
 * KRWx(=MockKRW)만 체인에 있어서, 광고주가 나머지를 고르면 예치가 화면 처리로
 * 떨어졌다("이 토큰은 GIWA Sepolia에 배포돼 있지 않습니다"). 정산 수단이 여럿이라는 게
 * 이 제품의 주장인데 실제로 쓸 수 있는 건 하나뿐이었다.
 *
 * 소수 자리는 실물과 맞춘다. USDT·USDC 6, WBTC 8, WETH 18.
 * `lib/fund.ts`가 체인에서 `decimals()`를 읽어 환산하므로 여기서 틀리면 금액이 틀어진다.
 *
 * 실행:
 *   PRIVATE_KEY=0x… forge script script/DeployTokens.s.sol:DeployTokens \
 *     --rpc-url https://sepolia-rpc.giwa.io --broadcast
 *
 * 출력된 주소를 `web/.env.local`과 `web/.env.example`에 넣는다.
 */
contract DeployTokens is Script {
    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        vm.startBroadcast(pk);

        MockToken usdt = new MockToken("Mock Tether USD", "USDT", 6);
        MockToken usdc = new MockToken("Mock USD Coin", "USDC", 6);
        MockToken wbtc = new MockToken("Mock Wrapped BTC", "WBTC", 8);
        MockToken weth = new MockToken("Mock Wrapped Ether", "WETH", 18);

        vm.stopBroadcast();

        console.log("NEXT_PUBLIC_USDT_ADDRESS=%s", address(usdt));
        console.log("NEXT_PUBLIC_USDC_ADDRESS=%s", address(usdc));
        console.log("NEXT_PUBLIC_WBTC_ADDRESS=%s", address(wbtc));
        console.log("NEXT_PUBLIC_WETH_ADDRESS=%s", address(weth));
    }
}
