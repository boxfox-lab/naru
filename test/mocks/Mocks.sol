// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Attestation} from "../../contracts/CampaignEscrow.sol";

/// @notice 최소 ERC20 (테스트용)
contract MockERC20 {
    string public name = "Mock KRW";
    string public symbol = "mKRW";
    uint8 public decimals = 18;
    uint256 public totalSupply;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        totalSupply += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) public virtual returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) public virtual returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a != type(uint256).max) allowance[from][msg.sender] = a - amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

/// @notice EAS 목업. 어테스테이션을 임의로 주입할 수 있다.
contract MockEAS {
    mapping(bytes32 => Attestation) internal store;
    uint256 internal nonce;

    function push(
        bytes32 schema,
        address recipient,
        address attester,
        bytes memory data,
        bytes32 refUID,
        uint64 expirationTime
    ) external returns (bytes32 uid) {
        uid = keccak256(abi.encode(schema, recipient, attester, data, refUID, ++nonce));
        store[uid] = Attestation({
            uid: uid,
            schema: schema,
            time: uint64(block.timestamp),
            expirationTime: expirationTime,
            revocationTime: 0,
            refUID: refUID,
            recipient: recipient,
            attester: attester,
            revocable: true,
            data: data
        });
    }

    function revoke(bytes32 uid) external {
        store[uid].revocationTime = uint64(block.timestamp);
    }

    function getAttestation(bytes32 uid) external view returns (Attestation memory) {
        return store[uid];
    }
}

/// @notice Dojang 목업
contract MockDojang {
    mapping(address => mapping(bytes32 => bool)) public verified;

    function setVerified(address who, bytes32 attesterId, bool v) external {
        verified[who][attesterId] = v;
    }

    function isVerified(address addr, bytes32 attesterId) external view returns (bool) {
        return verified[addr][attesterId];
    }
}

/// @notice 보낼 때마다 1% 를 떼는 토큰 — 예치 거절 확인용
contract FeeToken is MockERC20 {
    function transferFrom(address from, address to, uint256 amount) public override returns (bool) {
        uint256 fee = amount / 100;
        super.transferFrom(from, to, amount);
        balanceOf[to] -= fee;
        totalSupply -= fee;
        return true;
    }
}

/// @notice ERC-1271 지갑 — 주인 키의 서명을 자기 서명으로 인정한다
contract Wallet1271 {
    address public immutable signer;

    constructor(address s) {
        signer = s;
    }

    function isValidSignature(bytes32 hash, bytes calldata sig) external view returns (bytes4) {
        (bytes32 r, bytes32 s, uint8 v) = (bytes32(sig[0:32]), bytes32(sig[32:64]), uint8(sig[64]));
        return ecrecover(hash, v, r, s) == signer ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }
}
