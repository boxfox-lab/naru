// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {CampaignEscrow} from "../contracts/CampaignEscrow.sol";
import {MockERC20, MockEAS, MockDojang} from "./mocks/Mocks.sol";

contract CampaignEscrowTest is Test {
    CampaignEscrow escrow;
    MockERC20 token;
    MockEAS eas;
    MockDojang dojang;

    address owner = address(0xA11CE);
    address brand = address(0xB0B);
    address attestor = address(0xA77E);
    address alice = address(0xA1);
    address bob = address(0xB1);

    bytes32 constant DOJANG_ATTESTER_ID = keccak256("dojang.dojangattesterids.upbitkorea");
    bytes32 constant POST_SCHEMA = keccak256("PostProof");
    bytes32 constant CONV_SCHEMA = keccak256("ConversionProof");
    bytes32 constant CRED_SCHEMA = keccak256("InfluencerCredential");
    bytes32 constant PREAPP_SCHEMA = keccak256("ContentPreApproval");
    bytes32 constant VIOL_SCHEMA = keccak256("RetentionViolation");
    bytes32 constant BRIEF = keccak256("brief-v1");

    uint64 constant DEADLINE = 30 days;
    uint32 constant GRACE = 14 days;

    function setUp() public {
        token = new MockERC20();
        eas = new MockEAS();
        dojang = new MockDojang();
        escrow = _deployProxy(owner);

        vm.startPrank(owner);
        escrow.setCredentialConfig(CRED_SCHEMA, attestor);
        escrow.setPreApprovalSchema(PREAPP_SCHEMA);
        escrow.setViolationSchema(VIOL_SCHEMA);
        vm.stopPrank();

        token.mint(brand, 1_000_000 ether);
        vm.prank(brand);
        token.approve(address(escrow), type(uint256).max);
    }

    /*//////////////////////////////////////////////////////////////
                                HELPERS
    //////////////////////////////////////////////////////////////*/

    /// @dev 프로덕션과 동일하게 ERC-1967 프록시 뒤에 구현체를 놓는다.
    function _deployProxy(address owner_) internal returns (CampaignEscrow) {
        CampaignEscrow impl = new CampaignEscrow();
        bytes memory data =
            abi.encodeCall(CampaignEscrow.initialize, (address(eas), address(dojang), DOJANG_ATTESTER_ID, owner_));
        return CampaignEscrow(address(new ERC1967Proxy(address(impl), data)));
    }

    function _term(bytes32 schema, uint128 price, uint120 maxUnits, uint128 budget)
        internal
        pure
        returns (CampaignEscrow.Term memory t)
    {
        t = CampaignEscrow.Term({
            schema: schema,
            briefHash: bytes32(0),
            unitPrice: price,
            maxUnitsPerInfluencer: maxUnits,
            requirePreApproval: false,
            budget: budget,
            spent: 0,
            verifier: address(0),
            retentionPeriod: 0
        });
    }

    function _emptyElig() internal pure returns (CampaignEscrow.Eligibility memory) {
        return CampaignEscrow.Eligibility(0, 0, 0, 0, bytes32(0), bytes32(0));
    }

    function _createOpen(CampaignEscrow.Term[] memory ts) internal returns (uint256 id) {
        address[] memory none = new address[](0);
        vm.prank(brand);
        id = escrow.createCampaign(
            address(token),
            attestor,
            keccak256("rules"),
            uint64(block.timestamp) + DEADLINE,
            GRACE,
            3 days,
            CampaignEscrow.Access.Open,
            _emptyElig(),
            ts,
            none
        );
    }

    /// @dev 성과 어테스테이션 (공통 프리픽스: campaignId, termId, units, snapshotHash)
    function _proof(bytes32 schema, address to, uint256 cid, uint256 tid, uint256 units, bytes32 refUID)
        internal
        returns (bytes32)
    {
        return eas.push(schema, to, attestor, abi.encode(cid, tid, units, keccak256("snap")), refUID, 0);
    }

    /*//////////////////////////////////////////////////////////////
                              CORE FLOW
    //////////////////////////////////////////////////////////////*/

    function test_CreateCampaign_LocksFunds() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);

        uint256 id = _createOpen(ts);

        assertEq(token.balanceOf(address(escrow)), 5_000 ether, "escrow funded");
        (,,,,,,,,,, uint128 funded,) = escrow.campaigns(id);
        assertEq(funded, 5_000 ether);
    }

    function test_Pay_FixedTerm() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        bytes32 uid = _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0));
        escrow.pay(id, 0, uid);

        assertEq(token.balanceOf(alice), 500 ether, "fixed payout");
    }

    function test_Pay_PerUnit() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(CONV_SCHEMA, 10 ether, 0, 5_000 ether); // 전환당 10, 무제한
        uint256 id = _createOpen(ts);

        bytes32 uid = _proof(CONV_SCHEMA, alice, id, 0, 37, bytes32(0));
        escrow.pay(id, 0, uid);

        assertEq(token.balanceOf(alice), 370 ether, "37 conversions x 10");
    }

    function test_Pay_MultipleTerms_Composite() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](2);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 1_000 ether); // 게시 정액
        ts[1] = _term(CONV_SCHEMA, 10 ether, 0, 2_000 ether); // 전환 성과
        uint256 id = _createOpen(ts);

        escrow.pay(id, 0, _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0)));
        escrow.pay(id, 1, _proof(CONV_SCHEMA, alice, id, 1, 25, bytes32(0)));

        assertEq(token.balanceOf(alice), 500 ether + 250 ether, "composite campaign");
    }

    /*//////////////////////////////////////////////////////////////
                                 CAPS
    //////////////////////////////////////////////////////////////*/

    function test_PerInfluencerCap_Truncates() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(CONV_SCHEMA, 10 ether, 5, 5_000 ether); // 1인 최대 5건
        uint256 id = _createOpen(ts);

        escrow.pay(id, 0, _proof(CONV_SCHEMA, alice, id, 0, 100, bytes32(0)));
        assertEq(token.balanceOf(alice), 50 ether, "capped at 5 units");

        bytes32 uid2 = _proof(CONV_SCHEMA, alice, id, 0, 1, bytes32(0));
        vm.expectRevert(CampaignEscrow.UnitCapReached.selector);
        escrow.pay(id, 0, uid2);
    }

    function test_TermBudget_Truncates() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(CONV_SCHEMA, 10 ether, 0, 100 ether); // 예산 100 = 10건분
        uint256 id = _createOpen(ts);

        escrow.pay(id, 0, _proof(CONV_SCHEMA, alice, id, 0, 50, bytes32(0)));
        assertEq(token.balanceOf(alice), 100 ether, "truncated to budget");

        bytes32 uid2 = _proof(CONV_SCHEMA, bob, id, 0, 1, bytes32(0));
        vm.expectRevert(CampaignEscrow.TermBudgetExhausted.selector);
        escrow.pay(id, 0, uid2);
    }

    /*//////////////////////////////////////////////////////////////
                            ATTESTATION GUARDS
    //////////////////////////////////////////////////////////////*/

    function test_Revert_ReplayAttestation() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        bytes32 uid = _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0));
        escrow.pay(id, 0, uid);

        vm.expectRevert(CampaignEscrow.AttestationReused.selector);
        escrow.pay(id, 0, uid);
    }

    function test_Revert_UntrustedAttester() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        bytes32 uid = eas.push(
            POST_SCHEMA, alice, address(0xBAD), abi.encode(id, uint256(0), uint256(1), bytes32(0)), bytes32(0), 0
        );

        vm.expectRevert(CampaignEscrow.UntrustedAttester.selector);
        escrow.pay(id, 0, uid);
    }

    function test_Revert_ScopeMismatch() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        // 다른 campaignId를 담은 어테스테이션
        bytes32 uid = _proof(POST_SCHEMA, alice, id + 99, 0, 1, bytes32(0));

        vm.expectRevert(CampaignEscrow.ScopeMismatch.selector);
        escrow.pay(id, 0, uid);
    }

    function test_Revert_RevokedAttestation() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        bytes32 uid = _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0));
        eas.revoke(uid);

        vm.expectRevert(CampaignEscrow.AttestationRevoked.selector);
        escrow.pay(id, 0, uid);
    }

    /*//////////////////////////////////////////////////////////////
                              PRE-APPROVAL
    //////////////////////////////////////////////////////////////*/

    /* ── 시간 창 불변식 ──────────────────────────────────────────
       claimGrace는 성과 증명이 늦게 오는 인플루언서를 위한 보호다.
       브랜드가 이걸 꺼거나, 동결로 우회해 회수하지 못하게 막는다. */

    function _createWindows(uint32 grace, uint32 dispute) internal returns (uint256) {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(bytes32("s"), 1e18, 0, 100e18);
        address[] memory none = new address[](0);
        vm.prank(brand);
        return escrow.createCampaign(
            address(token),
            attestor,
            keccak256("rules"),
            uint64(block.timestamp) + DEADLINE,
            grace,
            dispute,
            CampaignEscrow.Access.Open,
            _emptyElig(),
            ts,
            none
        );
    }

    function test_RevertWhen_ClaimGraceIsZero() public {
        vm.expectRevert(CampaignEscrow.GraceTooShort.selector);
        _createWindows(0, 0);
    }

    function test_RevertWhen_ClaimGraceBelowFloor() public {
        /* expectRevert는 "다음 호출"에 걸린다. 뷰 호출을 먼저 끝내 둔다 */
        uint32 floor = escrow.MIN_CLAIM_GRACE();
        vm.expectRevert(CampaignEscrow.GraceTooShort.selector);
        _createWindows(floor - 1, 0);
    }

    /// @dev 동결 후 회수 경로 차단. dispute가 지급 창까지 열려 있으면 안 된다
    function test_RevertWhen_DisputeWindowOutlivesGrace() public {
        vm.expectRevert(CampaignEscrow.DisputeOutlivesGrace.selector);
        _createWindows(7 days, 7 days);
        vm.expectRevert(CampaignEscrow.DisputeOutlivesGrace.selector);
        _createWindows(7 days, 8 days);
    }

    function test_WindowsAtBoundaryAreAccepted() public {
        uint32 floor = escrow.MIN_CLAIM_GRACE();
        uint256 id = _createWindows(floor, floor - 1);
        assertGt(id + 1, 0); // 생성만 되면 된다 — 경계값이 거부되지 않는 것이 요점이다
    }

    function _createWithBrief() internal returns (uint256 id) {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = CampaignEscrow.Term({
            schema: POST_SCHEMA,
            briefHash: BRIEF,
            unitPrice: 500 ether,
            maxUnitsPerInfluencer: 1,
            requirePreApproval: true,
            budget: 5_000 ether,
            spent: 0,
            verifier: address(0),
            retentionPeriod: 0
        });
        id = _createOpen(ts);
    }

    function test_Revert_PreApprovalRequired() public {
        uint256 id = _createWithBrief();
        bytes32 uid = _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0)); // refUID 없음

        vm.expectRevert(CampaignEscrow.PreApprovalRequired.selector);
        escrow.pay(id, 0, uid);
    }

    function test_Revert_BriefMismatch() public {
        uint256 id = _createWithBrief();
        bytes32 wrongApproval = eas.push(
            PREAPP_SCHEMA,
            alice,
            attestor,
            abi.encode(keccak256("other-brief"), keccak256("draft"), alice),
            bytes32(0),
            0
        );
        bytes32 uid = _proof(POST_SCHEMA, alice, id, 0, 1, wrongApproval);

        vm.expectRevert(CampaignEscrow.BriefMismatch.selector);
        escrow.pay(id, 0, uid);
    }

    function test_PreApproval_HappyPath() public {
        uint256 id = _createWithBrief();
        bytes32 approval =
            eas.push(PREAPP_SCHEMA, alice, attestor, abi.encode(BRIEF, keccak256("draft"), alice), bytes32(0), 0);
        bytes32 uid = _proof(POST_SCHEMA, alice, id, 0, 1, approval);

        escrow.pay(id, 0, uid);
        assertEq(token.balanceOf(alice), 500 ether, "paid with valid pre-approval");
    }

    /*//////////////////////////////////////////////////////////////
                          REPUTATION GATING
    //////////////////////////////////////////////////////////////*/

    function _credential(address who, uint32 score, bytes32 cat, uint32 catCount, uint64 followers, bytes32 platform)
        internal
        returns (bytes32)
    {
        return eas.push(
            CRED_SCHEMA,
            who,
            attestor,
            abi.encode(who, score, cat, catCount, followers, platform, uint64(block.timestamp), keccak256("root")),
            bytes32(0),
            0
        );
    }

    function _createReputation(CampaignEscrow.Eligibility memory e) internal returns (uint256 id) {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        address[] memory none = new address[](0);
        vm.prank(brand);
        id = escrow.createCampaign(
            address(token),
            attestor,
            keccak256("rules"),
            uint64(block.timestamp) + DEADLINE,
            GRACE,
            3 days,
            CampaignEscrow.Access.Reputation,
            e,
            ts,
            none
        );
    }

    function test_Reputation_JoinAndPay() public {
        CampaignEscrow.Eligibility memory e =
            CampaignEscrow.Eligibility(38_000, 3, 50_000, 30 days, bytes32("beauty"), bytes32("instagram"));
        uint256 id = _createReputation(e);

        bytes32 cred = _credential(alice, 38_500, bytes32("beauty"), 5, 120_000, bytes32("instagram"));
        escrow.joinCampaign(id, cred);
        assertTrue(escrow.joined(id, alice));

        escrow.pay(id, 0, _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0)));
        assertEq(token.balanceOf(alice), 500 ether);
    }

    function test_Revert_ScoreTooLow() public {
        CampaignEscrow.Eligibility memory e = CampaignEscrow.Eligibility(38_000, 0, 0, 0, bytes32(0), bytes32(0));
        uint256 id = _createReputation(e);

        bytes32 cred = _credential(alice, 36_500, bytes32(0), 0, 0, bytes32(0));
        vm.expectRevert(CampaignEscrow.ScoreTooLow.selector);
        escrow.joinCampaign(id, cred);
    }

    function test_Revert_FollowersTooLow() public {
        CampaignEscrow.Eligibility memory e = CampaignEscrow.Eligibility(0, 0, 100_000, 0, bytes32(0), bytes32(0));
        uint256 id = _createReputation(e);

        bytes32 cred = _credential(alice, 40_000, bytes32(0), 0, 9_000, bytes32(0));
        vm.expectRevert(CampaignEscrow.FollowersTooLow.selector);
        escrow.joinCampaign(id, cred);
    }

    function test_Revert_NotJoined() public {
        CampaignEscrow.Eligibility memory e = _emptyElig();
        uint256 id = _createReputation(e);

        bytes32 uid = _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0));
        vm.expectRevert(CampaignEscrow.NotEligible.selector);
        escrow.pay(id, 0, uid);
    }

    function test_Revert_CredentialStale() public {
        CampaignEscrow.Eligibility memory e = CampaignEscrow.Eligibility(0, 0, 0, 1 days, bytes32(0), bytes32(0));
        uint256 id = _createReputation(e);

        bytes32 cred = _credential(alice, 40_000, bytes32(0), 0, 0, bytes32(0));
        vm.warp(block.timestamp + 2 days);

        vm.expectRevert(CampaignEscrow.CredentialStale.selector);
        escrow.joinCampaign(id, cred);
    }

    /*//////////////////////////////////////////////////////////////
                           RETENTION VIOLATION
    //////////////////////////////////////////////////////////////*/

    function test_RetentionViolation_Freezes() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](2);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 1_000 ether);
        ts[1] = _term(CONV_SCHEMA, 10 ether, 0, 2_000 ether);
        uint256 id = _createOpen(ts);

        // 게시 보수는 이미 지급됨
        escrow.pay(id, 0, _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0)));
        assertEq(token.balanceOf(alice), 500 ether);

        // 이후 무단 삭제 감지 → 위반 기록
        bytes32 viol = eas.push(
            VIOL_SCHEMA,
            alice,
            attestor,
            abi.encode(id, uint256(0), uint64(block.timestamp + 365 days), uint64(block.timestamp), keccak256("evi")),
            bytes32(0),
            0
        );
        vm.prank(attestor);
        escrow.freezeForViolation(id, 0, viol);

        assertTrue(escrow.frozen(id, alice), "payout frozen by violation");

        // 잔여 Term 지급이 동결된다
        bytes32 uid2 = _proof(CONV_SCHEMA, alice, id, 1, 10, bytes32(0));
        vm.expectRevert(CampaignEscrow.Frozen.selector);
        escrow.pay(id, 1, uid2);
    }

    function test_UnfreezeAfterFalsePositive() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 1_000 ether);
        uint256 id = _createOpen(ts);

        bytes32 viol = eas.push(
            VIOL_SCHEMA,
            alice,
            attestor,
            abi.encode(id, uint256(0), uint64(0), uint64(block.timestamp), bytes32(0)),
            bytes32(0),
            0
        );
        vm.prank(attestor);
        escrow.freezeForViolation(id, 0, viol);
        assertTrue(escrow.frozen(id, alice));

        vm.prank(owner);
        escrow.unfreeze(id, alice);
        assertFalse(escrow.frozen(id, alice), "false positive cleared");
    }

    /*//////////////////////////////////////////////////////////////
                          DISPUTE · REFUND · DOJANG
    //////////////////////////////////////////////////////////////*/

    function test_Dispute_IsolatesSingleInfluencer() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        vm.prank(brand);
        escrow.dispute(id, alice);

        bytes32 uidA = _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0));
        vm.expectRevert(CampaignEscrow.Frozen.selector);
        escrow.pay(id, 0, uidA);

        // bob은 영향 없음 — 부분 홀드
        escrow.pay(id, 0, _proof(POST_SCHEMA, bob, id, 0, 1, bytes32(0)));
        assertEq(token.balanceOf(bob), 500 ether, "other influencer unaffected");
    }

    function test_RefundAfterDeadline() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        escrow.pay(id, 0, _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0)));

        vm.warp(block.timestamp + DEADLINE + GRACE + 1);
        uint256 before = token.balanceOf(brand);
        vm.prank(brand);
        escrow.refundUnreleased(id);

        assertEq(token.balanceOf(brand) - before, 4_500 ether, "unreleased refunded");
    }

    /// @notice 🔴 핵심: deadline이 지나도 유예기간 동안은 브랜드가 회수할 수 없다
    function test_Revert_RefundDuringGracePeriod() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        vm.warp(block.timestamp + DEADLINE + 1); // deadline은 지났지만 유예기간 중

        vm.prank(brand);
        vm.expectRevert(CampaignEscrow.GraceNotElapsed.selector);
        escrow.refundUnreleased(id);
    }

    /// @notice 🔴 핵심: 귀속 윈도우 때문에 늦게 나온 성과도 유예기간 안에는 지급된다
    function test_LateClaimWithinGracePeriod() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(CONV_SCHEMA, 10 ether, 0, 5_000 ether);
        uint256 id = _createOpen(ts);

        vm.warp(block.timestamp + DEADLINE + 7 days); // 마감 후 7일, 유예기간 내

        escrow.pay(id, 0, _proof(CONV_SCHEMA, alice, id, 0, 20, bytes32(0)));
        assertEq(token.balanceOf(alice), 200 ether, "late conversion still paid");
    }

    /// @notice 유예기간이 끝나면 지급 창구도 닫힌다
    function test_Revert_ClaimAfterGracePeriod() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(CONV_SCHEMA, 10 ether, 0, 5_000 ether);
        uint256 id = _createOpen(ts);

        vm.warp(block.timestamp + DEADLINE + GRACE + 1);

        bytes32 uid = _proof(CONV_SCHEMA, alice, id, 0, 20, bytes32(0));
        vm.expectRevert(CampaignEscrow.ClaimWindowClosed.selector);
        escrow.pay(id, 0, uid);
    }

    /// @notice paused는 신규 캠페인만 막고 진행 중 지급은 계속된다
    function test_Paused_BlocksCreationOnly() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        vm.prank(owner);
        escrow.setPaused(true);

        // 신규 생성은 차단
        address[] memory none = new address[](0);
        vm.prank(brand);
        vm.expectRevert(CampaignEscrow.Paused.selector);
        escrow.createCampaign(
            address(token),
            attestor,
            keccak256("r"),
            uint64(block.timestamp) + DEADLINE,
            GRACE,
            3 days,
            CampaignEscrow.Access.Open,
            _emptyElig(),
            ts,
            none
        );

        // 기존 캠페인 지급은 계속 동작
        escrow.pay(id, 0, _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0)));
        assertEq(token.balanceOf(alice), 500 ether, "existing payout unaffected");
    }

    /// @notice unitPrice=0 프라이버시 모드 — 단가를 온체인에 두지 않고 금액을 어테스테이션으로 전달
    function test_PrivacyMode_AmountFromAttestation() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(CONV_SCHEMA, 0, 0, 5_000 ether); // unitPrice = 0
        uint256 id = _createOpen(ts);

        // units 자리에 금액을 담는다
        escrow.pay(id, 0, _proof(CONV_SCHEMA, alice, id, 0, 777 ether, bytes32(0)));
        assertEq(token.balanceOf(alice), 777 ether, "amount taken from attestation");
    }

    /// @notice 진행 중 캠페인에 항목 추가 — 기존 Term은 불변, 추가만 가능
    function test_AddTerm() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 1_000 ether);
        uint256 id = _createOpen(ts);

        vm.prank(brand);
        uint256 termId = escrow.addTerm(id, _term(CONV_SCHEMA, 10 ether, 0, 2_000 ether));
        assertEq(termId, 1);

        (,,,,,,,,,, uint128 funded,) = escrow.campaigns(id);
        assertEq(funded, 3_000 ether, "budget grew");

        escrow.pay(id, 1, _proof(CONV_SCHEMA, alice, id, 1, 30, bytes32(0)));
        assertEq(token.balanceOf(alice), 300 ether, "new term pays");
    }

    /// @notice 예산 증액 — 소진 후에도 늦게 온 성과를 지급할 수 있어야 한다
    function test_TopUp_AllowsLateClaimAfterBudgetExhausted() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(CONV_SCHEMA, 10 ether, 0, 100 ether); // 10건분
        uint256 id = _createOpen(ts);

        escrow.pay(id, 0, _proof(CONV_SCHEMA, alice, id, 0, 10, bytes32(0)));

        bytes32 uid = _proof(CONV_SCHEMA, bob, id, 0, 5, bytes32(0));
        vm.expectRevert(CampaignEscrow.TermBudgetExhausted.selector);
        escrow.pay(id, 0, uid);

        // 유예기간 중 증액 허용
        vm.warp(block.timestamp + DEADLINE + 1);
        vm.prank(brand);
        escrow.topUp(id, 0, 50 ether);

        escrow.pay(id, 0, uid);
        assertEq(token.balanceOf(bob), 50 ether, "late claim paid after top-up");
    }

    function test_Revert_AddTermAfterDeadline() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 1_000 ether);
        uint256 id = _createOpen(ts);

        vm.warp(block.timestamp + DEADLINE + 1);
        vm.prank(brand);
        vm.expectRevert(CampaignEscrow.DeadlinePassed.selector);
        escrow.addTerm(id, _term(CONV_SCHEMA, 10 ether, 0, 100 ether));
    }

    function test_Revert_AddTermNotBrand() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 1_000 ether);
        uint256 id = _createOpen(ts);

        vm.expectRevert(CampaignEscrow.NotBrand.selector);
        escrow.addTerm(id, _term(CONV_SCHEMA, 10 ether, 0, 100 ether));
    }

    function test_Revert_RefundBeforeDeadline() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        vm.prank(brand);
        vm.expectRevert(CampaignEscrow.GraceNotElapsed.selector);
        escrow.refundUnreleased(id);
    }

    function test_DojangGating() public {
        vm.prank(owner);
        escrow.setRequireVerifiedBrand(true);

        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        address[] memory none = new address[](0);

        vm.prank(brand);
        vm.expectRevert(CampaignEscrow.BrandNotVerified.selector);
        escrow.createCampaign(
            address(token),
            attestor,
            keccak256("rules"),
            uint64(block.timestamp) + DEADLINE,
            GRACE,
            3 days,
            CampaignEscrow.Access.Open,
            _emptyElig(),
            ts,
            none
        );

        // Dojang Verified Address 발급 후에는 통과
        dojang.setVerified(brand, DOJANG_ATTESTER_ID, true);
        uint256 id = _createOpen(ts);
        assertEq(id, 0);
    }

    /*//////////////////////////////////////////////////////////////
                        참여 자격 회수 (크리덴셜 revoke)
    //////////////////////////////////////////////////////////////*/

    /// @notice 참여 근거 크리덴셜이 revoke되면 자격이 사라지고 이후 지급이 막힌다
    function test_RevokeJoin_AfterCredentialRevoked() public {
        CampaignEscrow.Eligibility memory e = CampaignEscrow.Eligibility(38_000, 0, 0, 0, bytes32(0), bytes32(0));
        uint256 id = _createReputation(e);

        bytes32 cred = _credential(alice, 39_000, bytes32(0), 0, 0, bytes32(0));
        escrow.joinCampaign(id, cred);
        assertTrue(escrow.joined(id, alice));
        assertEq(escrow.joinCredential(id, alice), cred);

        // 크리덴셜이 유효한 동안에는 축출할 수 없다 (임의 축출 방지)
        vm.expectRevert(CampaignEscrow.CredentialStillValid.selector);
        escrow.revokeJoin(id, alice);

        // 사후 사기 발견 → 평판 엔진이 크리덴셜을 revoke
        eas.revoke(cred);
        escrow.revokeJoin(id, alice); // permissionless
        assertFalse(escrow.joined(id, alice), "join revoked");

        bytes32 uid = _proof(POST_SCHEMA, alice, id, 0, 1, bytes32(0));
        vm.expectRevert(CampaignEscrow.NotEligible.selector);
        escrow.pay(id, 0, uid);
    }

    /*//////////////////////////////////////////////////////////////
                              설정 검증 · 방어
    //////////////////////////////////////////////////////////////*/

    /// @notice 사전승인은 EAS refUID 체인 위에서만 성립한다. 커스텀 verifier와의 조합은 거부된다
    function test_Revert_PreApprovalWithCustomVerifier() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        ts[0].requirePreApproval = true;
        ts[0].verifier = address(0xDEAD);

        address[] memory none = new address[](0);
        vm.prank(brand);
        vm.expectRevert(CampaignEscrow.IncompatibleTermConfig.selector);
        escrow.createCampaign(
            address(token),
            attestor,
            keccak256("rules"),
            uint64(block.timestamp) + DEADLINE,
            GRACE,
            3 days,
            CampaignEscrow.Access.Open,
            _emptyElig(),
            ts,
            none
        );
    }

    /// @notice 프리픽스보다 짧은 data는 거부한다 — mload가 배열 경계를 넘어 읽는 것을 막는다
    function test_Revert_MalformedAttestation() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        // campaignId, termId 만 담아 units 워드가 없다 (64바이트)
        bytes32 uid = eas.push(POST_SCHEMA, alice, attestor, abi.encode(id, uint256(0)), bytes32(0), 0);

        vm.expectRevert(CampaignEscrow.MalformedAttestation.selector);
        escrow.pay(id, 0, uid);
    }

    function test_Revert_UnknownTerm() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts);

        bytes32 uid = _proof(POST_SCHEMA, alice, id, 1, 1, bytes32(0));
        vm.expectRevert(CampaignEscrow.UnknownTerm.selector);
        escrow.pay(id, 1, uid);

        vm.prank(brand);
        vm.expectRevert(CampaignEscrow.UnknownTerm.selector);
        escrow.topUp(id, 1, 100 ether);
    }

    /// @notice 브랜드의 동결 권한은 무기한이 아니다 — deadline + disputeWindow까지만
    function test_Revert_DisputeAfterWindow() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        ts[0] = _term(POST_SCHEMA, 500 ether, 1, 5_000 ether);
        uint256 id = _createOpen(ts); // disputeWindow = 3 days

        vm.warp(block.timestamp + DEADLINE + 3 days + 1);

        vm.prank(brand);
        vm.expectRevert(CampaignEscrow.DisputeWindowClosed.selector);
        escrow.dispute(id, alice);
    }

    /// @notice 예산 절삭 시 지급액과 수량이 정확히 대응해야 한다 (나머지를 얹지 않는다)
    function test_TermBudget_TruncationKeepsUnitAccountingExact() public {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](1);
        // 예산 25가 단가 10의 배수가 아니다
        ts[0] = _term(CONV_SCHEMA, 10 ether, 0, 25 ether);
        uint256 id = _createOpen(ts);

        escrow.pay(id, 0, _proof(CONV_SCHEMA, alice, id, 0, 10, bytes32(0)));

        // 2건분(20)만 지급되고 5는 남는다. 나머지를 얹으면 units 회계가 어긋난다
        assertEq(token.balanceOf(alice), 20 ether, "amount == units x unitPrice");
        assertEq(escrow.unitsClaimed(id, 0, alice), 2, "units match amount exactly");

        (,,,,,, uint128 spent,,) = escrow.terms(id, 0);
        assertEq(spent, 20 ether, "spent matches paid amount");
    }
}
