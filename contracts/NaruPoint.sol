// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title NaruPoint (NPT)
 * @notice NARU 미션 보상 포인트. 총량 10억 개를 배포할 때 한 번만 발행하고, 더 발행하는 길은 없다.
 * @dev 옛 NPT(`MockToken`, 0x00B1…7B7B)는 누구나 `mint` 할 수 있어서 잔고에 아무 뜻이 없었다(MISSIONS.md).
 *      이 토큰은 발행 함수가 없다 — 총량이 체인에서 보이고 바뀌지 않는다. 순위는 여전히 에스크로 적립으로 센다.
 */
contract NaruPoint is ERC20 {
    uint256 public constant TOTAL_SUPPLY = 1_000_000_000 ether;

    /// @param holder 10억 개를 받을 지갑 (NARU 프로젝트 소유 지갑)
    constructor(address holder) ERC20("NARU Point", "NPT") {
        require(holder != address(0), "holder is zero");
        _mint(holder, TOTAL_SUPPLY);
    }
}
