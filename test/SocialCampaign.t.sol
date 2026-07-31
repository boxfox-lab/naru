// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {CampaignEscrow} from "../contracts/CampaignEscrow.sol";
import {MockERC20, MockEAS, MockDojang} from "./mocks/Mocks.sol";

/**
 * @notice X·텔레그램 KOL 조건형 캠페인 시나리오
 *
 * 검증 목적: 아래 4개 조건이 **컨트랙트 변경 없이** Term 조합으로 표현되는가.
 *
 *   Term 0  게시글 작성 시                 → 정액
 *   Term 1  리포스트 100개 달성 시          → 정액
 *   Term 2  좋아요 500개 달성 시            → 정액
 *   Term 3  게시글 3일 이상 유지 시         → 정액
 *
 * 핵심 설계 (PROTOCOL §1.1):
 *   - 임계값(100, 500, 3일)은 **온체인에 없다.** rulesHash/briefHash에 봉인되고
 *     어테스터가 판정한다. 컨트랙트는 "얼마를 줄지"만 계산한다.
 *   - 조건 충족 = units 1 인 정액 케이스이므로 별도 분기가 없다.
 *   - maxUnitsPerInfluencer = 1 이 조건당 1회 지급을 강제한다.
 *
 * 임계값 정액이 건당 단가와 다른 점:
 *   "좋아요당 100원"은 봇으로 무한 증폭되지만, "500개 달성 시 20만원"은
 *   지급 상한이 고정이라 조작 이득이 Term 예산으로 묶인다.
 */
