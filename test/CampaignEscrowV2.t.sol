// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {CampaignEscrowV2} from "../contracts/CampaignEscrowV2.sol";
import {Attestation} from "../contracts/CampaignEscrow.sol";
import {MockERC20, FeeToken, Wallet1271} from "./mocks/Mocks.sol";
import {ResolverEAS} from "./mocks/ResolverEAS.sol";

/// @notice 받을 때 다시 들어오는 토큰 — 재진입 방어 확인용
contract ReentrantToken is MockERC20 {
    CampaignEscrowV2 public target;
    bool public armed;

    function arm(CampaignEscrowV2 t) external {
        target = t;
        armed = true;
    }

    function transfer(address to, uint256 amount) public override returns (bool) {
        if (armed) {
            armed = false;
            target.claim(address(this), to);
        }
        return super.transfer(to, amount);
    }
}

contract CampaignEscrowV2Test is Test {
    CampaignEscrowV2 escrow;
    ResolverEAS eas;
    MockERC20 token;
    MockERC20 token2;

    address owner = address(0xA11CE);
    address brand = address(0xB0B);
    address attestor = address(0xA77);
    address mallory = address(0xBAD);
    uint256 aliceKey = 0xA1;
    address alice;
    address bob = address(0xB2);

    bytes32 joinSchema;
    bytes32 perfSchema;
    bytes32 preSchema;
    bytes32 violSchema;

    uint256 cid; // 평판 모집: 0 게시(500, 1인 1) · 1 초대 상한 2 · 2 초대 무제한 · 3 단가 0
    uint64 deadline;

    function setUp() public {
        alice = vm.addr(aliceKey);
        eas = new ResolverEAS();
        CampaignEscrowV2 impl = new CampaignEscrowV2();
        escrow = CampaignEscrowV2(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(CampaignEscrowV2.initialize, (address(eas), owner))))
        );

        joinSchema = eas.register("join", address(escrow), false);
        perfSchema = eas.register("perf", address(escrow), false);
        preSchema = eas.register("pre", address(0), true);
        violSchema = eas.register("viol", address(0), true);
        vm.startPrank(owner);
        escrow.setSchemaKind(joinSchema, CampaignEscrowV2.SchemaKind.Join);
        escrow.setSchemaKind(perfSchema, CampaignEscrowV2.SchemaKind.Perf);
        escrow.setPreApprovalSchema(preSchema);
        escrow.setViolationSchema(violSchema);
        escrow.setTrustedAttestor(attestor, true);
        vm.stopPrank();

        token = new MockERC20();
        token2 = new MockERC20();
        token.mint(brand, 1_000_000 ether);
        token2.mint(brand, 1_000_000 ether);
        vm.startPrank(brand);
        token.approve(address(escrow), type(uint256).max);
        token2.approve(address(escrow), type(uint256).max);
        vm.stopPrank();

        deadline = uint64(block.timestamp + 28 days);
        cid = _create(address(token), CampaignEscrowV2.Access.Reputation, _missionTerms(), new address[](0));
    }

    /* ─────────────────────────── helpers ─────────────────────────── */

    function _term(uint128 price, uint120 cap, uint128 budget, bool pre, bytes32 brief)
        internal
        pure
        returns (CampaignEscrowV2.Term memory)
    {
        return CampaignEscrowV2.Term({
            briefHash: brief,
            unitPrice: price,
            maxUnitsPerInfluencer: cap,
            requirePreApproval: pre,
            budget: budget,
            spent: 0,
            retentionPeriod: 0
        });
    }

    function _missionTerms() internal pure returns (CampaignEscrowV2.Term[] memory t) {
        t = new CampaignEscrowV2.Term[](4);
        t[0] = _term(500, 1, 5_000, false, 0);
        t[1] = _term(500, 2, 10_000, false, 0);
        t[2] = _term(500, 0, 10_000, false, 0);
        t[3] = _term(0, 0, 1_000, false, 0);
    }

    function _create(
        address tok,
        CampaignEscrowV2.Access access,
        CampaignEscrowV2.Term[] memory t,
        address[] memory allow
    ) internal returns (uint256) {
        vm.prank(brand);
        return escrow.createCampaign(
            tok,
            attestor,
            keccak256("rules"),
            deadline,
            14 days,
            3 days,
            access,
            CampaignEscrowV2.Eligibility({
                minScore: 0, minCategoryCount: 0, minFollowers: 10, category: 0, platform: bytes32("X")
            }),
            t,
            allow
        );
    }

    function _joinData(uint256 c, uint64 followers) internal pure returns (bytes memory) {
        return abi.encode(c, uint32(0), bytes32(0), uint32(0), followers, bytes32("X"));
    }

    function _join(uint256 c, address who) internal {
        vm.prank(attestor);
        eas.attest(joinSchema, who, false, 0, _joinData(c, 100));
    }

    function _perf(uint256 c, uint256 termId, uint256 units, bytes32 work) internal pure returns (bytes memory) {
        return abi.encode(c, termId, units, work, bytes32(0), bytes32(0), uint256(0), uint8(1), uint64(0));
    }

    function _accrue(uint256 c, uint256 termId, address who, uint256 units, bytes32 work) internal returns (bytes32) {
        vm.prank(attestor);
        return eas.attest(perfSchema, who, false, 0, _perf(c, termId, units, work));
    }

    /* ─────────────────────────── 기본 흐름 ─────────────────────────── */

    function test_IdsStartAtOneMillion() public view {
        assertEq(cid, 1_000_000);
        assertEq(escrow.nextCampaignId(), 1_000_001);
    }

    function test_JoinAccrueClaim() public {
        _join(cid, alice);
        assertTrue(escrow.joined(cid, alice));
        _accrue(cid, 0, alice, 1, "post:1");
        assertEq(escrow.claimable(alice, address(token)), 500);
        assertEq(escrow.owed(address(token)), 500);
        assertEq(escrow.campaigns(cid).accrued, 500);

        vm.prank(alice);
        escrow.claim(address(token), bob);
        assertEq(token.balanceOf(bob), 500);
        assertEq(escrow.claimable(alice, address(token)), 0);
        assertEq(escrow.owed(address(token)), 0);
    }

    function test_BalancesArePerToken() public {
        uint256 c2 = _create(address(token2), CampaignEscrowV2.Access.Reputation, _missionTerms(), new address[](0));
        _join(cid, alice);
        _join(c2, alice);
        _accrue(cid, 0, alice, 1, "a");
        _accrue(c2, 0, alice, 1, "a"); // workId 는 캠페인마다 따로다
        assertEq(escrow.claimable(alice, address(token)), 500);
        assertEq(escrow.claimable(alice, address(token2)), 500);
        vm.prank(alice);
        escrow.claim(address(token2), alice);
        assertEq(token2.balanceOf(alice), 500);
        assertEq(escrow.claimable(alice, address(token)), 500);
    }

    /* ─────────────────────────── 리졸버 경계 (CRITICAL) ─────────────────────────── */

    function test_ResolverRejectsDirectCalls() public {
        Attestation memory fake = Attestation({
            uid: bytes32(uint256(1)),
            schema: perfSchema,
            time: uint64(block.timestamp),
            expirationTime: 0,
            revocationTime: 0,
            refUID: 0,
            recipient: mallory,
            attester: attestor,
            revocable: false,
            data: _perf(cid, 3, 1_000, "x")
        });
        vm.prank(mallory);
        vm.expectRevert(CampaignEscrowV2.NotEAS.selector);
        escrow.attest(fake);
    }

    function test_ForeignSchemaPointingAtUsIsRejected() public {
        bytes32 rogue = eas.register("rogue-perf", address(escrow), false);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.UnknownSchema.selector);
        eas.attest(rogue, alice, false, 0, _perf(cid, 3, 1_000, "x"));
    }

    function test_ForeignAttesterIsRejected() public {
        _join(cid, mallory);
        vm.prank(mallory);
        vm.expectRevert(CampaignEscrowV2.UntrustedAttester.selector);
        eas.attest(perfSchema, mallory, false, 0, _perf(cid, 3, 1_000, "x"));
        // 위임 발급도 서명자가 발급자다
        vm.expectRevert(CampaignEscrowV2.UntrustedAttester.selector);
        eas.attestAs(mallory, joinSchema, mallory, false, 0, _joinData(cid, 100), 0);
    }

    function test_RevocableRequestOrRevokeIsRejected() public {
        _join(cid, alice);
        vm.prank(attestor);
        vm.expectRevert(ResolverEAS.Irrevocable.selector);
        eas.attest(perfSchema, alice, true, 0, _perf(cid, 0, 1, "x"));

        bytes32 uid = _accrue(cid, 0, alice, 1, "x");
        vm.expectRevert(ResolverEAS.Irrevocable.selector);
        eas.revoke(uid);
        // EAS 가 철회 요청을 넘겨도 리졸버가 막는다
        Attestation memory a = eas.getAttestation(uid);
        vm.prank(address(eas));
        vm.expectRevert(CampaignEscrowV2.Irrevocable.selector);
        escrow.revoke(a);
    }

    function test_ExpiringAttestationIsRejected() public {
        _join(cid, alice);
        vm.expectRevert(CampaignEscrowV2.AttestationExpired.selector);
        eas.attestAs(attestor, perfSchema, alice, false, 0, _perf(cid, 0, 1, "x"), uint64(block.timestamp + 1 days));
    }

    function test_ResolverIsNotPayable() public {
        assertFalse(escrow.isPayable());
    }

    /* ─────────────────────────── 참여 ─────────────────────────── */

    function test_JoinChecksThresholdAndDeadline() public {
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.FollowersTooLow.selector);
        eas.attest(joinSchema, alice, false, 0, _joinData(cid, 9));

        _join(cid, alice);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.AlreadyJoined.selector);
        eas.attest(joinSchema, alice, false, 0, _joinData(cid, 100));

        vm.warp(deadline);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.DeadlinePassed.selector);
        eas.attest(joinSchema, bob, false, 0, _joinData(cid, 100));
    }

    function test_AccrueNeedsJoinOrAllowlist() public {
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.NotEligible.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 0, 1, "x"));

        address[] memory allow = new address[](1);
        allow[0] = alice;
        uint256 a = _create(address(token), CampaignEscrowV2.Access.Allowlist, _missionTerms(), allow);
        _accrue(a, 0, alice, 1, "x");
        assertEq(escrow.claimable(alice, address(token)), 500);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.NotAllowlisted.selector);
        eas.attest(perfSchema, bob, false, 0, _perf(a, 0, 1, "y"));
        // 지정 모집은 참여 증명을 받지 않는다
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.NotEligible.selector);
        eas.attest(joinSchema, bob, false, 0, _joinData(a, 100));
    }

    /* ─────────────────────────── 같은 일은 한 번 ─────────────────────────── */

    /// 열쇠는 지갑을 가리지 않는다 — X 계정마다 한 번 주는 미션이 이 성질에 기댄다 (web/lib/server/xAccount.ts)
    function test_SameWorkAccruesOnceAcrossWallets() public {
        _join(cid, alice);
        _join(cid, bob);
        _accrue(cid, 1, alice, 1, "connect:x:id:1");
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.WorkAlreadyAccrued.selector);
        eas.attest(perfSchema, bob, false, 0, _perf(cid, 1, 1, "connect:x:id:1"));
    }

    function test_SameWorkAccruesOnceAcrossTerms() public {
        _join(cid, alice);
        _accrue(cid, 1, alice, 1, "ref:post9");
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.WorkAlreadyAccrued.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 2, 1, "ref:post9")); // 초대 묶음의 다른 항목
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.MissingWorkId.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 2, 1, bytes32(0)));
    }

    /* ─────────────────────────── 상한 · 예산 ─────────────────────────── */

    function test_CapRevertsAtZeroRoomAndTruncatesOtherwise() public {
        _join(cid, alice);
        _accrue(cid, 1, alice, 5, "a"); // 상한 2 → 2 단위만
        assertEq(escrow.claimable(alice, address(token)), 1_000);
        assertEq(escrow.unitsAccrued(cid, 1, alice), 2);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.UnitCapReached.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 1, 1, "b"));
        // 무제한 항목으로 넘어간다
        _accrue(cid, 2, alice, 1, "b");
        assertEq(escrow.claimable(alice, address(token)), 1_500);
    }

    function test_BudgetTruncatesThenExhausts() public {
        _join(cid, alice);
        _accrue(cid, 2, alice, 19, "a"); // 9,500
        _accrue(cid, 2, alice, 5, "b"); // 남은 500 → 1 단위
        assertEq(escrow.terms(cid, 2).spent, 10_000);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.TermBudgetExhausted.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 2, 1, "c"));
    }

    function test_ZeroPriceUnitsAreAmounts() public {
        _join(cid, alice);
        _accrue(cid, 3, alice, 700, "a");
        _accrue(cid, 3, alice, 700, "b"); // 남은 300 만
        assertEq(escrow.claimable(alice, address(token)), 1_000);
    }

    /* ─────────────────────────── 사전승인 ─────────────────────────── */

    function test_PreApproval() public {
        address[] memory allow = new address[](1);
        allow[0] = alice;
        CampaignEscrowV2.Term[] memory t = new CampaignEscrowV2.Term[](1);
        t[0] = _term(1_000, 1, 10_000, true, keccak256("brief"));
        uint256 k = _create(address(token), CampaignEscrowV2.Access.Allowlist, t, allow);

        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.PreApprovalRequired.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(k, 0, 1, "a"));

        vm.prank(attestor);
        bytes32 wrong = eas.attest(preSchema, alice, true, 0, abi.encode(k, uint256(0), keccak256("other"), bytes32(0)));
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.BriefMismatch.selector);
        eas.attest(perfSchema, alice, false, wrong, _perf(k, 0, 1, "a"));

        vm.prank(mallory);
        bytes32 forged = eas.attest(preSchema, alice, true, 0, abi.encode(k, uint256(0), keccak256("brief"), bytes32(0)));
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.UntrustedAttester.selector);
        eas.attest(perfSchema, alice, false, forged, _perf(k, 0, 1, "a"));

        vm.prank(attestor);
        bytes32 ok = eas.attest(preSchema, alice, true, 0, abi.encode(k, uint256(0), keccak256("brief"), bytes32(0)));
        vm.prank(attestor);
        eas.attest(perfSchema, alice, false, ok, _perf(k, 0, 1, "a"));
        assertEq(escrow.claimable(alice, address(token)), 1_000);
        assertTrue(escrow.preApprovalUsed(ok));
    }

    /* ─────────────────────────── 동결 · 환불 ─────────────────────────── */

    function test_FreezeBlocksAccrualNotClaim() public {
        _join(cid, alice);
        _accrue(cid, 0, alice, 1, "a");
        vm.prank(brand);
        escrow.dispute(cid, alice);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.Frozen.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 2, 1, "b"));
        vm.prank(alice);
        escrow.claim(address(token), alice); // 이미 적립된 것은 받는다
        assertEq(token.balanceOf(alice), 500);

        vm.prank(owner);
        escrow.unfreeze(cid, alice);
        _accrue(cid, 2, alice, 1, "b");
    }

    function test_DisputeWindowAndViolationReuse() public {
        _join(cid, alice);
        vm.prank(attestor);
        bytes32 v = eas.attest(violSchema, alice, true, 0, abi.encode(cid, uint256(0)));
        vm.prank(attestor);
        escrow.freezeForViolation(cid, 0, v);
        assertTrue(escrow.frozen(cid, alice));
        vm.prank(owner);
        escrow.unfreeze(cid, alice);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.AttestationReused.selector);
        escrow.freezeForViolation(cid, 0, v);
        vm.prank(mallory);
        vm.expectRevert(CampaignEscrowV2.NotAttestor.selector);
        escrow.freezeForViolation(cid, 0, v);

        vm.warp(uint256(deadline) + 3 days + 1);
        vm.prank(brand);
        vm.expectRevert(CampaignEscrowV2.DisputeWindowClosed.selector);
        escrow.dispute(cid, alice);
    }

    function test_RefundKeepsAccruedClaimable() public {
        _join(cid, alice);
        _accrue(cid, 0, alice, 1, "a");
        vm.prank(brand);
        vm.expectRevert(CampaignEscrowV2.GraceNotElapsed.selector);
        escrow.refundUnreleased(cid);

        vm.warp(uint256(deadline) + 14 days);
        uint256 before = token.balanceOf(brand);
        vm.prank(brand);
        escrow.refundUnreleased(cid);
        assertEq(token.balanceOf(brand) - before, 26_000 - 500);

        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.CampaignCancelled.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 2, 1, "b"));

        vm.prank(alice);
        escrow.claim(address(token), alice);
        assertEq(token.balanceOf(alice), 500);
        assertEq(token.balanceOf(address(escrow)), 0);
    }

    function test_AccrualClosesAfterGrace() public {
        _join(cid, alice);
        vm.warp(uint256(deadline) + 14 days + 1);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.ClaimWindowClosed.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 0, 1, "a"));
    }

    /* ─────────────────────────── 받기 ─────────────────────────── */

    function test_ClaimGuards() public {
        vm.prank(alice);
        vm.expectRevert(CampaignEscrowV2.NothingToClaim.selector);
        escrow.claim(address(token), alice);
        _join(cid, alice);
        _accrue(cid, 0, alice, 1, "a");
        vm.startPrank(alice);
        vm.expectRevert(CampaignEscrowV2.BadRecipient.selector);
        escrow.claim(address(token), address(0));
        vm.expectRevert(CampaignEscrowV2.BadRecipient.selector);
        escrow.claim(address(token), address(escrow));
        vm.stopPrank();
        // 남의 잔고는 못 받는다
        vm.prank(mallory);
        vm.expectRevert(CampaignEscrowV2.NothingToClaim.selector);
        escrow.claim(address(token), mallory);
    }

    function _sig(uint256 key, address who, address tok, address to, uint256 nonce, uint256 dl)
        internal
        view
        returns (bytes memory)
    {
        bytes32 structHash = keccak256(abi.encode(escrow.CLAIM_TYPEHASH(), who, tok, to, nonce, dl));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", escrow.domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function test_ClaimBySig() public {
        _join(cid, alice);
        _accrue(cid, 2, alice, 2, "a");
        uint256 dl = block.timestamp + 1 hours;
        bytes memory sig = _sig(aliceKey, alice, address(token), bob, 0, dl);

        // 받을 주소를 바꾸면 서명이 안 맞는다
        vm.prank(mallory);
        vm.expectRevert(CampaignEscrowV2.BadSignature.selector);
        escrow.claimBySig(alice, address(token), mallory, dl, sig);

        vm.prank(mallory); // 릴레이어는 누구든 된다
        escrow.claimBySig(alice, address(token), bob, dl, sig);
        assertEq(token.balanceOf(bob), 1_000);
        assertEq(escrow.nonces(alice), 1);

        _accrue(cid, 2, alice, 1, "b");
        vm.expectRevert(CampaignEscrowV2.BadSignature.selector); // 재사용 — nonce 가 올라갔다
        escrow.claimBySig(alice, address(token), bob, dl, sig);

        bytes memory late = _sig(aliceKey, alice, address(token), bob, 1, block.timestamp - 1);
        vm.expectRevert(CampaignEscrowV2.SignatureExpired.selector);
        escrow.claimBySig(alice, address(token), bob, block.timestamp - 1, late);
    }

    function test_ClaimIsNotReentrant() public {
        ReentrantToken evil = new ReentrantToken();
        evil.mint(brand, 1_000_000);
        vm.prank(brand);
        evil.approve(address(escrow), type(uint256).max);
        uint256 e = _create(address(evil), CampaignEscrowV2.Access.Reputation, _missionTerms(), new address[](0));
        _join(e, alice);
        _accrue(e, 2, alice, 2, "a");
        evil.arm(escrow);
        vm.prank(alice);
        vm.expectRevert(); // 다시 들어오면 통째로 되돌려진다
        escrow.claim(address(evil), alice);
        assertEq(escrow.claimable(alice, address(evil)), 1_000);
    }

    /* ─────────────────────────── 일시정지 · 관리 ─────────────────────────── */

    function test_Pauses() public {
        _join(cid, alice);
        _accrue(cid, 0, alice, 1, "a");
        vm.startPrank(owner);
        escrow.setPaused(CampaignEscrowV2.PauseKind.Accrue, true);
        escrow.setPaused(CampaignEscrowV2.PauseKind.Claim, true);
        escrow.setPaused(CampaignEscrowV2.PauseKind.Create, true);
        vm.stopPrank();

        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.Paused.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 2, 1, "b"));
        vm.prank(alice);
        vm.expectRevert(CampaignEscrowV2.Paused.selector);
        escrow.claim(address(token), alice);
        vm.expectRevert(CampaignEscrowV2.Paused.selector);
        _create(address(token), CampaignEscrowV2.Access.Reputation, _missionTerms(), new address[](0));
    }

    function test_OnlyOwnerAdmin() public {
        CampaignEscrowV2 next = new CampaignEscrowV2();
        vm.startPrank(mallory);
        vm.expectRevert();
        escrow.setSchemaKind(bytes32(uint256(9)), CampaignEscrowV2.SchemaKind.Perf);
        vm.expectRevert();
        escrow.unfreeze(cid, alice);
        vm.expectRevert();
        escrow.upgradeToAndCall(address(next), "");
        vm.stopPrank();
    }

    function test_BrandOnlyManagement() public {
        vm.startPrank(mallory);
        vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
        escrow.topUp(cid, 0, 1);
        vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
        escrow.addTerm(cid, _term(1, 1, 1, false, 0));
        vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
        escrow.dispute(cid, alice);
        vm.stopPrank();
        vm.expectRevert(CampaignEscrowV2.UnknownCampaign.selector);
        escrow.topUp(42, 0, 1);
    }

    function test_ExtendDeadlineOnlyLaterAndOnlyBeforeEnd() public {
        vm.prank(mallory);
        vm.expectRevert(CampaignEscrowV2.NotBrand.selector);
        escrow.extendDeadline(cid, deadline + 7 days);

        vm.startPrank(brand);
        vm.expectRevert(CampaignEscrowV2.DeadlineNotLater.selector);
        escrow.extendDeadline(cid, deadline);
        vm.expectRevert(CampaignEscrowV2.DeadlineNotLater.selector);
        escrow.extendDeadline(cid, deadline - 1 days);

        vm.expectEmit(true, false, false, true);
        emit CampaignEscrowV2.DeadlineExtended(cid, deadline, deadline + 7 days);
        escrow.extendDeadline(cid, deadline + 7 days);
        vm.stopPrank();
        assertEq(escrow.campaigns(cid).deadline, deadline + 7 days);

        /* 늘린 기간 안에서는 참여 · 적립이 된다 */
        vm.warp(uint256(deadline) + 1 days);
        _join(cid, alice);
        _accrue(cid, 0, alice, 1, "late");
        assertEq(escrow.campaigns(cid).accrued, 500);

        /* 회수도 같이 늦어진다 */
        vm.warp(uint256(deadline) + 14 days);
        vm.prank(brand);
        vm.expectRevert(CampaignEscrowV2.GraceNotElapsed.selector);
        escrow.refundUnreleased(cid);

        /* 끝난 시즌은 못 살린다 */
        vm.warp(uint256(deadline) + 7 days + 1);
        vm.prank(brand);
        vm.expectRevert(CampaignEscrowV2.DeadlinePassed.selector);
        escrow.extendDeadline(cid, deadline + 30 days);
    }

    function test_UpgradeKeepsState() public {
        _join(cid, alice);
        _accrue(cid, 0, alice, 1, "a");
        CampaignEscrowV2 next = new CampaignEscrowV2();
        vm.prank(owner);
        escrow.upgradeToAndCall(address(next), "");
        assertEq(escrow.claimable(alice, address(token)), 500);
        assertTrue(escrow.workUsed(cid, "a"));
        assertEq(escrow.nextCampaignId(), 1_000_001);
    }

    /* ─────────────────────────── 보안 리뷰 반영 (M1 · M2 · L1 · L3 · 경계) ─────────────────────────── */

    function test_UntrustedAttestorCannotBeChosen() public {
        CampaignEscrowV2.Term[] memory t = _missionTerms();
        vm.prank(brand);
        vm.expectRevert(CampaignEscrowV2.UntrustedCampaignAttestor.selector);
        escrow.createCampaign(
            address(token), brand, 0, deadline, 14 days, 3 days, CampaignEscrowV2.Access.Reputation,
            CampaignEscrowV2.Eligibility(0, 0, 0, 0, 0), t, new address[](0)
        );
    }

    function _kolCampaign() internal returns (uint256 k) {
        address[] memory allow = new address[](1);
        allow[0] = alice;
        CampaignEscrowV2.Term[] memory t = new CampaignEscrowV2.Term[](1);
        t[0] = _term(1_000, 0, 10_000, true, keccak256("brief"));
        k = _create(address(token), CampaignEscrowV2.Access.Allowlist, t, allow);
    }

    function test_PreApprovalIsScopedAndSingleUse() public {
        uint256 a = _kolCampaign();
        uint256 b = _kolCampaign(); // 같은 규칙 뼈대 = 같은 briefHash
        vm.prank(attestor);
        bytes32 forA = eas.attest(preSchema, alice, true, 0, abi.encode(a, uint256(0), keccak256("brief"), bytes32(0)));
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.ScopeMismatch.selector);
        eas.attest(perfSchema, alice, false, forA, _perf(b, 0, 1, "p1"));

        vm.prank(attestor);
        eas.attest(perfSchema, alice, false, forA, _perf(a, 0, 1, "p1"));
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.AttestationReused.selector); // 무제한 항목에서 한 장으로 또
        eas.attest(perfSchema, alice, false, forA, _perf(a, 0, 1, "p2"));
    }

    function test_ExpiredPreApprovalIsRejected() public {
        uint256 a = _kolCampaign();
        bytes32 pre = eas.attestAs(
            attestor, preSchema, alice, true, 0, abi.encode(a, uint256(0), keccak256("brief"), bytes32(0)),
            uint64(block.timestamp + 1 days)
        );
        vm.warp(block.timestamp + 1 days);
        vm.prank(attestor);
        vm.expectRevert(CampaignEscrowV2.AttestationExpired.selector);
        eas.attest(perfSchema, alice, false, pre, _perf(a, 0, 1, "p1"));
    }

    function test_NoBudgetChangesAfterRefund() public {
        vm.warp(uint256(deadline) + 14 days);
        vm.startPrank(brand);
        escrow.refundUnreleased(cid);
        vm.expectRevert(CampaignEscrowV2.CampaignCancelled.selector);
        escrow.topUp(cid, 0, 1);
        vm.expectRevert(CampaignEscrowV2.CampaignCancelled.selector);
        escrow.addTerm(cid, _term(1, 1, 1, false, 0));
        vm.expectRevert(CampaignEscrowV2.NothingToRefund.selector);
        escrow.refundUnreleased(cid);
        vm.stopPrank();
    }

    function test_BadPerfData() public {
        _join(cid, alice);
        vm.startPrank(attestor);
        vm.expectRevert(CampaignEscrowV2.UnitsOverflow.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 3, uint256(type(uint120).max) + 1, "a"));
        vm.expectRevert(CampaignEscrowV2.NothingToAccrue.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 3, 0, "a"));
        vm.expectRevert(CampaignEscrowV2.MalformedAttestation.selector);
        eas.attest(perfSchema, alice, false, 0, abi.encode(cid, uint256(0), uint256(1)));
        vm.expectRevert(CampaignEscrowV2.UnknownTerm.selector);
        eas.attest(perfSchema, alice, false, 0, _perf(cid, 9, 1, "a"));
        vm.stopPrank();
    }

    function test_FeeTokenIsRejected() public {
        FeeToken fee = new FeeToken();
        fee.mint(brand, 1_000_000);
        vm.startPrank(brand);
        fee.approve(address(escrow), type(uint256).max);
        vm.expectRevert(CampaignEscrowV2.UnsupportedToken.selector);
        escrow.createCampaign(
            address(fee), attestor, 0, deadline, 14 days, 3 days, CampaignEscrowV2.Access.Reputation,
            CampaignEscrowV2.Eligibility(0, 0, 0, 0, 0), _missionTerms(), new address[](0)
        );
        vm.stopPrank();
    }

    function test_ClaimBySigFromSmartWallet() public {
        Wallet1271 w = new Wallet1271(alice);
        _join(cid, address(w));
        _accrue(cid, 2, address(w), 1, "a");
        uint256 dl = block.timestamp + 1 hours;
        bytes memory sig = _sig(aliceKey, address(w), address(token), bob, 0, dl);
        escrow.claimBySig(address(w), address(token), bob, dl, sig);
        assertEq(token.balanceOf(bob), 500);
    }

    function test_SignatureIsBoundToChain() public {
        _join(cid, alice);
        _accrue(cid, 2, alice, 1, "a");
        uint256 dl = block.timestamp + 1 hours;
        bytes memory sig = _sig(aliceKey, alice, address(token), bob, 0, dl);
        vm.chainId(1);
        vm.expectRevert(CampaignEscrowV2.BadSignature.selector);
        escrow.claimBySig(alice, address(token), bob, dl, sig);
    }

    function test_CancelNonceVoidsHeldSignatures() public {
        _join(cid, alice);
        _accrue(cid, 2, alice, 1, "a");
        uint256 dl = block.timestamp + 1 hours;
        bytes memory sig = _sig(aliceKey, alice, address(token), mallory, 0, dl);
        vm.prank(alice);
        escrow.cancelNonce();
        vm.expectRevert(CampaignEscrowV2.BadSignature.selector);
        escrow.claimBySig(alice, address(token), mallory, dl, sig);
    }

    function test_EventsCarryTerms() public {
        CampaignEscrowV2.Term[] memory t = new CampaignEscrowV2.Term[](1);
        t[0] = _term(700, 3, 7_000, false, keccak256("b"));
        vm.expectEmit(true, true, false, true);
        emit CampaignEscrowV2.TermConfigured(1_000_001, 0, 7_000, 700, 3, false, keccak256("b"));
        _create(address(token), CampaignEscrowV2.Access.Reputation, t, new address[](0));
    }
}

