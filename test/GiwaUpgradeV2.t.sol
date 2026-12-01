// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {CampaignEscrowV2} from "../contracts/CampaignEscrowV2.sol";

/**
 * @notice 배포된 v2 프록시를 포크에서 새 구현으로 올려 본다 (MISSION-GAPS.md C1 · `extendDeadline`).
 * @dev 실행: forge test --match-contract GiwaUpgradeV2 --fork-url https://sepolia-rpc.giwa.io
 *      프록시는 버리지 않는다 — 스키마 리졸버가 프록시에 묶여 있다 (DEPLOY.md). 구현만 바꾸므로 확인할 것은
 *      ① 소유자만 올릴 수 있다 ② 올려도 저장값(캠페인 · 적립 · 잔고 · 다음 번호)이 그대로다 ③ 새 함수가 돈다.
 */
contract GiwaUpgradeV2Test is Test {
    CampaignEscrowV2 constant PROXY = CampaignEscrowV2(0x431333FF1FacB1224b30d13155FAc87Adf468Aa0);
    /// @dev 소유자는 바뀐다(2026-11-10 키 교체) — 고정값 대신 체인에서 읽는다
    address OWNER;

    function setUp() public {
        if (block.chainid == 91342) OWNER = PROXY.owner();
    }
    /// @dev 미션 캠페인(NARU · NPT) — 2026-11-05 마감
    uint256 constant LIVE = 1_000_000;
    bytes32 constant IMPL_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    modifier onlyGiwa() {
        if (block.chainid != 91342) return;
        _;
    }

    function _snapshot() internal view returns (bytes32) {
        CampaignEscrowV2.Campaign memory c = PROXY.campaigns(LIVE);
        bytes memory terms;
        for (uint256 i; i < c.termCount; ++i) {
            terms = abi.encode(terms, PROXY.terms(LIVE, i));
        }
        return keccak256(
            abi.encode(
                c,
                terms,
                PROXY.eligibility(LIVE),
                PROXY.nextCampaignId(),
                PROXY.owed(c.token),
                PROXY.trustedAttestor(c.attestor),
                PROXY.domainSeparator()
            )
        );
    }

    function test_UpgradeKeepsLiveStateAndExtends() public onlyGiwa {
        bytes32 before = _snapshot();
        CampaignEscrowV2.Campaign memory c = PROXY.campaigns(LIVE);
        address oldImpl = address(uint160(uint256(vm.load(address(PROXY), IMPL_SLOT))));

        CampaignEscrowV2 next = new CampaignEscrowV2();

        /* 소유자가 아니면 못 올린다 */
        vm.prank(c.brand);
        vm.expectRevert();
        PROXY.upgradeToAndCall(address(next), "");

        vm.prank(OWNER);
        PROXY.upgradeToAndCall(address(next), "");
        assertEq(address(uint160(uint256(vm.load(address(PROXY), IMPL_SLOT)))), address(next));
        assertTrue(oldImpl != address(next));
        assertEq(PROXY.VERSION(), "2.2.0");
        assertEq(PROXY.owner(), OWNER);
        assertEq(_snapshot(), before, "storage changed across upgrade");

        /* 새 함수 — 광고주만, 늦추기만 */
        uint64 later = c.deadline + 14 days;
        vm.prank(OWNER);
        vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
        PROXY.extendDeadline(LIVE, later);

        if (block.timestamp < c.deadline) {
            vm.prank(c.brand);
            vm.expectRevert(CampaignEscrowV2.DeadlineNotLater.selector);
            PROXY.extendDeadline(LIVE, c.deadline);

            vm.expectEmit(true, false, false, true, address(PROXY));
            emit CampaignEscrowV2.DeadlineExtended(LIVE, c.deadline, later);
            vm.prank(c.brand);
            PROXY.extendDeadline(LIVE, later);
            assertEq(PROXY.campaigns(LIVE).deadline, later);
        }
    }
}
