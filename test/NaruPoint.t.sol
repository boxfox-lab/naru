// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {NaruPoint} from "../contracts/NaruPoint.sol";

contract NaruPointTest is Test {
    function test_mintsFixedSupplyToHolder() public {
        address holder = address(0xBEEF);
        NaruPoint npt = new NaruPoint(holder);
        assertEq(npt.totalSupply(), 1_000_000_000 ether);
        assertEq(npt.balanceOf(holder), 1_000_000_000 ether);
        assertEq(npt.decimals(), 18);
        assertEq(npt.symbol(), "NPT");
    }

    function test_revertsOnZeroHolder() public {
        vm.expectRevert(bytes("holder is zero"));
        new NaruPoint(address(0));
    }

    function test_hasNoMint() public {
        NaruPoint npt = new NaruPoint(address(this));
        (bool ok,) = address(npt).call(abi.encodeWithSignature("mint(address,uint256)", address(this), 1));
        assertFalse(ok);
        assertEq(npt.totalSupply(), 1_000_000_000 ether);
    }
}
