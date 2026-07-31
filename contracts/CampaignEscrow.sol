// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";

/// @notice EAS 최소 인터페이스. GIWA(OP Stack) 프리디플로이 0x4200...0021
struct Attestation {
    bytes32 uid;
    bytes32 schema;
    uint64 time;
    uint64 expirationTime;
    uint64 revocationTime;
    bytes32 refUID;
    address recipient;
    address attester;
    bool revocable;
    bytes data;
}

interface IEAS {
    function getAttestation(bytes32 uid) external view returns (Attestation memory);
}

/// @notice GIWA Dojang — 업비트 KYC 어테스테이션 조회
interface IDojangScroll {
    function isVerified(address addr, bytes32 attesterId) external view returns (bool);
}

/**
 * @notice 성과 검증 플러그인. Term별로 검증 방식을 교체할 수 있게 한다.
 * @dev verifier가 address(0)이면 기본 EAS 경로를 사용한다.
 *      구현 예정: OnchainVerifier(TVL·볼륨 직접 조회, 트러스트리스),
 *                MultiAttestorVerifier(M-of-N), OracleVerifier(RedStone·Pyth)
 */
interface ITermVerifier {
    function verify(uint256 campaignId, uint256 termId, bytes32 ref)
        external
        view
        returns (address influencer, uint256 units);
}

/**
 * @title CampaignEscrow
 * @notice 브랜드가 캠페인 자금을 예치하고, 성과가 검증될 때만 인플루언서에게
 *         자동 지급되는 범용 성과형 에스크로.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 범용성
 * ─────────────────────────────────────────────────────────────────────────
 * 캠페인은 N개의 Term(지급 항목)으로 구성되며 하나의 수식으로 계산된다.
 *
 *      지급액 = min(검증된 units, 잔여 상한) × unitPrice
 *      단, unitPrice == 0 이면 units 자체를 지급액으로 해석한다 (프라이버시 모드).
 *
 * "조건 충족 여부"는 검증자가 판정하고, 컨트랙트는 얼마를 줄지만 계산한다.
 * → 새 캠페인 유형 추가에 재배포가 불필요하다.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 어테스테이션 데이터 규약 (기본 EAS 경로)
 * ─────────────────────────────────────────────────────────────────────────
 *      abi.encode(uint256 campaignId, uint256 termId, uint256 units, bytes32 snapshotHash, ...)
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 업그레이드 (UUPS)
 * ─────────────────────────────────────────────────────────────────────────
 * ERC-1967 프록시 뒤에 배포한다. 검증 방식은 ITermVerifier로 재배포 없이 교체되지만,
 * 에스크로 회계 자체를 고칠 경로도 필요하므로 UUPS를 함께 둔다.
 *
 * ⚠️ 업그레이드 권한은 자금 인출 권한과 동등하다. owner가 악의적 구현으로 교체하면
 *    예치금을 가져갈 수 있다. **owner는 반드시 멀티시그 또는 타임락이어야 한다.**
 *    이 절충은 PROTOCOL.md §10 owner 권한 감사표에 명시되어 있다.
 *
 * 스토리지 레이아웃 규칙: 이 컨트랙트가 최말단(leaf)이므로 **새 변수는 반드시 맨 뒤에만
 * 추가**한다. 기존 변수의 순서·타입 변경, 중간 삽입, 삭제는 금지다.
 * 부모 컨트랙트(OZ v5)는 전부 ERC-7201 네임스페이스 스토리지라 슬롯을 점유하지 않는다.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 원칙
 * ─────────────────────────────────────────────────────────────────────────
 *  1. 인플루언서는 트랜잭션을 보내지 않는다 (push 지급). 주소만 있으면 된다.
 *  2. 규칙(rulesHash)은 생성 시 봉인되어 사후 변경이 불가능하다.
 *  3. 참가자별 독립 상태 — 한 명의 분쟁이 다른 참가자 지급을 막지 않는다.
 *  4. 브랜드는 정산 유예기간이 끝나기 전까지 자금을 회수할 수 없다.
 *  5. 평판 데이터는 컨트랙트가 보관하지 않는다. EAS 어테스테이션이 원천이며,
 *     오탐은 revoke로 정정된다. 컨트랙트는 지급 동결만 수행한다.
 */
