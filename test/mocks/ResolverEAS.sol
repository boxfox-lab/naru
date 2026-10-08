// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Attestation} from "../../contracts/CampaignEscrow.sol";

interface IResolver {
    function attest(Attestation calldata a) external payable returns (bool);
    function revoke(Attestation calldata a) external payable returns (bool);
}

/**
 * @notice 리졸버를 부르는 EAS 목업 — EAS 1.x 의 동작을 흉내 낸다 (실제 EAS 는 포크 테스트가 본다).
 *  - 스키마는 리졸버 · 철회 가능 여부와 함께 등록한다. 누구나 등록할 수 있다
 *  - 요청의 revocable 이 true 인데 스키마가 철회 불가면 되돌린다 (EAS `Irrevocable`)
 *  - 리졸버가 되돌리면 발급도 되돌려진다. false 를 돌려줘도 되돌린다 (EAS `InvalidAttestation`)
 *  - 발급자는 msg.sender (위임 발급이면 서명자 — 여기선 `attestAs` 로 흉내)
 */
contract ResolverEAS {
    struct Schema {
        address resolver;
        bool revocable;
    }

    error Irrevocable();
    error InvalidAttestation();
    error InvalidRevocation();
    error NotFound();

    mapping(bytes32 => Schema) public schemas;
    mapping(bytes32 => Attestation) internal store;
    uint256 internal nonce;

    function register(string calldata def, address resolver, bool revocable) external returns (bytes32 uid) {
        uid = keccak256(abi.encodePacked(def, resolver, revocable));
        schemas[uid] = Schema(resolver, revocable);
    }

    function attest(bytes32 schema, address recipient, bool revocable, bytes32 refUID, bytes calldata data)
        external
        returns (bytes32)
    {
        return _attest(msg.sender, schema, recipient, revocable, refUID, data, 0);
    }

    function attestAs(
        address attester,
        bytes32 schema,
        address recipient,
        bool revocable,
        bytes32 refUID,
        bytes calldata data,
        uint64 expirationTime
    ) external returns (bytes32) {
        return _attest(attester, schema, recipient, revocable, refUID, data, expirationTime);
    }

    function _attest(
        address attester,
        bytes32 schema,
        address recipient,
        bool revocable,
        bytes32 refUID,
        bytes calldata data,
        uint64 expirationTime
    ) internal returns (bytes32 uid) {
        Schema memory s = schemas[schema];
        if (revocable && !s.revocable) revert Irrevocable();
        if (refUID != bytes32(0) && store[refUID].uid == bytes32(0)) revert NotFound();
        uid = keccak256(abi.encode(schema, recipient, attester, data, refUID, ++nonce));
        Attestation memory a = Attestation({
            uid: uid,
            schema: schema,
            time: uint64(block.timestamp),
            expirationTime: expirationTime,
            revocationTime: 0,
            refUID: refUID,
            recipient: recipient,
            attester: attester,
            revocable: revocable,
            data: data
        });
        store[uid] = a;
        if (s.resolver != address(0) && !IResolver(s.resolver).attest(a)) revert InvalidAttestation();
    }

    function revoke(bytes32 uid) external {
        Attestation storage a = store[uid];
        if (!a.revocable) revert Irrevocable();
        a.revocationTime = uint64(block.timestamp);
        address r = schemas[a.schema].resolver;
        if (r != address(0) && !IResolver(r).revoke(a)) revert InvalidRevocation();
    }

    function getAttestation(bytes32 uid) external view returns (Attestation memory) {
        return store[uid];
    }
}
