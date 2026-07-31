// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {CampaignEscrow} from "../contracts/CampaignEscrow.sol";

/**
 * @notice CampaignEscrow를 ERC-1967 프록시 뒤에 배포한다.
 *
 * 실행:
 *   forge script script/Deploy.s.sol:Deploy \
 *     --rpc-url giwa_sepolia --broadcast --verify --verifier blockscout
 *
 * 환경변수:
 *   PRIVATE_KEY    배포 키
 *   ESCROW_OWNER   owner 주소. ⚠️ 업그레이드 = 자금 인출 권한이므로 멀티시그·타임락을 넣을 것
 *                  (미설정 시 배포자 주소를 쓴다 — 테스트넷 전용)
 */
contract Deploy is Script {
    // GIWA Sepolia (chainId 91342)
    address constant EAS = 0x4200000000000000000000000000000000000021;
    address constant DOJANG_SCROLL = 0xd5077b67dcb56caC8b270C7788FC3E6ee03F17B9;
    bytes32 constant UPBIT_ATTESTER_ID = 0xd99b42e778498aa3c9c1f6a012359130252780511687a35982e8e52735453034;

    function run() external returns (address proxy, address implementation) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address owner = vm.envOr("ESCROW_OWNER", deployer);

        vm.startBroadcast(pk);

        CampaignEscrow impl = new CampaignEscrow();
        bytes memory initData =
            abi.encodeCall(CampaignEscrow.initialize, (EAS, DOJANG_SCROLL, UPBIT_ATTESTER_ID, owner));
        proxy = address(new ERC1967Proxy(address(impl), initData));

        vm.stopBroadcast();

        implementation = address(impl);

        console.log("CampaignEscrow proxy         :", proxy);
        console.log("CampaignEscrow implementation:", implementation);
        console.log("owner                        :", owner);
        console.log("version                      :", CampaignEscrow(proxy).VERSION());
        if (owner == deployer) {
            console.log("WARNING: owner is an EOA. Use a multisig or timelock before mainnet.");
        }
    }
}

/**
 * @notice 새 구현체를 배포하고 프록시를 교체한다. owner 키로 실행해야 한다.
 *
 * 실행:
 *   ESCROW_PROXY=0x... forge script script/Deploy.s.sol:Upgrade \
 *     --rpc-url giwa_sepolia --broadcast --verify --verifier blockscout
 *
 * ⚠️ 스토리지 레이아웃 규칙: 새 변수는 반드시 기존 변수 뒤에만 추가한다.
 *    순서 변경·중간 삽입·타입 변경·삭제는 진행 중 캠페인의 회계를 파괴한다.
 */
contract Upgrade is Script {
    function run() external returns (address newImplementation) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address proxy = vm.envAddress("ESCROW_PROXY");

        address before = address(uint160(uint256(vm.load(proxy, ERC1967Utils.IMPLEMENTATION_SLOT))));

        vm.startBroadcast(pk);
        CampaignEscrow impl = new CampaignEscrow();
        CampaignEscrow(proxy).upgradeToAndCall(address(impl), "");
        vm.stopBroadcast();

        newImplementation = address(impl);

        console.log("proxy             :", proxy);
        console.log("implementation was:", before);
        console.log("implementation now:", newImplementation);
        console.log("version           :", CampaignEscrow(proxy).VERSION());
    }
}
