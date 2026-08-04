// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title MockToken
 * @notice 테스트넷용 ERC-20 대역. 이름·심볼·소수 자리를 생성자로 받는다.
 *
 * `MockKRW`는 원화 스테이블코인 자리 하나를 위해 값을 상수로 박아 뒀다.
 * 정산 수단이 KRWx 말고도 있는데(USDT·USDC·WBTC·WETH) 그것들이 체인에 없으면
 * 광고주가 고르는 순간 "이 예치는 화면에서만 처리됩니다"로 떨어진다.
 * 같은 컨트랙트를 심볼만 바꿔 여러 번 올리려고 값을 생성자로 뺐다.
 *
 * **소수 자리를 반드시 실물과 맞춘다.** USDT·USDC는 6, WBTC는 8이다.
 * 18로 통일해 버리면 예치 금액이 백만 배씩 어긋난다 (`lib/fund.ts`는
 * 체인에서 `decimals()`를 읽어 환산하므로, 틀린 값을 올리면 화면도 같이 틀린다).
 *
 * ⚠️ 테스트넷 전용이다. 누구나 mint할 수 있으므로 메인넷에 올리지 않는다.
 */
contract MockToken {
    string public name;
    string public symbol;
    uint8 public immutable decimals;

    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    error InsufficientBalance();
    error InsufficientAllowance();

    constructor(string memory name_, string memory symbol_, uint8 decimals_) {
        name = name_;
        symbol = symbol_;
        decimals = decimals_;
    }

    /// @notice 데모 수도꼭지. 테스트넷이므로 제한을 두지 않는다.
    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        totalSupply += amount;
        emit Transfer(address(0), to, amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed < amount) revert InsufficientAllowance();
        /* 무한 승인은 줄이지 않는다 — 매번 스토리지를 쓰면 가스만 나간다 */
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - amount;
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) private {
        uint256 bal = balanceOf[from];
        if (bal < amount) revert InsufficientBalance();
        unchecked {
            balanceOf[from] = bal - amount;
        }
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}