contract CampaignEscrow is Initializable, OwnableUpgradeable, ReentrancyGuardUpgradeable, UUPSUpgradeable {
    using SafeERC20 for IERC20;

    /*//////////////////////////////////////////////////////////////
                                  TYPES
    //////////////////////////////////////////////////////////////*/

    enum Access {
        Open, // 누구나 (검증만 통과하면)
        Allowlist, // 브랜드가 지정한 주소만
        Reputation // 평판 조건 충족 시 자동 참여
    }

    /// @notice 참여 자격 조건 (Access.Reputation일 때만 사용)
    struct Eligibility {
        uint32 minScore; // 최소 평판 점수 (36_500 = 36.5도 스케일)
        uint32 minCategoryCount; // 해당 카테고리 최소 완료 캠페인 수
        uint64 minFollowers; // 플랫폼 API로 검증된 최소 팔로워 수 (지급 기준 아님, 필터 전용)
        uint64 maxAge; // 크리덴셜 최대 허용 나이(초). 0이면 무제한
        bytes32 category; // 0이면 카테고리 무관
        bytes32 platform; // 0이면 플랫폼 무관
    }

    struct Campaign {
        // slot 0
        address brand;
        uint64 deadline; // 신규 성과 인정 종료
        Access access;
        bool cancelled;
        uint8 termCount;
        // slot 1
        address token;
        uint32 claimGrace; // deadline 이후 정산 유예(초). 이 기간엔 지급 가능·회수 불가
        uint32 disputeWindow; // deadline 이후 브랜드가 dispute를 걸 수 있는 기간(초)
        // slot 2
        address attestor;
        // slot 3
        bytes32 rulesHash;
        // slot 4
        uint128 funded;
        uint128 released;
    }

    /// @notice 지급 항목. 캠페인 하나에 여러 개를 붙여 복합 캠페인을 구성한다.
    struct Term {
        // slot 0
        bytes32 schema; // 기본 EAS 경로에서 요구할 스키마 UID
        // slot 1
        bytes32 briefHash; // 콘텐츠 요구사항 명세 해시. 0이면 브리프 없음
        // slot 2
        uint128 unitPrice; // 단위당 지급액. 0이면 units를 금액으로 해석(프라이버시 모드)
        uint120 maxUnitsPerInfluencer; // 인플루언서별 상한. 0이면 무제한
        bool requirePreApproval; // 성과 증명의 refUID가 유효한 사전승인이어야 함
        // slot 3
        uint128 budget;
        uint128 spent;
        // slot 4
        address verifier; // 0이면 기본 EAS 경로
        uint64 retentionPeriod; // 게시 유지 의무(초). 0=없음, PERMANENT=영구
        // ⚠️ 컨트랙트는 이 값을 읽지 않는다. 오프체인 PostChecker가 감시 기준으로 쓰는
        //    선언적 필드이며, 위반 시 freezeForViolation()으로 반영된다 (PROTOCOL §6).
    }

    /*//////////////////////////////////////////////////////////////
                                 STORAGE
        ⚠️ append-only. 순서 변경·중간 삽입·삭제 금지 (업그레이드 안전성)
    //////////////////////////////////////////////////////////////*/

    IEAS public eas;
    IDojangScroll public dojang;
    bytes32 public dojangAttesterId;

    /// @notice true면 신규 캠페인 생성만 차단한다. 기존 캠페인의 지급·회수는 계속 동작한다.
    bool public paused;
    bool public requireVerifiedBrand;
    uint256 public nextCampaignId;

    bytes32 public credentialSchema;
    address public credentialAttestor;
    bytes32 public preApprovalSchema;
    bytes32 public violationSchema;

    mapping(uint256 => Campaign) public campaigns;
    mapping(uint256 => Eligibility) public eligibility;
    mapping(uint256 => mapping(uint256 => Term)) public terms;
    mapping(uint256 => mapping(uint256 => mapping(address => uint128))) public unitsClaimed;
    mapping(uint256 => mapping(address => bool)) public allowlisted;
    mapping(uint256 => mapping(address => bool)) public joined;
    mapping(uint256 => mapping(address => bool)) public frozen; // 분쟁·유지위반으로 지급 동결
    mapping(bytes32 => bool) public usedAttestation;

    /// @notice 참여 근거가 된 크리덴셜 UID. 해당 크리덴셜이 revoke되면 자격을 회수할 수 있다.
    mapping(uint256 => mapping(address => bytes32)) public joinCredential;

    /*//////////////////////////////////////////////////////////////
                                CONSTANTS
    //////////////////////////////////////////////////////////////*/

    /// @notice 영구 게시 의무를 뜻하는 retentionPeriod 값
    uint64 public constant PERMANENT = type(uint64).max;

    /**
     * @notice 정산 유예의 하한.
     * @dev claimGrace는 성과 증명이 늦게 도착하는 인플루언서를 위한 창이다. 0을 허용하면
     *      마감 순간 지급이 닫히고 곧바로 회수가 열려, 일하고 못 받는 경우가 생긴다.
     *      브랜드가 스스로 이 보호를 꺼버릴 수 없게 컨트랙트가 강제한다.
     */
    uint32 public constant MIN_CLAIM_GRACE = 3 days;

    /// @notice 구현체 버전. 업그레이드 후 프록시에서 조회해 반영 여부를 확인한다.
    string public constant VERSION = "0.7.0";

    /// @dev 기본 EAS 경로가 요구하는 최소 데이터 길이 (campaignId, termId, units)
    uint256 private constant PERF_DATA_MIN = 96;
    /// @dev RetentionViolation이 요구하는 최소 길이 (campaignId, termId)
    uint256 private constant VIOLATION_DATA_MIN = 64;
    /// @dev ContentPreApproval이 요구하는 최소 길이 (briefHash)
    uint256 private constant PREAPPROVAL_DATA_MIN = 32;

    /*//////////////////////////////////////////////////////////////
                                 ERRORS
    //////////////////////////////////////////////////////////////*/

    error Paused();
    error NotBrand();
    error NotAttestor();
    error BrandNotVerified();
    error NotAllowlisted();
    error NotEligible();
    error AlreadyJoined();
    error CredentialStale();
    error CredentialStillValid();
    error ScoreTooLow();
    error FollowersTooLow();
    error CategoryCountTooLow();
    error CategoryMismatch();
    error PlatformMismatch();
    error NoTerms();
    error TooManyTerms();
    error UnknownTerm();
    error BudgetMismatch();
    error IncompatibleTermConfig();
    error UnsupportedToken();
    error DeadlinePassed();
    error ClaimWindowClosed();
    error DisputeWindowClosed();
    error GraceNotElapsed();
    error GraceTooShort();
    error DisputeOutlivesGrace();
    error CampaignCancelled();
    error Frozen();
    error TermBudgetExhausted();
    error UnitCapReached();
    error UnitsOverflow();
    error NothingToPay();
    error NothingToRefund();
    error AttestationNotFound();
    error MalformedAttestation();
    error WrongSchema();
    error UntrustedAttester();
    error RecipientMismatch();
    error AttestationRevoked();
    error AttestationExpired();
    error AttestationReused();
    error ScopeMismatch();
    error PreApprovalRequired();
    error PreApprovalInvalid();
    error BriefMismatch();

    /*//////////////////////////////////////////////////////////////
                                 EVENTS
    //////////////////////////////////////////////////////////////*/

    event CampaignCreated(
        uint256 indexed campaignId, address indexed brand, address token, uint256 funded, bytes32 rulesHash
    );
    event TermConfigured(uint256 indexed campaignId, uint256 indexed termId, bytes32 schema, uint256 budget);
    event Allowlisted(uint256 indexed campaignId, address indexed influencer);
    event Joined(uint256 indexed campaignId, address indexed influencer);
    event JoinRevoked(uint256 indexed campaignId, address indexed influencer);
    /// @dev units는 의도적으로 제외한다 — 전환 수가 공개되면 브랜드 매출을 역산할 수 있다.
    event Paid(uint256 indexed campaignId, uint256 indexed termId, address indexed influencer, uint256 amount);
    /// @dev 동결 사유는 온체인에 남기지 않는다. 사유는 EAS 어테스테이션에만 존재하며 revoke로 정정된다.
    event PayoutFrozen(uint256 indexed campaignId, address indexed influencer);
    event PayoutUnfrozen(uint256 indexed campaignId, address indexed influencer);
    event ToppedUp(uint256 indexed campaignId, uint256 indexed termId, uint256 amount);
    event Refunded(uint256 indexed campaignId, uint256 amount);
    event PausedSet(bool paused);

    /*//////////////////////////////////////////////////////////////
                              INITIALIZATION
    //////////////////////////////////////////////////////////////*/

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address _eas, address _dojang, bytes32 _dojangAttesterId, address _owner) external initializer {
        __Ownable_init(_owner);
        __ReentrancyGuard_init();
        __UUPSUpgradeable_init();

        eas = IEAS(_eas);
        dojang = IDojangScroll(_dojang);
        dojangAttesterId = _dojangAttesterId;
    }

    /// @dev ⚠️ 업그레이드 = 자금 인출 권한. owner는 멀티시그·타임락이어야 한다.
    function _authorizeUpgrade(address) internal override onlyOwner {}

    /*//////////////////////////////////////////////////////////////
                                  ADMIN
    //////////////////////////////////////////////////////////////*/

    /// @notice 신규 캠페인 생성만 차단한다. 진행 중 캠페인의 지급·회수는 영향받지 않는다.
    function setPaused(bool v) external onlyOwner {
        paused = v;
        emit PausedSet(v);
    }

    function setRequireVerifiedBrand(bool v) external onlyOwner {
        requireVerifiedBrand = v;
    }

    function setCredentialConfig(bytes32 schema, address attestor) external onlyOwner {
        credentialSchema = schema;
        credentialAttestor = attestor;
    }

    function setPreApprovalSchema(bytes32 schema) external onlyOwner {
        preApprovalSchema = schema;
    }

    function setViolationSchema(bytes32 schema) external onlyOwner {
        violationSchema = schema;
    }

    /*//////////////////////////////////////////////////////////////
                             CAMPAIGN LIFECYCLE
    //////////////////////////////////////////////////////////////*/

    /**
     * @notice 캠페인 생성 및 자금 예치. 호출 전 token.approve(this, sum(budgets)) 필요.
     * @param claimGrace deadline 이후 정산 유예기간(초). 이 기간엔 지급만 가능하고 회수는 불가하다.
     *                   귀속 윈도우(예: 전환 30일)보다 길게 잡아야 인플루언서가 손해를 보지 않는다.
     * @param disputeWindow deadline 이후 브랜드가 dispute()를 걸 수 있는 기간(초).
     *                      0이면 deadline까지만 가능하다. 무기한 동결 권한을 막는 장치다.
     */
    function createCampaign(
        address token,
        address attestor,
        bytes32 rulesHash,
        uint64 deadline,
        uint32 claimGrace,
        uint32 disputeWindow,
        Access access,
        Eligibility calldata elig,
        Term[] calldata newTerms,
        address[] calldata initialAllowlist
    ) external nonReentrant returns (uint256 campaignId) {
        if (paused) revert Paused();
        if (requireVerifiedBrand && !dojang.isVerified(msg.sender, dojangAttesterId)) revert BrandNotVerified();
        if (deadline <= block.timestamp) revert DeadlinePassed();
        if (claimGrace < MIN_CLAIM_GRACE) revert GraceTooShort();
        /**
         * 동결(dispute)이 지급 창보다 늦게까지 열려 있으면, 브랜드가 마감 직전에 동결하고
         * claimGrace가 지나기를 기다렸다가 refundUnreleased로 전액 회수할 수 있다.
         * unfreeze는 owner 권한이라 인플루언서가 스스로 풀 수 없다.
         * 마지막 동결 이후에도 해소할 시간이 남도록 강제한다.
         */
        if (disputeWindow >= claimGrace) revert DisputeOutlivesGrace();

        uint256 termLen = newTerms.length;
        if (termLen == 0) revert NoTerms();
        if (termLen > 32) revert TooManyTerms();

        campaignId = nextCampaignId++;

        uint256 total;
        for (uint256 i; i < termLen;) {
            Term calldata t = newTerms[i];
            _storeTerm(campaignId, i, t);
            total += t.budget;
            emit TermConfigured(campaignId, i, t.schema, t.budget);
            unchecked {
                ++i;
            }
        }
        if (total > type(uint128).max) revert BudgetMismatch();

        uint256 allowLen = initialAllowlist.length;
        for (uint256 i; i < allowLen;) {
            allowlisted[campaignId][initialAllowlist[i]] = true;
            emit Allowlisted(campaignId, initialAllowlist[i]);
            unchecked {
                ++i;
            }
        }

        campaigns[campaignId] = Campaign({
            brand: msg.sender,
            deadline: deadline,
            access: access,
            cancelled: false,
            termCount: uint8(termLen),
            token: token,
            claimGrace: claimGrace,
            disputeWindow: disputeWindow,
            attestor: attestor,
            rulesHash: rulesHash,
            funded: uint128(total),
            released: 0
        });

        if (access == Access.Reputation) eligibility[campaignId] = elig;

        _pullExact(token, total);

        emit CampaignCreated(campaignId, msg.sender, token, total, rulesHash);
    }

    /**
     * @notice 진행 중인 캠페인에 지급 항목을 추가한다. 추가 예산을 함께 예치해야 한다.
     * @dev 봉인 원칙과 충돌하지 않는다 — 기존 Term은 변경할 수 없고 **추가만** 가능하며,
     *      추가는 인플루언서에게 불리해질 수 없다. 새 항목의 규칙은 해당 Term의 briefHash에 담긴다.
     *      캠페인 전역 규칙(rulesHash)은 여전히 불변이다.
     */
    function addTerm(uint256 campaignId, Term calldata newTerm) external nonReentrant returns (uint256 termId) {
        Campaign storage c = campaigns[campaignId];
        if (msg.sender != c.brand) revert NotBrand();
        if (c.cancelled) revert CampaignCancelled();
        if (block.timestamp >= c.deadline) revert DeadlinePassed();

        termId = c.termCount;
        if (termId >= 32) revert TooManyTerms();

        _storeTerm(campaignId, termId, newTerm);
        c.termCount = uint8(termId + 1);
        c.funded += newTerm.budget;

        _pullExact(c.token, newTerm.budget);
        emit TermConfigured(campaignId, termId, newTerm.schema, newTerm.budget);
    }

    /**
     * @notice 특정 항목의 예산을 증액한다.
     * @dev 정산 유예기간 중에도 허용한다 — 예산이 소진된 상태에서 귀속 윈도우 때문에
     *      늦게 도착한 성과를 지급할 수 있어야 인플루언서가 손해를 보지 않는다.
     */
    function topUp(uint256 campaignId, uint256 termId, uint128 amount) external nonReentrant {
        Campaign storage c = campaigns[campaignId];
        if (msg.sender != c.brand) revert NotBrand();
        if (c.cancelled) revert CampaignCancelled();
        if (block.timestamp > uint256(c.deadline) + c.claimGrace) revert ClaimWindowClosed();
        if (termId >= c.termCount) revert UnknownTerm();
        if (amount == 0) revert BudgetMismatch();

        terms[campaignId][termId].budget += amount;
        c.funded += amount;

        _pullExact(c.token, amount);
        emit ToppedUp(campaignId, termId, amount);
    }

    function addToAllowlist(uint256 campaignId, address[] calldata influencers) external {
        if (msg.sender != campaigns[campaignId].brand) revert NotBrand();
        uint256 len = influencers.length;
        for (uint256 i; i < len;) {
            allowlisted[campaignId][influencers[i]] = true;
            emit Allowlisted(campaignId, influencers[i]);
            unchecked {
                ++i;
            }
        }
    }

    /**
     * @notice 평판 크리덴셜을 제시해 캠페인 참여 자격을 획득한다 (Access.Reputation).
     * @dev permissionless — 백엔드가 대신 호출할 수 있어 인플루언서 트랜잭션 0 원칙이 유지된다.
     */
    function joinCampaign(uint256 campaignId, bytes32 credentialUid) external {
        Campaign storage c = campaigns[campaignId];
        if (c.cancelled) revert CampaignCancelled();
        if (c.access != Access.Reputation) revert NotEligible();

        Attestation memory a = eas.getAttestation(credentialUid);
        if (a.uid == bytes32(0)) revert AttestationNotFound();
        if (a.schema != credentialSchema) revert WrongSchema();
        if (a.attester != credentialAttestor) revert UntrustedAttester();
        if (a.revocationTime != 0) revert AttestationRevoked();
        if (a.expirationTime != 0 && a.expirationTime < block.timestamp) revert AttestationExpired();

        address influencer = a.recipient;
        if (joined[campaignId][influencer]) revert AlreadyJoined();

        Eligibility storage e = eligibility[campaignId];
        if (e.maxAge != 0 && block.timestamp > uint256(a.time) + e.maxAge) revert CredentialStale();

        (, uint32 score, bytes32 category, uint32 categoryCount, uint64 followers, bytes32 platform,,) =
            abi.decode(a.data, (address, uint32, bytes32, uint32, uint64, bytes32, uint64, bytes32));

        if (score < e.minScore) revert ScoreTooLow();
        if (followers < e.minFollowers) revert FollowersTooLow();
        if (e.category != bytes32(0)) {
            if (category != e.category) revert CategoryMismatch();
            if (categoryCount < e.minCategoryCount) revert CategoryCountTooLow();
        }
        if (e.platform != bytes32(0) && platform != e.platform) revert PlatformMismatch();

        joined[campaignId][influencer] = true;
        joinCredential[campaignId][influencer] = credentialUid;
        emit Joined(campaignId, influencer);
    }

    /**
     * @notice 참여 근거 크리덴셜이 revoke·만료된 경우 참여 자격을 회수한다.
     * @dev permissionless — 근거가 무효임을 EAS에서 직접 확인하므로 누구나 호출해도 안전하다.
     *      크리덴셜이 여전히 유효하면 revert하므로 임의 축출은 불가능하다.
     *      이미 지급된 금액은 회수하지 않는다 (clawback 불가, PROTOCOL §6.1).
     */
    function revokeJoin(uint256 campaignId, address influencer) external {
        if (!joined[campaignId][influencer]) revert NotEligible();

        bytes32 uid = joinCredential[campaignId][influencer];
        Attestation memory a = eas.getAttestation(uid);

        bool invalid = a.uid == bytes32(0) || a.revocationTime != 0
            || (a.expirationTime != 0 && a.expirationTime < block.timestamp);
        if (!invalid) revert CredentialStillValid();

        joined[campaignId][influencer] = false;
        delete joinCredential[campaignId][influencer];
        emit JoinRevoked(campaignId, influencer);
    }

    /**
     * @notice 성과를 검증하고 해당 항목의 지급분을 인플루언서에게 보낸다.
     * @param ref 기본 경로에서는 EAS attestation UID. 커스텀 verifier에서는 그 검증자가 해석한다.
     * @dev permissionless. deadline + claimGrace 까지 호출 가능하다.
     */
    function pay(uint256 campaignId, uint256 termId, bytes32 ref) external nonReentrant {
        Campaign storage c = campaigns[campaignId];
        if (c.cancelled) revert CampaignCancelled();
        if (block.timestamp > uint256(c.deadline) + c.claimGrace) revert ClaimWindowClosed();
        if (termId >= c.termCount) revert UnknownTerm();

        Term storage t = terms[campaignId][termId];

        address influencer;
        uint256 units;
        if (t.verifier != address(0)) {
            if (usedAttestation[ref]) revert AttestationReused();
            (influencer, units) = ITermVerifier(t.verifier).verify(campaignId, termId, ref);
            if (influencer == address(0)) revert RecipientMismatch();
        } else {
            bytes32 refUid;
            (influencer, units, refUid) = _verifyAttestation(campaignId, termId, ref, c.attestor);
            if (t.requirePreApproval) _verifyPreApproval(refUid, influencer, t.briefHash, c.attestor);
        }

        if (c.access == Access.Allowlist && !allowlisted[campaignId][influencer]) revert NotAllowlisted();
        if (c.access == Access.Reputation && !joined[campaignId][influencer]) revert NotEligible();
        if (frozen[campaignId][influencer]) revert Frozen();

        if (units > type(uint120).max) revert UnitsOverflow();
        uint128 payableUnits = uint128(units);

        // 인플루언서별 상한
        // ⚠️ 프라이버시 모드(unitPrice == 0)에서는 units가 금액이므로 이 상한도 금액 단위다.
        if (t.maxUnitsPerInfluencer != 0) {
            uint128 already = unitsClaimed[campaignId][termId][influencer];
            if (already >= t.maxUnitsPerInfluencer) revert UnitCapReached();
            uint128 room = t.maxUnitsPerInfluencer - already;
            if (payableUnits > room) payableUnits = room;
        }

        // unitPrice == 0 이면 units 자체가 금액이다 (단가를 온체인에 노출하지 않는 프라이버시 모드)
        uint256 amount = t.unitPrice == 0 ? uint256(payableUnits) : uint256(payableUnits) * t.unitPrice;

        // 항목 예산 상한. 초과분은 절삭하되 amount와 payableUnits가 항상 정확히 대응하게 맞춘다
        // (내림 나머지를 얹어주면 unitsClaimed 회계가 어긋나 인플루언서별 상한을 미세하게 넘길 수 있다).
        uint256 budgetRoom = uint256(t.budget) - t.spent;
        if (budgetRoom == 0) revert TermBudgetExhausted();
        if (amount > budgetRoom) {
            if (t.unitPrice == 0) {
                amount = budgetRoom;
                payableUnits = uint128(amount);
            } else {
                payableUnits = uint128(budgetRoom / t.unitPrice);
                amount = uint256(payableUnits) * t.unitPrice;
            }
        }
        if (amount == 0) revert NothingToPay();

        // Effects — amount <= budgetRoom <= t.budget <= uint128.max 이므로 캐스팅이 안전하다
        unitsClaimed[campaignId][termId][influencer] += payableUnits;
        t.spent += uint128(amount);
        c.released += uint128(amount);
        usedAttestation[ref] = true;

        // Interaction
        IERC20(c.token).safeTransfer(influencer, amount);

        emit Paid(campaignId, termId, influencer, amount);
    }

    /*//////////////////////////////////////////////////////////////
                          FREEZE · DISPUTE · REFUND
    //////////////////////////////////////////////////////////////*/

    /**
     * @notice 브랜드가 특정 인플루언서만 동결 (부분 홀드). 다른 참가자 지급은 계속된다.
     * @dev deadline + disputeWindow 이후에는 걸 수 없다. 브랜드가 무기한 동결 권한을
     *      쥐고 있으면 인플루언서 입장에서 에스크로의 이행 보증이 성립하지 않는다.
     */
    function dispute(uint256 campaignId, address influencer) external {
        Campaign storage c = campaigns[campaignId];
        if (msg.sender != c.brand) revert NotBrand();
        if (block.timestamp > uint256(c.deadline) + c.disputeWindow) revert DisputeWindowClosed();
        frozen[campaignId][influencer] = true;
        emit PayoutFrozen(campaignId, influencer);
    }

    /**
     * @notice 게시 유지의무 위반에 따른 지급 동결.
     * @dev 컨트랙트는 위반 이력을 저장하지 않는다. 평판 데이터의 원천은 EAS 어테스테이션이며
     *      오탐은 revoke로 정정된다. 여기서는 잔여 지급 동결만 수행한다.
     */
    function freezeForViolation(uint256 campaignId, uint256 termId, bytes32 violationUid) external {
        Campaign storage c = campaigns[campaignId];
        if (msg.sender != c.attestor) revert NotAttestor();

        Attestation memory v = eas.getAttestation(violationUid);
        if (v.uid == bytes32(0)) revert AttestationNotFound();
        if (v.schema != violationSchema) revert WrongSchema();
        if (v.attester != c.attestor) revert UntrustedAttester();
        if (v.revocationTime != 0) revert AttestationRevoked();
        if (v.recipient == address(0)) revert RecipientMismatch();
        if (usedAttestation[violationUid]) revert AttestationReused();

        bytes memory d = v.data;
        if (d.length < VIOLATION_DATA_MIN) revert MalformedAttestation();
        uint256 cid;
        uint256 tid;
        assembly {
            cid := mload(add(d, 0x20))
            tid := mload(add(d, 0x40))
        }
        if (cid != campaignId || tid != termId) revert ScopeMismatch();

        usedAttestation[violationUid] = true;
        frozen[campaignId][v.recipient] = true;
        emit PayoutFrozen(campaignId, v.recipient);
    }

    /**
     * @notice 동결 해제. 분쟁 해소와 위반 오탐 구제를 겸한다.
     * @dev 위반 어테스테이션 자체는 EAS에서 revoke해야 평판에 반영된다.
     */
    function unfreeze(uint256 campaignId, address influencer) external onlyOwner {
        frozen[campaignId][influencer] = false;
        emit PayoutUnfrozen(campaignId, influencer);
    }

    /**
     * @notice 정산 유예기간 종료 후 미지급 잔액을 브랜드에 반환한다.
     * @dev deadline 직후가 아니라 deadline + claimGrace 이후여야 한다.
     *      전환 귀속 윈도우 때문에 성과 증명이 늦게 나오는 인플루언서를 보호한다.
     */
    function refundUnreleased(uint256 campaignId) external nonReentrant {
        Campaign storage c = campaigns[campaignId];
        if (msg.sender != c.brand) revert NotBrand();
        if (block.timestamp < uint256(c.deadline) + c.claimGrace) revert GraceNotElapsed();

        uint256 remaining = uint256(c.funded) - c.released;
        if (remaining == 0) revert NothingToRefund();

        c.released = c.funded;
        c.cancelled = true;

        IERC20(c.token).safeTransfer(c.brand, remaining);
        emit Refunded(campaignId, remaining);
    }

    /*//////////////////////////////////////////////////////////////
                                INTERNAL
    //////////////////////////////////////////////////////////////*/

    /// @dev Term 저장 + 설정 검증. 생성과 추가가 같은 규칙을 쓰도록 한 곳에 모은다.
    function _storeTerm(uint256 campaignId, uint256 termId, Term calldata t) private {
        if (t.budget == 0) revert BudgetMismatch();
        // 사전승인은 EAS refUID 체인 위에서만 성립한다. 커스텀 verifier는 refUID를 돌려주지
        // 않으므로 이 조합은 요구사항이 조용히 무시되는 결과가 된다 → 설정 시점에 거부한다.
        if (t.requirePreApproval && t.verifier != address(0)) revert IncompatibleTermConfig();

        terms[campaignId][termId] = Term({
            schema: t.schema,
            briefHash: t.briefHash,
            unitPrice: t.unitPrice,
            maxUnitsPerInfluencer: t.maxUnitsPerInfluencer,
            requirePreApproval: t.requirePreApproval,
            budget: t.budget,
            spent: 0,
            verifier: t.verifier,
            retentionPeriod: t.retentionPeriod
        });
    }

    /// @dev fee-on-transfer / rebasing 토큰 방어 — 실수령액이 다르면 거부한다
    function _pullExact(address token, uint256 amount) private {
        uint256 before = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        if (IERC20(token).balanceOf(address(this)) - before != amount) revert UnsupportedToken();
    }

    function _verifyAttestation(uint256 campaignId, uint256 termId, bytes32 uid, address expectedAttestor)
        private
        view
        returns (address influencer, uint256 units, bytes32 refUid)
    {
        if (usedAttestation[uid]) revert AttestationReused();

        Attestation memory a = eas.getAttestation(uid);
        if (a.uid == bytes32(0)) revert AttestationNotFound();
        if (a.schema != terms[campaignId][termId].schema) revert WrongSchema();
        if (a.attester != expectedAttestor) revert UntrustedAttester();
        if (a.revocationTime != 0) revert AttestationRevoked();
        if (a.expirationTime != 0 && a.expirationTime < block.timestamp) revert AttestationExpired();
        if (a.recipient == address(0)) revert RecipientMismatch();

        bytes memory data = a.data;
        // 길이를 확인하지 않으면 짧은 data에서 mload가 배열 경계를 넘어 인접 메모리를 읽는다.
        if (data.length < PERF_DATA_MIN) revert MalformedAttestation();
        uint256 cid;
        uint256 tid;
        uint256 u;
        assembly {
            cid := mload(add(data, 0x20))
            tid := mload(add(data, 0x40))
            u := mload(add(data, 0x60))
        }
        if (cid != campaignId || tid != termId) revert ScopeMismatch();

        influencer = a.recipient;
        units = u;
        refUid = a.refUID;
    }

    /// @dev ContentPreApproval: abi.encode(bytes32 briefHash, bytes32 draftHash, address influencer, ...)
    function _verifyPreApproval(bytes32 refUid, address influencer, bytes32 briefHash, address expectedAttestor)
        private
        view
    {
        if (refUid == bytes32(0)) revert PreApprovalRequired();

        Attestation memory p = eas.getAttestation(refUid);
        if (p.uid == bytes32(0)) revert PreApprovalInvalid();
        if (p.schema != preApprovalSchema) revert PreApprovalInvalid();
        if (p.attester != expectedAttestor) revert UntrustedAttester();
        if (p.recipient != influencer) revert RecipientMismatch();
        if (p.revocationTime != 0) revert AttestationRevoked();

        bytes memory d = p.data;
        if (d.length < PREAPPROVAL_DATA_MIN) revert MalformedAttestation();
        bytes32 approvedBrief;
        assembly {
            approvedBrief := mload(add(d, 0x20))
        }
        if (approvedBrief != briefHash) revert BriefMismatch();
    }
}
