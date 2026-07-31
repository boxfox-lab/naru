// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title MockKRW
 * @notice 데모용 원화 스테이블코인 대역. 원화 스테이블코인이 확정되기 전까지 쓴다
 *         (PROTOCOL.md §12 "원화 스테이블코인 확정 전까지 Mock KRW 스펙").
 *
 * ⚠️ 테스트넷 전용이다. 누구나 mint할 수 있으므로 메인넷에 올리지 않는다.
 */
contract MockKRW {
    string public constant name = "Mock KRW";
    string public constant symbol = "mKRW";
    uint8 public constant decimals = 18;

    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    error InsufficientBalance();
    error InsufficientAllowance();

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
        if (allowed != type(uint256).max) {
            if (allowed < amount) revert InsufficientAllowance();
            allowance[from][msg.sender] = allowed - amount;
        }
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) private {
        uint256 bal = balanceOf[from];
        if (bal < amount) revert InsufficientBalance();
        unchecked {
            balanceOf[from] = bal - amount;
            balanceOf[to] += amount;
        }
        emit Transfer(from, to, amount);
    }
}