/* ─────────────────────────── 불변식 (퍼즈) ─────────────────────────── */

contract EscrowV2Handler is Test {
    CampaignEscrowV2 public escrow;
    ResolverEAS public eas;
    MockERC20 public token;
    address public attestor;
    address public brand;
    address public owner;
    bytes32 public perfSchema;
    uint256[] public cids;
    address[] public actors;
    uint256 public workNonce;
    uint256 public claimedTotal;
    uint256 public refundedTotal;
    uint256 public accrueCalls;
    uint256 public accrueOk;

    constructor(
        CampaignEscrowV2 _escrow,
        ResolverEAS _eas,
        MockERC20 _token,
        address _attestor,
        address _brand,
        address _owner,
        bytes32 _perf,
        uint256[] memory _cids,
        address[] memory _actors
    ) {
        escrow = _escrow;
        eas = _eas;
        token = _token;
        attestor = _attestor;
        brand = _brand;
        owner = _owner;
        perfSchema = _perf;
        cids = _cids;
        actors = _actors;
    }

    function accrue(uint256 cSeed, uint256 actorSeed, uint256 termSeed, uint256 units, bool reuseWork) external {
        uint256 c = cids[cSeed % cids.length];
        address who = actors[actorSeed % actors.length];
        uint256 termId = termSeed % 4;
        units = bound(units, 1, 50);
        bytes32 work = reuseWork && workNonce > 0 ? bytes32(workNonce) : bytes32(++workNonce);
        accrueCalls++;
        vm.prank(attestor);
        try eas.attest(
            perfSchema,
            who,
            false,
            0,
            abi.encode(c, termId, units, work, bytes32(0), bytes32(0), uint256(0), uint8(1), uint64(0))
        ) {
            accrueOk++;
        } catch {}
    }

    function claim(uint256 actorSeed) external {
        address who = actors[actorSeed % actors.length];
        uint256 amt = escrow.claimable(who, address(token));
        vm.prank(who);
        try escrow.claim(address(token), who) {
            claimedTotal += amt;
        } catch {}
    }

    function topUp(uint256 cSeed, uint256 termSeed, uint256 amount) external {
        amount = bound(amount, 1, 5_000);
        vm.prank(brand);
        try escrow.topUp(cids[cSeed % cids.length], termSeed % 4, uint128(amount)) {} catch {}
    }

    function dispute(uint256 cSeed, uint256 actorSeed, bool lift) external {
        uint256 c = cids[cSeed % cids.length];
        address who = actors[actorSeed % actors.length];
        if (lift) {
            vm.prank(owner);
            escrow.unfreeze(c, who);
        } else {
            vm.prank(brand);
            try escrow.dispute(c, who) {} catch {}
        }
    }

    /* 한 번에 반나절까지 — 크게 뛰면 몇 번 만에 적립 기간이 닫혀 나머지 호출이 전부 "닫힌 캠페인" 만 잰다 */
    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 0, 12 hours));
    }

    function refund(uint256 cSeed) external {
        uint256 c = cids[cSeed % cids.length];
        uint256 before = token.balanceOf(brand);
        vm.prank(brand);
        try escrow.refundUnreleased(c) {
            refundedTotal += token.balanceOf(brand) - before;
        } catch {}
    }

    function cidCount() external view returns (uint256) {
        return cids.length;
    }
}

