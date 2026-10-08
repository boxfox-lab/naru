// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {CampaignEscrow} from "../contracts/CampaignEscrow.sol";
import {CampaignEscrowUpgradeMock} from "./mocks/CampaignEscrowUpgradeMock.sol";
import {MockERC20, MockEAS, MockDojang} from "./mocks/Mocks.sol";

/**
 * @notice UUPS 업그레이드 안전성 검증
 * @dev 확인 대상: 초기화 봉인, 권한, 스토리지 보존, 진행 중 캠페인의 지급 연속성.
 */
contract UpgradeSafetyTest is Test {
    CampaignEscrow escrow;
    CampaignEscrow impl;
    MockERC20 token;
    MockEAS eas;
    MockDojang dojang;

    address owner = address(0xA11CE);
    address brand = address(0xB0B);
    address attestor = address(0xA77E);
    address alice = address(0xA1);
    address mallory = address(0xBAD);

    bytes32 constant DOJANG_ATTESTER_ID = keccak256("dojang.dojangattesterids.upbitkorea");
    bytes32 constant POST_SCHEMA = keccak256("PostProof");

    function setUp() public {
        token = new MockERC20();
        eas = new MockEAS();
        dojang = new MockDojang();

        impl = new CampaignEscrow();
        escrow = CampaignEscrow(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeCall(
                        CampaignEscrow.initialize, (address(eas), address(dojang), DOJANG_ATTESTER_ID, owner)
                    )
                )
            )
        );

        token.mint(brand, 1_000_000 ether);
        vm.prank(brand);
        token.approve(address(escrow), type(uint256).max);
    }

    function _term(uint128 price, uint128 budget) internal pure returns (CampaignEscrow.Term memory t) {
        t = CampaignEscrow.Term({
            schema: POST_SCHEMA,
            briefHash: bytes32(0),
            unitPrice: price,
            maxUnitsPerInfluencer: 0,
            requirePreApproval: false,
            budget: budget,
            spent: 0,
            verifier: address(0),
            retentionPeriod: 0
        });
    }

    function _createCampaign() internal returns (uint256 id) {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(500 ether, 5_000 ether);
        address[] memory none = new address[](0);
        vm.prank(brand);
        id = escrow.createCampaign(
            address(token),
            attestor,
            keccak256("rules"),
            uint64(block.timestamp) + 30 days,
            14 days,
            3 days,
            CampaignEscrow.Access.Open,
            CampaignEscrow.Eligibility(0, 0, 0, 0, bytes32(0), bytes32(0)),
            ts,
            none
        );
    }

    /*//////////////////////////////////////////////////////////////
                              INITIALIZATION
    //////////////////////////////////////////////////////////////*/

    /// @notice 구현체 자체는 초기화가 봉인되어 있어야 한다 (구현체 탈취 방지)
    function test_ImplementationInitializersDisabled() public {
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        impl.initialize(address(eas), address(dojang), DOJANG_ATTESTER_ID, mallory);
    }

    /// @notice 프록시는 한 번만 초기화된다
    function test_Revert_DoubleInitialize() public {
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        escrow.initialize(address(eas), address(dojang), DOJANG_ATTESTER_ID, mallory);
    }

    function test_InitializedState() public view {
        assertEq(address(escrow.eas()), address(eas));
        assertEq(address(escrow.dojang()), address(dojang));
        assertEq(escrow.dojangAttesterId(), DOJANG_ATTESTER_ID);
        assertEq(escrow.owner(), owner);
        assertEq(escrow.VERSION(), "0.7.0");
    }

    /*//////////////////////////////////////////////////////////////
                                UPGRADE
    //////////////////////////////////////////////////////////////*/

    function test_Revert_UpgradeByNonOwner() public {
        CampaignEscrowUpgradeMock v2 = new CampaignEscrowUpgradeMock();
        vm.prank(mallory);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, mallory));
        escrow.upgradeToAndCall(address(v2), "");
    }

    /// @notice 업그레이드 후에도 진행 중 캠페인의 상태와 잔액이 그대로 보존된다
    function test_UpgradePreservesCampaignState() public {
        uint256 id = _createCampaign();

        bytes32 uid = eas.push(
            POST_SCHEMA, alice, attestor, abi.encode(id, uint256(0), uint256(2), keccak256("snap")), bytes32(0), 0
        );
        escrow.pay(id, 0, uid);
        assertEq(token.balanceOf(alice), 1_000 ether);

        (address brandBefore,,,,,,,, bytes32 rulesBefore, uint128 fundedBefore, uint128 releasedBefore) = _campaign(id);

        CampaignEscrowUpgradeMock v2 = new CampaignEscrowUpgradeMock();
        vm.prank(owner);
        escrow.upgradeToAndCall(address(v2), "");

        // 구현체 주소가 실제로 교체됐다
        assertEq(_implementationOf(address(escrow)), address(v2));
        assertEq(CampaignEscrowUpgradeMock(address(escrow)).versionTag(), "v2");

        // 캠페인 상태 보존
        (address brandAfter,,,,,,,, bytes32 rulesAfter, uint128 fundedAfter, uint128 releasedAfter) = _campaign(id);
        assertEq(brandAfter, brandBefore, "brand preserved");
        assertEq(rulesAfter, rulesBefore, "rulesHash preserved");
        assertEq(fundedAfter, fundedBefore, "funded preserved");
        assertEq(releasedAfter, releasedBefore, "released preserved");
        assertEq(escrow.owner(), owner, "owner preserved");
        assertEq(address(escrow.eas()), address(eas), "eas wiring preserved");
        assertTrue(escrow.usedAttestation(uid), "replay guard preserved");
        assertEq(token.balanceOf(address(escrow)), 4_000 ether, "escrow balance untouched");

        // 새 스토리지 변수는 0에서 시작하며 기존 슬롯을 침범하지 않는다
        assertEq(CampaignEscrowUpgradeMock(address(escrow)).extraCounter(), 0);
        CampaignEscrowUpgradeMock(address(escrow)).bumpCounter();
        assertEq(CampaignEscrowUpgradeMock(address(escrow)).extraCounter(), 1);
        (,,,,,,,,, uint128 fundedFinal,) = _campaign(id);
        assertEq(fundedFinal, fundedBefore, "new var did not overwrite existing slot");
    }

    /// @notice 업그레이드 후에도 같은 캠페인에 계속 지급할 수 있다
    function test_PayoutContinuesAcrossUpgrade() public {
        uint256 id = _createCampaign();

        CampaignEscrowUpgradeMock v2 = new CampaignEscrowUpgradeMock();
        vm.prank(owner);
        escrow.upgradeToAndCall(address(v2), "");

        bytes32 uid = eas.push(
            POST_SCHEMA, alice, attestor, abi.encode(id, uint256(0), uint256(3), keccak256("snap")), bytes32(0), 0
        );
        escrow.pay(id, 0, uid);
        assertEq(token.balanceOf(alice), 1_500 ether, "pays after upgrade");
    }

    /*//////////////////////////////////////////////////////////////
                                HELPERS
    //////////////////////////////////////////////////////////////*/

    function _campaign(uint256 id)
        internal
        view
        returns (
            address brand_,
            uint64 deadline,
            CampaignEscrow.Access access,
            bool cancelled,
            uint8 termCount,
            address token_,
            uint32 claimGrace,
            uint32 disputeWindow,
            bytes32 rulesHash,
            uint128 funded,
            uint128 released
        )
    {
        address attestor_;
        (
            brand_,
            deadline,
            access,
            cancelled,
            termCount,
            token_,
            claimGrace,
            disputeWindow,
            attestor_,
            rulesHash,
            funded,
            released
        ) = escrow.campaigns(id);
    }

    function _implementationOf(address proxy) internal view returns (address) {
        return address(uint160(uint256(vm.load(proxy, ERC1967Utils.IMPLEMENTATION_SLOT))));
    }
}