contract SocialCampaignTest is Test {
    CampaignEscrow escrow;
    MockERC20 token;
    MockEAS eas;
    MockDojang dojang;

    address owner = address(0xA11CE);
    address brand = address(0xB0B);
    address attestor = address(0xA77E);
    address kol = address(0xA1);

    bytes32 constant DOJANG_ATTESTER_ID = keccak256("dojang.dojangattesterids.upbitkorea");

    /// @dev 조건 4종이 하나의 스키마를 공유한다. 구분은 termId가 하고,
    ///      조건 내용은 rulesHash에 봉인된다 → 등록할 스키마 수가 줄어든다.
    bytes32 constant SOCIAL_SCHEMA = keccak256("NaruSocialProof");

    uint64 constant DEADLINE = 30 days;
    uint32 constant GRACE = 14 days;

    // 각 Term의 정액 보수
    uint128 constant PAY_PUBLISH = 500_000 ether;
    uint128 constant PAY_REPOST = 300_000 ether;
    uint128 constant PAY_LIKE = 200_000 ether;
    uint128 constant PAY_RETAIN = 200_000 ether;

    uint256 constant T_PUBLISH = 0;
    uint256 constant T_REPOST = 1;
    uint256 constant T_LIKE = 2;
    uint256 constant T_RETAIN = 3;

    function setUp() public {
        token = new MockERC20();
        eas = new MockEAS();
        dojang = new MockDojang();

        CampaignEscrow impl = new CampaignEscrow();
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

        token.mint(brand, 100_000_000 ether);
        vm.prank(brand);
        token.approve(address(escrow), type(uint256).max);
    }

    /*//////////////////////////////////////////////////////////////
                                HELPERS
    //////////////////////////////////////////////////////////////*/

    /// @dev 조건형 Term — 충족 시 1회 정액. 임계값은 briefHash에 봉인된다.
    function _conditionTerm(uint128 amount, bytes32 conditionHash, uint64 retention)
        internal
        pure
        returns (CampaignEscrow.Term memory t)
    {
        t = CampaignEscrow.Term({
            schema: SOCIAL_SCHEMA,
            briefHash: conditionHash,
            unitPrice: amount, // units=1 이므로 이 값이 곧 지급액
            maxUnitsPerInfluencer: 1, // 조건당 1회
            requirePreApproval: false,
            budget: amount * 10, // KOL 10명 분
            spent: 0,
            verifier: address(0),
            retentionPeriod: retention
        });
    }

    /// @notice X·텔레그램 KOL 캠페인 — 조건 4종을 Term 4개로 구성
    function _createSocialCampaign() internal returns (uint256 id) {
        CampaignEscrow.Term[] memory ts = new CampaignEscrow.Term[](4);
        ts[T_PUBLISH] = _conditionTerm(PAY_PUBLISH, keccak256("cond:post.published"), 0);
        ts[T_REPOST] = _conditionTerm(PAY_REPOST, keccak256("cond:repost.gte.100"), 0);
        ts[T_LIKE] = _conditionTerm(PAY_LIKE, keccak256("cond:like.gte.500"), 0);
        ts[T_RETAIN] = _conditionTerm(PAY_RETAIN, keccak256("cond:retained.3d"), 3 days);

        address[] memory none = new address[](0);
        vm.prank(brand);
        id = escrow.createCampaign(
            address(token),
            attestor,
            keccak256("rules.json@v1"), // 임계값 전문이 여기 봉인된다
            uint64(block.timestamp) + DEADLINE,
            GRACE,
            3 days,
            CampaignEscrow.Access.Open,
            CampaignEscrow.Eligibility(0, 0, 0, 0, bytes32(0), bytes32(0)),
            ts,
            none
        );
    }

    /// @dev 관측 출처 (RULES.md §3.3). MVP 스크래핑과 공식 API를 감사자가 구분할 수 있게 한다.
    uint8 constant SRC_OFFICIAL_API = 0;
    uint8 constant SRC_SYNDICATION = 1; // X 공개 CDN — MVP 경로
    uint8 constant SRC_WEB_PREVIEW = 2; // t.me/s 정적 HTML

    /**
     * @dev 조건 충족 어테스테이션 (RULES.md §8 NaruSocialProof).
     *      프리픽스(campaignId, termId, units)는 고정이고 units는 항상 1이다.
     *      뒤 필드는 전부 감사용이며 컨트랙트가 읽지 않는다 — 그래서 관측 경로를
     *      스크래핑에서 공식 API로 바꿔도 컨트랙트는 영향받지 않는다.
     */
    function _conditionMet(uint256 cid, uint256 tid, uint256 observedValue, bytes32 conditionHash)
        internal
        returns (bytes32)
    {
        return _conditionMetFrom(cid, tid, observedValue, conditionHash, SRC_SYNDICATION);
    }

    function _conditionMetFrom(uint256 cid, uint256 tid, uint256 observedValue, bytes32 conditionHash, uint8 sourceKind)
        internal
        returns (bytes32)
    {
        return eas.push(
            SOCIAL_SCHEMA,
            kol,
            attestor,
            abi.encode(
                cid,
                tid,
                uint256(1),
                keccak256("raw-response-bytes"), // snapshotHash — 응답 원문 해시
                conditionHash,
                observedValue,
                sourceKind,
                keccak256("postId"),
                uint64(block.timestamp)
            ),
            bytes32(0),
            0
        );
    }

    /*//////////////////////////////////////////////////////////////
                              조건 4종 개별 동작
    //////////////////////////////////////////////////////////////*/

    function test_Condition_PostPublished() public {
        uint256 id = _createSocialCampaign();
        escrow.pay(id, T_PUBLISH, _conditionMet(id, T_PUBLISH, 1, keccak256("cond:post.published")));
        assertEq(token.balanceOf(kol), PAY_PUBLISH, "publish: fixed payout");
    }

    function test_Condition_RepostThreshold() public {
        uint256 id = _createSocialCampaign();
        // 어테스터가 리포스트 137개를 관측 → 임계값 100 충족으로 판정
        escrow.pay(id, T_REPOST, _conditionMet(id, T_REPOST, 137, keccak256("cond:repost.gte.100")));
        assertEq(token.balanceOf(kol), PAY_REPOST, "repost threshold: fixed payout");
    }

    function test_Condition_LikeThreshold() public {
        uint256 id = _createSocialCampaign();
        escrow.pay(id, T_LIKE, _conditionMet(id, T_LIKE, 612, keccak256("cond:like.gte.500")));
        assertEq(token.balanceOf(kol), PAY_LIKE, "like threshold: fixed payout");
    }

    function test_Condition_RetainedThreeDays() public {
        uint256 id = _createSocialCampaign();

        // 게시 직후에는 어테스터가 유지 조건을 판정할 수 없다 (시간이 흘러야 한다)
        vm.warp(block.timestamp + 3 days + 1);

        escrow.pay(id, T_RETAIN, _conditionMet(id, T_RETAIN, 3 days, keccak256("cond:retained.3d")));
        assertEq(token.balanceOf(kol), PAY_RETAIN, "retained 3d: fixed payout");
    }

    /*//////////////////////////////////////////////////////////////
                              복합 시나리오
    //////////////////////////////////////////////////////////////*/

    /// @notice 4개 조건을 전부 달성하면 합산 지급된다 — 복합 캠페인
    function test_AllConditionsMet_Composite() public {
        uint256 id = _createSocialCampaign();

        escrow.pay(id, T_PUBLISH, _conditionMet(id, T_PUBLISH, 1, keccak256("cond:post.published")));
        escrow.pay(id, T_REPOST, _conditionMet(id, T_REPOST, 137, keccak256("cond:repost.gte.100")));
        escrow.pay(id, T_LIKE, _conditionMet(id, T_LIKE, 612, keccak256("cond:like.gte.500")));

        vm.warp(block.timestamp + 3 days + 1);
        escrow.pay(id, T_RETAIN, _conditionMet(id, T_RETAIN, 3 days, keccak256("cond:retained.3d")));

        assertEq(token.balanceOf(kol), PAY_PUBLISH + PAY_REPOST + PAY_LIKE + PAY_RETAIN, "all four conditions paid");
    }

    /// @notice 일부만 달성하면 그만큼만 받는다. 미달성분은 브랜드에게 돌아간다
    function test_PartialConditions_RemainderRefunded() public {
        uint256 id = _createSocialCampaign();

        // 게시는 했지만 리포스트·좋아요 임계 미달, 3일 전에 삭제
        escrow.pay(id, T_PUBLISH, _conditionMet(id, T_PUBLISH, 1, keccak256("cond:post.published")));
        assertEq(token.balanceOf(kol), PAY_PUBLISH);

        uint256 totalFunded = (PAY_PUBLISH + PAY_REPOST + PAY_LIKE + PAY_RETAIN) * 10;
        uint256 brandBefore = token.balanceOf(brand);

        vm.warp(block.timestamp + DEADLINE + GRACE + 1);
        vm.prank(brand);
        escrow.refundUnreleased(id);

        assertEq(token.balanceOf(brand) - brandBefore, totalFunded - PAY_PUBLISH, "unmet conditions refunded");
    }

    /// @notice 같은 조건으로 두 번 청구할 수 없다 (maxUnitsPerInfluencer = 1)
    function test_Revert_ClaimSameConditionTwice() public {
        uint256 id = _createSocialCampaign();
        escrow.pay(id, T_REPOST, _conditionMet(id, T_REPOST, 137, keccak256("cond:repost.gte.100")));

        // 리포스트가 더 늘었다고 새 어테스테이션을 발급해도 재지급되지 않는다
        bytes32 second = _conditionMet(id, T_REPOST, 400, keccak256("cond:repost.gte.100"));
        vm.expectRevert(CampaignEscrow.UnitCapReached.selector);
        escrow.pay(id, T_REPOST, second);

        assertEq(token.balanceOf(kol), PAY_REPOST, "one payout per condition");
    }

    /// @notice 조건이 다르면 서로 간섭하지 않는다 — 어테스테이션은 termId에 묶인다
    function test_Revert_AttestationBoundToTerm() public {
        uint256 id = _createSocialCampaign();

        // 리포스트 조건 어테스테이션을 좋아요 Term에 쓰려는 시도
        bytes32 uid = _conditionMet(id, T_REPOST, 137, keccak256("cond:repost.gte.100"));
        vm.expectRevert(CampaignEscrow.ScopeMismatch.selector);
        escrow.pay(id, T_LIKE, uid);
    }

    /**
     * @notice ⭐ 마감 직전 게시 — 3일 유지 확인은 마감 후에 나온다.
     *         claimGrace가 없으면 KOL이 조건을 채우고도 못 받는다 (PROTOCOL §7.1).
     */
    function test_RetentionResolvedAfterDeadline_StillPaid() public {
        uint256 id = _createSocialCampaign();

        // 마감 1일 전에 게시
        vm.warp(block.timestamp + DEADLINE - 1 days);
        escrow.pay(id, T_PUBLISH, _conditionMet(id, T_PUBLISH, 1, keccak256("cond:post.published")));

        // 3일 유지 확인 시점은 이미 마감을 넘겼다
        vm.warp(block.timestamp + 3 days + 1);
        (, uint64 deadline,,,,,,,,,,) = escrow.campaigns(id);
        assertGt(block.timestamp, deadline, "past deadline");

        escrow.pay(id, T_RETAIN, _conditionMet(id, T_RETAIN, 3 days, keccak256("cond:retained.3d")));
        assertEq(token.balanceOf(kol), PAY_PUBLISH + PAY_RETAIN, "paid within claim grace");
    }

    /// @notice 유지 조건 지급 후 삭제하면 잔여 Term이 동결된다 (지급분 회수는 불가)
    function test_DeletedAfterPayout_FreezesRemaining() public {
        uint256 id = _createSocialCampaign();
        vm.prank(owner);
        escrow.setViolationSchema(keccak256("RetentionViolation"));

        escrow.pay(id, T_PUBLISH, _conditionMet(id, T_PUBLISH, 1, keccak256("cond:post.published")));

        // 유지 의무 중 삭제 감지
        bytes32 viol = eas.push(
            keccak256("RetentionViolation"),
            kol,
            attestor,
            abi.encode(id, T_RETAIN, uint64(block.timestamp), uint64(6 hours)),
            bytes32(0),
            0
        );
        vm.prank(attestor);
        escrow.freezeForViolation(id, T_RETAIN, viol);

        // 남은 조건은 지급되지 않는다
        bytes32 uid = _conditionMet(id, T_REPOST, 137, keccak256("cond:repost.gte.100"));
        vm.expectRevert(CampaignEscrow.Frozen.selector);
        escrow.pay(id, T_REPOST, uid);

        // 이미 나간 게시 보수는 되돌아오지 않는다 (§6.1 clawback 불가)
        assertEq(token.balanceOf(kol), PAY_PUBLISH, "already paid is not clawed back");
    }

    /*//////////////////////////////////////////////////////////////
                              확장성
    //////////////////////////////////////////////////////////////*/

    /**
     * @notice ⭐ 관측 경로(MVP 스크래핑 → 공식 API)를 바꿔도 컨트랙트 동작은 동일하다.
     *         sourceKind는 감사용으로 어테스테이션에만 기록되고 컨트랙트는 읽지 않는다.
     */
    function test_SourceKindDoesNotAffectPayout() public {
        uint256 id = _createSocialCampaign();

        // MVP: X 공개 CDN 스크래핑으로 관측
        escrow.pay(
            id, T_REPOST, _conditionMetFrom(id, T_REPOST, 137, keccak256("cond:repost.gte.100"), SRC_SYNDICATION)
        );
        assertEq(token.balanceOf(kol), PAY_REPOST, "scraped source pays");

        // 프로덕션: 공식 유료 API로 관측 — 다른 Term, 동일 동작
        escrow.pay(id, T_LIKE, _conditionMetFrom(id, T_LIKE, 612, keccak256("cond:like.gte.500"), SRC_OFFICIAL_API));
        assertEq(token.balanceOf(kol), PAY_REPOST + PAY_LIKE, "official source pays identically");
    }

    /// @notice 캠페인 진행 중 새 조건을 추가할 수 있다 (기존 Term은 불변)
    function test_AddConditionMidCampaign() public {
        uint256 id = _createSocialCampaign();

        // "댓글 200개 달성 시" 조건을 나중에 추가
        vm.prank(brand);
        uint256 newTerm = escrow.addTerm(id, _conditionTerm(150_000 ether, keccak256("cond:reply.gte.200"), 0));
        assertEq(newTerm, 4, "fifth term");

        escrow.pay(id, newTerm, _conditionMet(id, newTerm, 231, keccak256("cond:reply.gte.200")));
        assertEq(token.balanceOf(kol), 150_000 ether, "added condition works the same");
    }
}
