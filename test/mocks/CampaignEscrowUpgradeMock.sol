// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CampaignEscrow} from "../../contracts/CampaignEscrow.sol";

/**
 * @notice 업그레이드 안전성 검증용 V2 목업.
 * @dev 상속으로 변수를 덧붙이면 부모 슬롯 뒤에만 배치되므로 append-only 규칙을 그대로 만족한다.
 *      실제 업그레이드에서도 이 형태(기존 레이아웃 보존 + 맨 뒤 추가)를 지켜야 한다.
 */
contract CampaignEscrowUpgradeMock is CampaignEscrow {
    uint256 public extraCounter;

    function bumpCounter() external {
        extraCounter += 1;
    }

    function versionTag() external pure returns (string memory) {
        return "v2";
    }
}
