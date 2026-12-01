// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {CampaignEscrowV2} from "../contracts/CampaignEscrowV2.sol";

/**
 * @notice 노출된 옛 광고주 키(0x0E26)의 캠페인을 새 광고주로 옮기는 업그레이드(2.2.0 · migrateBrand)를 포크에서 시험한다.
 * @dev 실행: NEW_BRAND=0x… forge test --match-contract GiwaBrandMigration --fork-url https://sepolia-rpc.giwa.io -vv
 *      확인할 것 ① 업그레이드 전후 저장값이 그대로다 ② 소유자만 · `from` 이 맞는 캠페인만 옮긴다
 *      ③ 옮긴 뒤 옛 키는 광고주 권한이 없고 새 광고주가 다 한다(마감 연장 · 회수) ④ 돈 · 적립 합계는 그대로다
 */
contract GiwaBrandMigrationTest is Test {
    CampaignEscrowV2 constant PROXY = CampaignEscrowV2(0x431333FF1FacB1224b30d13155FAc87Adf468Aa0);
    address constant LEGACY = 0x0E260345BAACF04437775dD407DD63e05772f4a1;
    bytes32 constant IMPL_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    address owner;
    address newBrand;
    uint256[] ids;

    modifier onlyGiwa() {
        if (block.chainid != 91342) return;
        _;
    }

    function setUp() public {
        if (block.chainid != 91342) return;
        owner = PROXY.owner();
        newBrand = vm.envOr("NEW_BRAND", makeAddr("newBrand"));
        uint256 next = PROXY.nextCampaignId();
        for (uint256 id = PROXY.FIRST_CAMPAIGN_ID(); id < next; ++id) {
            if (PROXY.campaigns(id).brand == LEGACY) ids.push(id);
        }
    }

    /// @dev 광고주를 뺀 캠페인 전부 + 항목 + 토큰별 미지급 합
    function _snapshot(bool withBrand) internal view returns (bytes32 h) {
        for (uint256 i; i < ids.length; ++i) {
            CampaignEscrowV2.Campaign memory c = PROXY.campaigns(ids[i]);
            if (!withBrand) c.brand = address(0);
            bytes memory t;
            for (uint256 j; j < c.termCount; ++j) t = abi.encode(t, PROXY.terms(ids[i], j));
            h = keccak256(abi.encode(h, c, t, PROXY.eligibility(ids[i]), PROXY.owed(c.token)));
        }
        h = keccak256(abi.encode(h, PROXY.nextCampaignId(), PROXY.domainSeparator(), PROXY.owner()));
    }

    function _upgrade() internal {
        CampaignEscrowV2 next = new CampaignEscrowV2();
        vm.prank(LEGACY);
        vm.expectRevert();
        PROXY.upgradeToAndCall(address(next), "");
        vm.prank(owner);
        PROXY.upgradeToAndCall(address(next), "");
        assertEq(address(uint160(uint256(vm.load(address(PROXY), IMPL_SLOT)))), address(next));
        assertEq(PROXY.VERSION(), "2.2.0");
    }

    function test_MigrateLegacyBrand() public onlyGiwa {
        assertGt(ids.length, 0, "no legacy campaigns");
        emit log_named_uint("legacy campaigns", ids.length);

        bytes32 full = _snapshot(true);
        _upgrade();
        assertEq(_snapshot(true), full, "storage changed across upgrade");

        bytes32 noBrand = _snapshot(false);

        /* 소유자만 */
        vm.prank(LEGACY);
        vm.expectRevert();
        PROXY.migrateBrand(ids, LEGACY, newBrand);

        /* from 이 다르면 못 옮긴다 — 프로젝트 지갑 캠페인(#1000026)을 LEGACY 로 지목해도 거절 */
        uint256[] memory other = new uint256[](1);
        other[0] = 1_000_026;
        vm.prank(owner);
        vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
        PROXY.migrateBrand(other, LEGACY, newBrand);

        /* 0 주소 · 같은 주소 거절 */
        vm.prank(owner);
        vm.expectRevert(CampaignEscrowV2.BadRecipient.selector);
        PROXY.migrateBrand(ids, LEGACY, address(0));

        vm.prank(owner);
        PROXY.migrateBrand(ids, LEGACY, newBrand);

        for (uint256 i; i < ids.length; ++i) assertEq(PROXY.campaigns(ids[i]).brand, newBrand);
        assertEq(_snapshot(false), noBrand, "money/terms changed by migration");

        /* 두 번 옮기려 하면 from 이 안 맞는다 */
        vm.prank(owner);
        vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
        PROXY.migrateBrand(ids, LEGACY, newBrand);

        for (uint256 i; i < ids.length; ++i) {
            uint256 id = ids[i];
            CampaignEscrowV2.Campaign memory c = PROXY.campaigns(id);
            bool live = block.timestamp < c.deadline;
            bool refundable = block.timestamp >= uint256(c.deadline) + c.claimGrace;

            /* 옛 키는 광고주 권한이 없다 */
            vm.startPrank(LEGACY);
            vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
            PROXY.refundUnreleased(id);
            vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
            PROXY.dispute(id, address(1));
            vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
            PROXY.extendDeadline(id, c.deadline + 1 days);
            vm.stopPrank();

            /* 새 광고주가 한다 */
            if (live && !c.cancelled) {
                vm.prank(newBrand);
                PROXY.extendDeadline(id, c.deadline + 1 days);
                assertEq(PROXY.campaigns(id).deadline, c.deadline + 1 days);
            }
            uint256 remaining = uint256(c.funded) - c.accrued - c.refunded;
            if (refundable && !c.cancelled && remaining > 0) {
                uint256 before = IERC20(c.token).balanceOf(newBrand);
                vm.prank(newBrand);
                PROXY.refundUnreleased(id);
                assertEq(IERC20(c.token).balanceOf(newBrand) - before, remaining, "refund went elsewhere");
                emit log_named_uint("refunded to new brand, campaign", id);
            }
        }
    }
}
