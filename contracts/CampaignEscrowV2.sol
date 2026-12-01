// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {EIP712Upgradeable} from "@openzeppelin/contracts-upgradeable/utils/cryptography/EIP712Upgradeable.sol";
import {Attestation, IEAS} from "./CampaignEscrow.sol";

/**
 * @title CampaignEscrowV2 — 적립과 받기 (ESCROW-V2.md)
 * @notice 광고주가 원하는 토큰으로 예치하고, 우리 어테스터의 증명이 EAS 에 들어오는 순간 **적립**되며,
 *         받는 사람이 원할 때 **받는다** (`claim`). v1 의 `pay()` (증명 뒤 서버가 송금)는 없다.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 리졸버
 * ─────────────────────────────────────────────────────────────────────────
 * 이 프록시가 참여 · 적립 스키마의 EAS 리졸버다. EAS 가 `attest` 안에서 이 컨트랙트를 부르고,
 * 여기서 되돌리면 발급 자체가 되돌려진다 → "증명은 있는데 적립은 안 된" 상태가 없다.
 *
 *  - EAS 만 부를 수 있다 (`onlyEAS`). 아니면 누구나 가짜 Attestation 으로 잔고를 만든다
 *  - 스키마를 먼저 가른다 (`schemaKind`). 스키마 등록은 누구나 할 수 있고 리졸버로 이 주소를 지정할 수 있다
 *  - 철회는 언제나 거부한다. 적립은 되돌리지 않는다 — 바로잡기는 동결로 한다
 *  - 리졸버 안에서 밖으로 쓰는 호출을 하지 않는다 (EAS 읽기만 — 사전승인 확인)
 *
 * ⚠️ 스키마의 리졸버 주소는 영원히 고정된다. 이 **프록시** 주소를 리졸버로 등록한다.
 * ⚠️ 업그레이드 권한 = 금고 권한. 안 받은 돈이 금고에 머무르므로 메인넷에서는 owner 를 멀티시그 + 타임락으로.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 데이터 규약
 * ─────────────────────────────────────────────────────────────────────────
 *  참여: abi.encode(uint256 campaignId, uint32 score, bytes32 category, uint32 categoryCount, uint64 followers, bytes32 platform)
 *  적립: abi.encode(uint256 campaignId, uint256 termId, uint256 units, bytes32 workId,
 *                   bytes32 snapshotHash, bytes32 conditionHash, uint256 observedValue, uint8 sourceKind, uint64 observedAt)
 *
 *  사전승인: abi.encode(uint256 campaignId, uint256 termId, bytes32 briefHash, bytes32 draftHash) — 캠페인 · 항목에 묶이고 한 번 쓴다
 *
 * `workId` 는 "같은 일" 의 열쇠다. 캠페인 안에서 한 번만 적립된다 — 같은 글 · 같은 초대가 두 번 나가지 않는다.
 *
 * ⚠️ `observedAt <= deadline` 은 보지 않는다. 게시 유지 보너스 · 친구 유지 보너스는 **마감 뒤 유예 안에** 관측되는 게
 *    정상이다 (게시 7일 뒤). 마감 뒤 성과를 받을지는 항목마다 다르므로 판정자(어테스터)가 정한다.
 */