contract CampaignEscrowV2InvariantTest is Test {
    CampaignEscrowV2 escrow;
    ResolverEAS eas;
    MockERC20 token;
    EscrowV2Handler handler;
    uint256[] cids;
    address brand = address(0xB0B);
    address attestor = address(0xA77);
    address[] actors;
    uint256 deposited;

    function setUp() public {
        eas = new ResolverEAS();
        CampaignEscrowV2 impl = new CampaignEscrowV2();
        escrow = CampaignEscrowV2(
            address(
                new ERC1967Proxy(address(impl), abi.encodeCall(CampaignEscrowV2.initialize, (address(eas), address(this))))
            )
        );
        bytes32 join = eas.register("join", address(escrow), false);
        bytes32 perf = eas.register("perf", address(escrow), false);
        escrow.setSchemaKind(join, CampaignEscrowV2.SchemaKind.Join);
        escrow.setSchemaKind(perf, CampaignEscrowV2.SchemaKind.Perf);
        escrow.setTrustedAttestor(attestor, true);

        token = new MockERC20();
        token.mint(brand, 10_000_000);
        vm.prank(brand);
        token.approve(address(escrow), type(uint256).max);

        CampaignEscrowV2.Term[] memory t = new CampaignEscrowV2.Term[](4);
        t[0] = CampaignEscrowV2.Term(0, 500, 1, false, 5_000, 0, 0);
        t[1] = CampaignEscrowV2.Term(0, 500, 3, false, 7_000, 0, 0);
        t[2] = CampaignEscrowV2.Term(0, 300, 0, false, 9_000, 0, 0);
        t[3] = CampaignEscrowV2.Term(0, 0, 0, false, 2_000, 0, 0);
        for (uint256 k; k < 2; ++k) {
            vm.prank(brand);
            cids.push(
                escrow.createCampaign(
                    address(token),
                    attestor,
                    0,
                    uint64(block.timestamp + 20 days + k * 5 days),
                    7 days,
                    1 days,
                    CampaignEscrowV2.Access.Reputation,
                    CampaignEscrowV2.Eligibility(0, 0, 0, 0, 0),
                    t,
                    new address[](0)
                )
            );
        }
        for (uint256 i; i < 4; ++i) {
            address a = address(uint160(0x1000 + i));
            actors.push(a);
            for (uint256 k; k < cids.length; ++k) {
                vm.prank(attestor);
                eas.attest(join, a, false, 0, abi.encode(cids[k], uint32(0), bytes32(0), uint32(0), uint64(0), bytes32(0)));
            }
        }
        handler = new EscrowV2Handler(escrow, eas, token, attestor, brand, address(this), perf, cids, actors);
        targetContract(address(handler));
    }

    /// 토큰별 지급 능력: 금고 = 안 받은 적립 + 캠페인마다 아직 적립 · 환불 안 된 예산
    function invariant_SolvencyPerToken() public view {
        uint256 reserved;
        for (uint256 k; k < cids.length; ++k) {
            CampaignEscrowV2.Campaign memory c = escrow.campaigns(cids[k]);
            reserved += uint256(c.funded) - c.accrued - c.refunded;
        }
        assertEq(token.balanceOf(address(escrow)), escrow.owed(address(token)) + reserved);
    }

    function invariant_OwedEqualsSumOfClaimable() public view {
        uint256 sum;
        for (uint256 i; i < actors.length; ++i) {
            sum += escrow.claimable(actors[i], address(token));
        }
        assertEq(escrow.owed(address(token)), sum);
    }

    function invariant_AccountingPerCampaign() public view {
        uint256 accrued;
        uint256 refunded;
        for (uint256 k; k < cids.length; ++k) {
            CampaignEscrowV2.Campaign memory c = escrow.campaigns(cids[k]);
            uint256 spent;
            for (uint256 t; t < c.termCount; ++t) {
                CampaignEscrowV2.Term memory term = escrow.terms(cids[k], t);
                assertLe(term.spent, term.budget);
                spent += term.spent;
            }
            assertEq(c.accrued, spent);
            assertLe(uint256(c.accrued) + c.refunded, c.funded);
            accrued += c.accrued;
            refunded += c.refunded;
        }
        assertEq(accrued, escrow.owed(address(token)) + handler.claimedTotal());
        assertEq(refunded, handler.refundedTotal());
    }

    function invariant_CapsHold() public view {
        for (uint256 k; k < cids.length; ++k) {
            for (uint256 i; i < actors.length; ++i) {
                assertLe(escrow.unitsAccrued(cids[k], 0, actors[i]), 1);
                assertLe(escrow.unitsAccrued(cids[k], 1, actors[i]), 3);
            }
        }
    }

    /// 퍼즈가 실제로 적립을 일으키는지 — 전부 되돌려지면 위 불변식은 아무것도 안 잰다
    function afterInvariant() public view {
        if (handler.accrueCalls() > 50) assertGt(handler.accrueOk(), 0);
    }
}