contract CampaignEscrowV2 is
    Initializable,
    OwnableUpgradeable,
    ReentrancyGuardUpgradeable,
    UUPSUpgradeable,
    EIP712Upgradeable
{
    using SafeERC20 for IERC20;

    /*//////////////////////////////////////////////////////////////
                                 TYPES
    //////////////////////////////////////////////////////////////*/

    enum Access {
        Allowlist, // 광고주가 지정한 주소만 (addToAllowlist)
        Reputation // 우리 어테스터의 참여 증명이 문턱을 넘은 사람
    }

    enum SchemaKind {
        None,
        Join,
        Perf
    }

    enum PauseKind {
        Create,
        Accrue,
        Claim
    }

    struct Eligibility {
        uint32 minScore;
        uint32 minCategoryCount;
        uint64 minFollowers;
        bytes32 category; // 0 이면 분야 무관
        bytes32 platform; // 0 이면 매체 무관
    }

    struct Campaign {
        address brand;
        uint64 deadline; // 새 성과 인정 끝
        Access access;
        bool cancelled; // 환불됨 — 적립 · 예산 추가가 막힌다. 받기는 된다
        uint8 termCount;
        address token; // 광고주가 고른 정산 자산
        uint32 claimGrace; // 마감 뒤 적립 유예(초). 이 동안 환불 불가
        uint32 disputeWindow; // 마감 뒤 광고주가 분쟁을 걸 수 있는 기간(초)
        address attestor; // 이 캠페인의 참여 · 성과를 판정하는 발급자
        bytes32 rulesHash;
        uint128 funded;
        uint128 accrued;
        uint128 refunded;
    }

    struct Term {
        bytes32 briefHash; // 항목 규칙 해시. 사전승인이 이것과 대조된다
        uint128 unitPrice; // 0 이면 units 자체가 금액
        uint120 maxUnitsPerInfluencer; // 0 이면 무제한
        bool requirePreApproval;
        uint128 budget;
        uint128 spent;
        uint64 retentionPeriod; // 선언적. 컨트랙트는 읽지 않는다 (위반은 동결로)
    }

    /// @custom:storage-location erc7201:naru.escrow.v2
    struct Layout {
        IEAS eas;
        uint256 nextCampaignId;
        bool pausedCreate;
        bool pausedAccrue;
        bool pausedClaim;
        bytes32 preApprovalSchema;
        bytes32 violationSchema;
        mapping(bytes32 => SchemaKind) schemaKind;
        mapping(uint256 => Campaign) campaigns;
        mapping(uint256 => Eligibility) eligibility;
        mapping(uint256 => mapping(uint256 => Term)) terms;
        mapping(uint256 => mapping(uint256 => mapping(address => uint128))) unitsAccrued;
        mapping(uint256 => mapping(address => bool)) allowlisted;
        mapping(uint256 => mapping(address => bool)) joined;
        mapping(uint256 => mapping(address => bool)) frozen;
        mapping(uint256 => mapping(bytes32 => bool)) workUsed;
        mapping(bytes32 => bool) violationUsed;
        mapping(address => mapping(address => uint256)) claimable; // 사람 → 토큰 → 잔고
        mapping(address => uint256) owed; // 토큰 → 적립됐지만 안 받은 합
        mapping(address => uint256) nonces; // 서명 받기
        mapping(address => bool) trustedAttestor; // 캠페인을 판정할 수 있는 발급자 (소유자가 관리)
        mapping(bytes32 => bool) preApprovalUsed; // 승인 한 장은 적립 한 번
    }

    // keccak256(abi.encode(uint256(keccak256("naru.escrow.v2")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant LAYOUT_SLOT = 0x700c62fced7fca7480a68ce7edb96fed5a2f96cfe84029802a1c09a5472a6400;

    function _l() private pure returns (Layout storage l) {
        bytes32 slot = LAYOUT_SLOT;
        assembly {
            l.slot := slot
        }
    }

    /*//////////////////////////////////////////////////////////////
                                CONSTANTS
    //////////////////////////////////////////////////////////////*/

    string public constant VERSION = "2.2.0";
    /// @notice v1 캠페인 id 와 겹치지 않게 v2 는 이 번호부터 센다 (ESCROW-V2.md §7)
    uint256 public constant FIRST_CAMPAIGN_ID = 1_000_000;
    uint32 public constant MIN_CLAIM_GRACE = 3 days;
    uint256 public constant MAX_TERMS = 32;
    bytes32 public constant CLAIM_TYPEHASH =
        keccak256("Claim(address who,address token,address to,uint256 nonce,uint256 deadline)");

    /*//////////////////////////////////////////////////////////////
                                 ERRORS
    //////////////////////////////////////////////////////////////*/

    error NotEAS();
    error UnknownSchema();
    error Irrevocable();
    error NotPayable();
    error Paused();
    error NotBrand();
    error NotAttestor();
    error NotAllowlisted();
    error NotEligible();
    error AlreadyJoined();
    error ScoreTooLow();
    error FollowersTooLow();
    error CategoryCountTooLow();
    error CategoryMismatch();
    error PlatformMismatch();
    error NoTerms();
    error TooManyTerms();
    error UnknownTerm();
    error UnknownCampaign();
    error BudgetMismatch();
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
    error NothingToAccrue();
    error NothingToRefund();
    error NothingToClaim();
    error WorkAlreadyAccrued();
    error MissingWorkId();
    error MalformedAttestation();
    error RecipientMismatch();
    error AttestationExpired();
    error AttestationNotFound();
    error AttestationRevoked();
    error AttestationReused();
    error WrongSchema();
    error UntrustedAttester();
    error ScopeMismatch();
    error PreApprovalRequired();
    error PreApprovalInvalid();
    error BriefMismatch();
    error BadRecipient();
    error SignatureExpired();
    error BadSignature();
    error UntrustedCampaignAttestor();
    error DeadlineNotLater();

    /*//////////////////////////////////////////////////////////////
                                 EVENTS
    //////////////////////////////////////////////////////////////*/

    /// @dev 색인기가 `campaigns()` 를 다시 읽지 않아도 되게 조건을 전부 싣는다 (보안 리뷰 M3)
    event CampaignCreated(
        uint256 indexed campaignId,
        address indexed brand,
        address indexed attestor,
        address token,
        uint256 funded,
        bytes32 rulesHash,
        uint64 deadline,
        uint32 claimGrace,
        uint32 disputeWindow,
        Access access
    );
    event TermConfigured(
        uint256 indexed campaignId,
        uint256 indexed termId,
        uint256 budget,
        uint128 unitPrice,
        uint120 maxUnitsPerInfluencer,
        bool requirePreApproval,
        bytes32 briefHash
    );
    event Allowlisted(uint256 indexed campaignId, address indexed influencer);
    event Joined(uint256 indexed campaignId, address indexed influencer);
    event DeadlineExtended(uint256 indexed campaignId, uint64 from, uint64 to);
    /// @dev 실제 적립액. 증명의 units 와 다를 수 있다 (상한 · 예산 절삭)
    event Accrued(
        uint256 indexed campaignId, uint256 indexed termId, address indexed influencer, uint256 amount, bytes32 uid
    );
    event Claimed(address indexed who, address indexed token, address to, uint256 amount);
    event PayoutFrozen(uint256 indexed campaignId, address indexed influencer);
    event PayoutUnfrozen(uint256 indexed campaignId, address indexed influencer);
    event BrandMigrated(uint256 indexed campaignId, address indexed from, address indexed to);
    event ToppedUp(uint256 indexed campaignId, uint256 indexed termId, uint256 amount);
    event Refunded(uint256 indexed campaignId, uint256 amount);
    event PausedSet(PauseKind kind, bool paused);
    event SchemaSet(bytes32 indexed schema, SchemaKind kind);
    event PreApprovalSchemaSet(bytes32 schema);
    event ViolationSchemaSet(bytes32 schema);
    event AttestorTrusted(address indexed attestor, bool trusted);
    event NonceCancelled(address indexed who, uint256 nonce);

    /*//////////////////////////////////////////////////////////////
                              INITIALIZATION
    //////////////////////////////////////////////////////////////*/

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address _eas, address _owner) external initializer {
        if (_eas == address(0)) revert BadRecipient();
        __Ownable_init(_owner);
        __ReentrancyGuard_init();
        __UUPSUpgradeable_init();
        __EIP712_init("NARU Escrow", "2");
        Layout storage l = _l();
        l.eas = IEAS(_eas);
        l.nextCampaignId = FIRST_CAMPAIGN_ID;
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}

    /*//////////////////////////////////////////////////////////////
                                  ADMIN
    //////////////////////////////////////////////////////////////*/

    /// @notice 이 리졸버가 받을 스키마. 2단계에서 새 스키마를 붙이고 1단계 것을 끈다 (None)
    function setSchemaKind(bytes32 schema, SchemaKind kind) external onlyOwner {
        _l().schemaKind[schema] = kind;
        emit SchemaSet(schema, kind);
    }

    function setPreApprovalSchema(bytes32 schema) external onlyOwner {
        _l().preApprovalSchema = schema;
        emit PreApprovalSchemaSet(schema);
    }

    function setViolationSchema(bytes32 schema) external onlyOwner {
        _l().violationSchema = schema;
        emit ViolationSchemaSet(schema);
    }

    /**
     * @notice 캠페인을 판정할 수 있는 발급자 (보안 리뷰 M2).
     * @dev 광고주가 아무 주소를 어테스터로 고르면 자기를 어테스터로 두고 차명 주소에 예산을 적립해 유예 전에
     *      회수하거나, 분쟁 기간과 무관하게 동결할 수 있다. 판정자는 우리 어테스터 · 소유자가 허락한 발급자뿐이다.
     *      SaaS 프로젝트가 자기 어테스터를 쓰게 되면 여기에 더한다. 빼도 이미 만든 캠페인은 그대로 돈다.
     */
    function setTrustedAttestor(address attestor, bool trusted) external onlyOwner {
        _l().trustedAttestor[attestor] = trusted;
        emit AttestorTrusted(attestor, trusted);
    }

    /// @notice 사고 때 만들기 · 적립 · 받기를 따로 멈춘다
    function setPaused(PauseKind kind, bool v) external onlyOwner {
        Layout storage l = _l();
        if (kind == PauseKind.Create) l.pausedCreate = v;
        else if (kind == PauseKind.Accrue) l.pausedAccrue = v;
        else l.pausedClaim = v;
        emit PausedSet(kind, v);
    }

    /**
     * @notice 광고주 키가 노출됐을 때 캠페인의 광고주 자리를 새 주소로 옮긴다 (2026-12-01).
     * @dev 옛 배포 키 `0x0E26` 이 git 기록에 남아 있는데, 광고주는 마감 뒤 남은 예산 회수 · 분쟁 동결 · 메타 발급 권한을 쥔다.
     *      `from` 을 함께 받아 지금 광고주가 그 주소인 캠페인만 옮긴다 — 소유자라도 남의 캠페인을 가로채지 못하게.
     *      돈 · 항목 · 적립 · 마감은 건드리지 않는다. 메타 어테스테이션은 광고주가 발급하므로 새 광고주가 다시 낸다.
     */
    function migrateBrand(uint256[] calldata campaignIds, address from, address to) external onlyOwner {
        if (to == address(0) || to == from) revert BadRecipient();
        Layout storage l = _l();
        for (uint256 i; i < campaignIds.length; ++i) {
            Campaign storage c = l.campaigns[campaignIds[i]];
            if (c.brand == address(0)) revert UnknownCampaign();
            if (c.brand != from) revert NotBrand();
            c.brand = to;
            emit BrandMigrated(campaignIds[i], from, to);
        }
    }

    /// @notice 동결 해제. 분쟁 해소와 위반 오탐 구제를 겸한다
    function unfreeze(uint256 campaignId, address influencer) external onlyOwner {
        _l().frozen[campaignId][influencer] = false;
        emit PayoutUnfrozen(campaignId, influencer);
    }

    /*//////////////////////////////////////////////////////////////
                             CAMPAIGN LIFECYCLE
    //////////////////////////////////////////////////////////////*/

    /**
     * @notice 캠페인을 만들고 예산을 예치한다. 호출 전 token.approve(this, Σ budget) 필요.
     * @param token 광고주가 고른 정산 자산 (수수료 · 리베이스 토큰은 `_pullExact` 가 거절한다)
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
        Layout storage l = _l();
        if (l.pausedCreate) revert Paused();
        if (deadline <= block.timestamp) revert DeadlinePassed();
        if (claimGrace < MIN_CLAIM_GRACE) revert GraceTooShort();
        /* 분쟁이 유예보다 늦게까지 열려 있으면 마감 직전 동결 → 유예 끝 → 전액 환불이 된다 (v1 과 같다) */
        if (disputeWindow >= claimGrace) revert DisputeOutlivesGrace();
        if (token == address(0)) revert BadRecipient();
        if (!l.trustedAttestor[attestor]) revert UntrustedCampaignAttestor();

        uint256 termLen = newTerms.length;
        if (termLen == 0) revert NoTerms();
        if (termLen > MAX_TERMS) revert TooManyTerms();

        campaignId = l.nextCampaignId++;

        uint256 total;
        for (uint256 i; i < termLen; ++i) {
            _storeTerm(campaignId, i, newTerms[i]);
            total += newTerms[i].budget;
            _emitTerm(campaignId, i, newTerms[i]);
        }
        if (total > type(uint128).max) revert BudgetMismatch();

        for (uint256 i; i < initialAllowlist.length; ++i) {
            l.allowlisted[campaignId][initialAllowlist[i]] = true;
            emit Allowlisted(campaignId, initialAllowlist[i]);
        }

        Campaign storage c = l.campaigns[campaignId];
        c.brand = msg.sender;
        c.deadline = deadline;
        c.access = access;
        c.termCount = uint8(termLen);
        c.token = token;
        c.claimGrace = claimGrace;
        c.disputeWindow = disputeWindow;
        c.attestor = attestor;
        c.rulesHash = rulesHash;
        c.funded = uint128(total);

        if (access == Access.Reputation) l.eligibility[campaignId] = elig;

        _pullExact(token, total);
        emit CampaignCreated(
            campaignId, msg.sender, attestor, token, total, rulesHash, deadline, claimGrace, disputeWindow, access
        );
    }

    /// @notice 항목 추가. 기존 항목은 못 바꾸고 더할 수만 있다 — 참여자에게 불리해질 수 없다
    function addTerm(uint256 campaignId, Term calldata newTerm) external nonReentrant returns (uint256 termId) {
        Campaign storage c = _brandCampaign(campaignId);
        if (c.cancelled) revert CampaignCancelled();
        if (block.timestamp >= c.deadline) revert DeadlinePassed();
        termId = c.termCount;
        if (termId >= MAX_TERMS) revert TooManyTerms();

        _storeTerm(campaignId, termId, newTerm);
        c.termCount = uint8(termId + 1);
        c.funded += newTerm.budget;

        _pullExact(c.token, newTerm.budget);
        _emitTerm(campaignId, termId, newTerm);
    }

    /// @notice 항목 예산 증액. 유예 중에도 된다 — 늦게 온 성과를 적립할 수 있어야 한다
    function topUp(uint256 campaignId, uint256 termId, uint128 amount) external nonReentrant {
        Campaign storage c = _brandCampaign(campaignId);
        if (c.cancelled) revert CampaignCancelled();
        if (block.timestamp > uint256(c.deadline) + c.claimGrace) revert ClaimWindowClosed();
        if (termId >= c.termCount) revert UnknownTerm();
        if (amount == 0) revert BudgetMismatch();

        _l().terms[campaignId][termId].budget += amount;
        c.funded += amount;

        _pullExact(c.token, amount);
        emit ToppedUp(campaignId, termId, amount);
    }

    /**
     * @notice 마감을 늦춘다. 앞당기지는 못한다 — 참여자가 믿고 시작한 기간을 줄이면 안 된다.
     * @dev 끝난 시즌은 못 살린다. 마감이 지나면 유예 · 회수 시점이 이미 흘러가고 있어서, 되살리면 그 셈이 흔들린다.
     *      늦추면 회수도 같이 늦어진다 — 광고주 자기 돈이 묶이는 것뿐이라 상한은 두지 않는다
     */
    function extendDeadline(uint256 campaignId, uint64 newDeadline) external {
        Campaign storage c = _brandCampaign(campaignId);
        if (c.cancelled) revert CampaignCancelled();
        if (block.timestamp >= c.deadline) revert DeadlinePassed();
        if (newDeadline <= c.deadline) revert DeadlineNotLater();
        emit DeadlineExtended(campaignId, c.deadline, newDeadline);
        c.deadline = newDeadline;
    }

    function addToAllowlist(uint256 campaignId, address[] calldata influencers) external {
        _brandCampaign(campaignId);
        Layout storage l = _l();
        for (uint256 i; i < influencers.length; ++i) {
            l.allowlisted[campaignId][influencers[i]] = true;
            emit Allowlisted(campaignId, influencers[i]);
        }
    }

    /**
     * @notice 유예가 지나면 적립되지 않은 예산을 광고주에게 돌려준다.
     * @dev 적립된 돈(받았든 안 받았든)은 돌려주지 않는다 — 그 사람 것이다. 받기는 환불과 무관하게 된다.
     */
    function refundUnreleased(uint256 campaignId) external nonReentrant {
        Campaign storage c = _brandCampaign(campaignId);
        if (block.timestamp < uint256(c.deadline) + c.claimGrace) revert GraceNotElapsed();
        uint256 remaining = uint256(c.funded) - c.accrued - c.refunded;
        if (remaining == 0) revert NothingToRefund();

        c.refunded += uint128(remaining);
        c.cancelled = true;

        IERC20(c.token).safeTransfer(c.brand, remaining);
        emit Refunded(campaignId, remaining);
    }

    /*//////////////////////////////////////////////////////////////
                          FREEZE · DISPUTE
        동결은 **적립만** 막는다. 이미 적립된 잔고는 언제나 받을 수 있다 (ESCROW-V2.md §3.7)
    //////////////////////////////////////////////////////////////*/

    function dispute(uint256 campaignId, address influencer) external {
        Campaign storage c = _brandCampaign(campaignId);
        if (block.timestamp > uint256(c.deadline) + c.disputeWindow) revert DisputeWindowClosed();
        _l().frozen[campaignId][influencer] = true;
        emit PayoutFrozen(campaignId, influencer);
    }

    /// @notice 게시 유지 위반 증명으로 동결한다. 같은 위반 증명은 한 번만 쓴다
    function freezeForViolation(uint256 campaignId, uint256 termId, bytes32 violationUid) external {
        Layout storage l = _l();
        Campaign storage c = l.campaigns[campaignId];
        if (msg.sender != c.attestor) revert NotAttestor();
        if (l.violationUsed[violationUid]) revert AttestationReused();

        Attestation memory v = l.eas.getAttestation(violationUid);
        if (v.uid == bytes32(0)) revert AttestationNotFound();
        if (v.schema != l.violationSchema) revert WrongSchema();
        if (v.attester != c.attestor) revert UntrustedAttester();
        if (v.revocationTime != 0) revert AttestationRevoked();
        if (v.recipient == address(0)) revert RecipientMismatch();
        if (v.data.length < 64) revert MalformedAttestation();
        (uint256 cid, uint256 tid) = abi.decode(v.data, (uint256, uint256));
        if (cid != campaignId || tid != termId) revert ScopeMismatch();

        l.violationUsed[violationUid] = true;
        l.frozen[campaignId][v.recipient] = true;
        emit PayoutFrozen(campaignId, v.recipient);
    }

    /*//////////////////////////////////////////////////////////////
                         EAS RESOLVER (ISchemaResolver)
    //////////////////////////////////////////////////////////////*/

    modifier onlyEAS() {
        if (msg.sender != address(_l().eas)) revert NotEAS();
        _;
    }

    function isPayable() external pure returns (bool) {
        return false;
    }

    function attest(Attestation calldata a) external payable onlyEAS returns (bool) {
        if (msg.value != 0) revert NotPayable();
        _onAttest(a);
        return true;
    }

    function multiAttest(Attestation[] calldata list, uint256[] calldata values)
        external
        payable
        onlyEAS
        returns (bool)
    {
        if (msg.value != 0) revert NotPayable();
        for (uint256 i; i < list.length; ++i) {
            if (values[i] != 0) revert NotPayable();
            _onAttest(list[i]);
        }
        return true;
    }

    /// @dev 적립은 되돌리지 않는다. 스키마도 철회 불가로 등록하지만, 한 번 더 막는다
    function revoke(Attestation calldata) external payable onlyEAS returns (bool) {
        revert Irrevocable();
    }

    function multiRevoke(Attestation[] calldata, uint256[] calldata) external payable onlyEAS returns (bool) {
        revert Irrevocable();
    }

    function _onAttest(Attestation calldata a) private {
        SchemaKind kind = _l().schemaKind[a.schema];
        if (kind == SchemaKind.Join) _onJoin(a);
        else if (kind == SchemaKind.Perf) _onAccrue(a);
        else revert UnknownSchema();
    }

    function _commonChecks(Attestation calldata a, Campaign storage c) private view {
        if (c.brand == address(0)) revert UnknownCampaign();
        if (a.attester != c.attestor) revert UntrustedAttester();
        if (a.expirationTime != 0) revert AttestationExpired();
        if (a.revocable) revert Irrevocable();
        if (a.recipient == address(0) || a.recipient == address(this)) revert RecipientMismatch();
        if (c.cancelled) revert CampaignCancelled();
    }

    function _onJoin(Attestation calldata a) private {
        if (a.data.length < 192) revert MalformedAttestation();
        (uint256 campaignId, uint32 score, bytes32 category, uint32 categoryCount, uint64 followers, bytes32 platform)
        = abi.decode(a.data, (uint256, uint32, bytes32, uint32, uint64, bytes32));

        Layout storage l = _l();
        Campaign storage c = l.campaigns[campaignId];
        _commonChecks(a, c);
        if (block.timestamp >= c.deadline) revert DeadlinePassed();
        if (c.access != Access.Reputation) revert NotEligible();
        address who = a.recipient;
        if (l.joined[campaignId][who]) revert AlreadyJoined();

        Eligibility storage e = l.eligibility[campaignId];
        if (score < e.minScore) revert ScoreTooLow();
        if (followers < e.minFollowers) revert FollowersTooLow();
        if (e.category != bytes32(0)) {
            if (category != e.category) revert CategoryMismatch();
            if (categoryCount < e.minCategoryCount) revert CategoryCountTooLow();
        }
        if (e.platform != bytes32(0) && platform != e.platform) revert PlatformMismatch();

        l.joined[campaignId][who] = true;
        emit Joined(campaignId, who);
    }

    function _onAccrue(Attestation calldata a) private {
        Layout storage l = _l();
        if (l.pausedAccrue) revert Paused();
        if (a.data.length < 128) revert MalformedAttestation();
        (uint256 campaignId, uint256 termId, uint256 units, bytes32 workId) =
            abi.decode(a.data[:128], (uint256, uint256, uint256, bytes32));

        Campaign storage c = l.campaigns[campaignId];
        _commonChecks(a, c);
        if (block.timestamp > uint256(c.deadline) + c.claimGrace) revert ClaimWindowClosed();
        if (termId >= c.termCount) revert UnknownTerm();
        if (workId == bytes32(0)) revert MissingWorkId();
        if (l.workUsed[campaignId][workId]) revert WorkAlreadyAccrued();

        address who = a.recipient;
        if (c.access == Access.Allowlist) {
            if (!l.allowlisted[campaignId][who]) revert NotAllowlisted();
        } else if (!l.joined[campaignId][who]) {
            revert NotEligible();
        }
        if (l.frozen[campaignId][who]) revert Frozen();

        Term storage t = l.terms[campaignId][termId];
        if (t.requirePreApproval) _usePreApproval(a.refUID, who, campaignId, termId, t.briefHash, c.attestor);

        uint256 amount = _amountFor(campaignId, termId, who, units, t);
        uint128 paidUnits = t.unitPrice == 0 ? uint128(amount) : uint128(amount / t.unitPrice);

        l.workUsed[campaignId][workId] = true;
        l.unitsAccrued[campaignId][termId][who] += paidUnits;
        t.spent += uint128(amount);
        c.accrued += uint128(amount);
        l.claimable[who][c.token] += amount;
        l.owed[c.token] += amount;

        emit Accrued(campaignId, termId, who, amount, a.uid);
    }

    /// @dev 1인 상한 · 항목 예산으로 자른 금액. 남은 자리가 0 이면 되돌린다 (v1 `pay()` 와 같은 계산)
    function _amountFor(uint256 campaignId, uint256 termId, address who, uint256 units, Term storage t)
        private
        view
        returns (uint256 amount)
    {
        if (units == 0) revert NothingToAccrue();
        if (units > type(uint120).max) revert UnitsOverflow();
        uint256 payableUnits = units;
        if (t.maxUnitsPerInfluencer != 0) {
            uint256 already = _l().unitsAccrued[campaignId][termId][who];
            if (already >= t.maxUnitsPerInfluencer) revert UnitCapReached();
            uint256 room = t.maxUnitsPerInfluencer - already;
            if (payableUnits > room) payableUnits = room;
        }
        amount = t.unitPrice == 0 ? payableUnits : payableUnits * t.unitPrice;

        uint256 budgetRoom = uint256(t.budget) - t.spent;
        if (budgetRoom == 0) revert TermBudgetExhausted();
        if (amount > budgetRoom) {
            /* 단가가 있으면 단위로 내림해서 금액과 단위가 정확히 맞게 (상한 회계가 어긋나지 않게) */
            amount = t.unitPrice == 0 ? budgetRoom : (budgetRoom / t.unitPrice) * t.unitPrice;
        }
        if (amount == 0) revert TermBudgetExhausted();
    }

    /**
     * @dev 사전승인 데이터: abi.encode(uint256 campaignId, uint256 termId, bytes32 briefHash, bytes32 draftHash).
     *      캠페인 · 항목까지 대조한다 — briefHash 만 보면 같은 규칙 뼈대를 쓴 **다른 광고주**의 항목에도 승인이
     *      통한다 (보안 리뷰 M1). 승인 한 장은 적립 한 번이다 — 무제한 항목에서 한 장으로 계속 적립하지 못하게.
     */
    function _usePreApproval(
        bytes32 refUid,
        address influencer,
        uint256 campaignId,
        uint256 termId,
        bytes32 briefHash,
        address expectedAttestor
    ) private {
        if (refUid == bytes32(0)) revert PreApprovalRequired();
        Layout storage l = _l();
        if (l.preApprovalUsed[refUid]) revert AttestationReused();
        Attestation memory p = l.eas.getAttestation(refUid);
        if (p.uid == bytes32(0)) revert PreApprovalInvalid();
        if (p.schema != l.preApprovalSchema) revert PreApprovalInvalid();
        if (p.attester != expectedAttestor) revert UntrustedAttester();
        if (p.recipient != influencer) revert RecipientMismatch();
        if (p.revocationTime != 0) revert AttestationRevoked();
        if (p.expirationTime != 0 && p.expirationTime <= block.timestamp) revert AttestationExpired();
        if (p.data.length < 96) revert MalformedAttestation();
        (uint256 cid, uint256 tid, bytes32 brief) = abi.decode(p.data, (uint256, uint256, bytes32));
        if (cid != campaignId || tid != termId) revert ScopeMismatch();
        if (brief != briefHash) revert BriefMismatch();
        l.preApprovalUsed[refUid] = true;
    }

    /*//////////////////////////////////////////////////////////////
                                  CLAIM
    //////////////////////////////////////////////////////////////*/

    /// @notice 내 잔고(이 토큰)를 to 로 받는다
    function claim(address token, address to) external nonReentrant returns (uint256) {
        return _claim(msg.sender, token, to);
    }

    /**
     * @notice 서명으로 받는다 — 지갑에 가스가 없어도 릴레이어가 대신 낸다. 받을 주소는 서명 안에 있다.
     * @dev EOA 서명과 스마트 지갑(ERC-1271) 서명 둘 다 받는다
     */
    function claimBySig(address who, address token, address to, uint256 deadline, bytes calldata sig)
        external
        nonReentrant
        returns (uint256)
    {
        if (block.timestamp > deadline) revert SignatureExpired();
        Layout storage l = _l();
        bytes32 digest =
            _hashTypedDataV4(keccak256(abi.encode(CLAIM_TYPEHASH, who, token, to, l.nonces[who]++, deadline)));
        if (!SignatureChecker.isValidSignatureNow(who, digest, sig)) revert BadSignature();
        return _claim(who, token, to);
    }

    /// @notice 내준 서명을 무른다 — 다음 nonce 로 넘겨 들고 있는 서명을 전부 쓸모없게 한다 (보안 리뷰 L3)
    function cancelNonce() external {
        uint256 n = _l().nonces[msg.sender]++;
        emit NonceCancelled(msg.sender, n);
    }

    function _claim(address who, address token, address to) private returns (uint256 amount) {
        Layout storage l = _l();
        if (l.pausedClaim) revert Paused();
        if (to == address(0) || to == address(this)) revert BadRecipient();
        amount = l.claimable[who][token];
        if (amount == 0) revert NothingToClaim();
        /* 잔고를 먼저 비우고 보낸다 — 악성 토큰이 다시 들어와도 받을 게 없다 */
        l.claimable[who][token] = 0;
        l.owed[token] -= amount;
        IERC20(token).safeTransfer(to, amount);
        emit Claimed(who, token, to, amount);
    }

    /*//////////////////////////////////////////////////////////////
                                  VIEWS
    //////////////////////////////////////////////////////////////*/

    function eas() external view returns (address) {
        return address(_l().eas);
    }

    function nextCampaignId() external view returns (uint256) {
        return _l().nextCampaignId;
    }

    function paused(PauseKind kind) external view returns (bool) {
        Layout storage l = _l();
        return kind == PauseKind.Create ? l.pausedCreate : kind == PauseKind.Accrue ? l.pausedAccrue : l.pausedClaim;
    }

    function schemaKind(bytes32 schema) external view returns (SchemaKind) {
        return _l().schemaKind[schema];
    }

    function preApprovalSchema() external view returns (bytes32) {
        return _l().preApprovalSchema;
    }

    function violationSchema() external view returns (bytes32) {
        return _l().violationSchema;
    }

    function campaigns(uint256 id) external view returns (Campaign memory) {
        return _l().campaigns[id];
    }

    function eligibility(uint256 id) external view returns (Eligibility memory) {
        return _l().eligibility[id];
    }

    function terms(uint256 id, uint256 termId) external view returns (Term memory) {
        return _l().terms[id][termId];
    }

    function unitsAccrued(uint256 id, uint256 termId, address who) external view returns (uint128) {
        return _l().unitsAccrued[id][termId][who];
    }

    function allowlisted(uint256 id, address who) external view returns (bool) {
        return _l().allowlisted[id][who];
    }

    function joined(uint256 id, address who) external view returns (bool) {
        return _l().joined[id][who];
    }

    function frozen(uint256 id, address who) external view returns (bool) {
        return _l().frozen[id][who];
    }

    function workUsed(uint256 id, bytes32 workId) external view returns (bool) {
        return _l().workUsed[id][workId];
    }

    function claimable(address who, address token) external view returns (uint256) {
        return _l().claimable[who][token];
    }

    function owed(address token) external view returns (uint256) {
        return _l().owed[token];
    }

    function trustedAttestor(address who) external view returns (bool) {
        return _l().trustedAttestor[who];
    }

    function preApprovalUsed(bytes32 uid) external view returns (bool) {
        return _l().preApprovalUsed[uid];
    }

    function nonces(address who) external view returns (uint256) {
        return _l().nonces[who];
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    /*//////////////////////////////////////////////////////////////
                                INTERNAL
    //////////////////////////////////////////////////////////////*/

    function _brandCampaign(uint256 campaignId) private view returns (Campaign storage c) {
        c = _l().campaigns[campaignId];
        if (c.brand == address(0)) revert UnknownCampaign();
        if (msg.sender != c.brand) revert NotBrand();
    }

    function _emitTerm(uint256 campaignId, uint256 termId, Term calldata t) private {
        emit TermConfigured(
            campaignId, termId, t.budget, t.unitPrice, t.maxUnitsPerInfluencer, t.requirePreApproval, t.briefHash
        );
    }

    function _storeTerm(uint256 campaignId, uint256 termId, Term calldata t) private {
        if (t.budget == 0) revert BudgetMismatch();
        Term storage s = _l().terms[campaignId][termId];
        s.briefHash = t.briefHash;
        s.unitPrice = t.unitPrice;
        s.maxUnitsPerInfluencer = t.maxUnitsPerInfluencer;
        s.requirePreApproval = t.requirePreApproval;
        s.budget = t.budget;
        s.spent = 0;
        s.retentionPeriod = t.retentionPeriod;
    }

    /// @dev 수수료 · 리베이스 토큰 방어 — 실수령액이 다르면 거부한다
    function _pullExact(address token, uint256 amount) private {
        uint256 before = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        if (IERC20(token).balanceOf(address(this)) - before != amount) revert UnsupportedToken();
    }
}
